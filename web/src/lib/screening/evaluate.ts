import "server-only";
import { z } from "zod";
import { jsonCompletion } from "@/lib/llm/divyam";
import { submissionContext } from "./prototype";
import { scoreCode, scoreFollowups } from "./score-parts";
import type { Evaluation, ScoreBlend, ScreeningSession, SessionSignals } from "./types";
import { CRITERIA, MODE_LABEL, MODE_WEIGHTS } from "./types";

/**
 * Precise, comparable scoring:
 * - fixed rubric and weights per mode (thinking, decisions and counter-question handling weigh most)
 * - the LLM scores each criterion 0-10 against behavioural anchors, with quoted evidence
 * - measured signals (latency, silences, help use, timing) are computed here, not guessed
 * - the overall score and the shortlist decision are computed in code from fixed thresholds
 */

const SHORTLIST_AT = 70;
/** Share of the overall score per part. Parts that did not happen (no code, no follow-ups) drop out and the rest is re-scaled. */
const BLEND_WEIGHTS = { rubric: 40, code: 30, followups: 30 } as const;
const REJECT_BELOW = 50;
const SLOW_START_SEC = 8;

const ScoreSchema = z.object({
  scores: z.array(
    z.object({
      key: z.string(),
      score: z.number().describe("0-10, using the anchors"),
      evidence: z.string().describe("quote or cite specific answers (Q3, A5, intro, submission). 'no evidence' if none"),
    }),
  ),
  headline: z.string().describe("one sentence for HR: who this person is as a candidate"),
  strengths: z.array(z.string()).describe("2-4, each tied to evidence"),
  concerns: z.array(z.string()).describe("0-4, each tied to evidence"),
  red_flags: z
    .array(z.string())
    .describe("serious issues only: can't explain own submission, contradicts it, bluffing, submitted someone else's work, repeated silences suggesting look-ups"),
  critical_red_flag: z.boolean().describe("true only if a red flag alone should block shortlisting (e.g. work isn't theirs)"),
  ai_collaboration: z.string(),
  help_dependence: z.enum(["low", "medium", "high"]),
  ownership_check: z.string().describe("did the voice answers show they understand their own work? cite answers"),
});

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : Math.round(((a[m - 1] + a[m]) / 2) * 10) / 10;
};

function submittedSummary(s: ScreeningSession): string {
  const links = Object.entries(s.submission?.fields ?? {}).map(([k, v]) => `${k}: ${v.slice(0, 200)}`);
  const files = s.submission?.archive?.files?.length ?? 0;
  return [...links, files ? `Uploaded code: ${files} files` : null].filter(Boolean).join("\n") || "(nothing submitted)";
}

export function computeSignals(s: ScreeningSession): SessionSignals {
  const answered = s.followup.filter((t) => t.answer !== null);
  const latencies = answered.filter((t) => !t.noAnswer && t.latencySec != null).map((t) => t.latencySec as number);
  return {
    workMinutes:
      s.workStartedAt && s.submission ? Math.round((Date.parse(s.submission.at) - Date.parse(s.workStartedAt)) / 60_000) : null,
    late: s.submission?.late ?? false,
    autoSubmitted: s.submission?.autoSubmitted ?? false,
    helpTotal: s.help.length,
    helpSolutionRequests: s.help.filter((h) => h.category === "solution_request").length,
    answers: answered.length,
    noAnswers: answered.filter((t) => t.noAnswer).length,
    typedAnswers: answered.filter((t) => t.inputMode === "text").length,
    medianLatencySec: median(latencies),
    slowStarts: latencies.filter((l) => l > SLOW_START_SEC).length,
  };
}

function confidenceFor(sig: SessionSignals, s: ScreeningSession): Evaluation["confidence"] {
  const spoken = sig.answers - sig.noAnswers;
  const hasWork = s.plan.mode === "interview" || Boolean(s.submission);
  if (spoken >= Math.max(4, s.plan.followupTurns - 1) && hasWork) return "high";
  if (spoken >= 3) return "medium";
  return "low";
}

export async function evaluateSession(s: ScreeningSession): Promise<Evaluation> {
  const weights = MODE_WEIGHTS[s.plan.mode];
  const keys = Object.keys(weights) as (keyof typeof CRITERIA)[];
  const focus = new Map(s.plan.rubric.map((r) => [r.key ?? r.criterion, r.look_for]));
  const context = await submissionContext(s);
  const sig = computeSignals(s);
  // Code and follow-up scoring run alongside the rubric call.
  const partsP = Promise.all([scoreCode(s), scoreFollowups(s, submittedSummary(s))]);
  partsP.catch(() => undefined); // awaited below; this only prevents an unhandled rejection if the rubric call fails first

  const { data } = await jsonCompletion({
    schema: ScoreSchema,
    schemaName: "screening_scores",
    maxTokens: 3000,
    system: `You are the hiring panel's evaluator. Score one candidate strictly from evidence in this session.

The candidate could build with ANY AI tool, so a working prototype alone proves little. Weigh how they think: framing, decisions and trade-offs, how they handle counter-questions, and depth. Weights are fixed and applied in code; you only score.

Anchors (use the whole scale, be calibrated):
- 9-10: exceptional. Specific, reasoned, anticipates problems, would impress a senior panel.
- 7-8: strong. Clear reasoning with minor gaps.
- 5-6: adequate. Some reasoning, but generic or shallow in places.
- 3-4: weak. Vague, dodges, or significant misunderstandings.
- 0-2: no evidence, or contradicts their own work.
If there is no evidence for a criterion, score it 3 or lower and say "no evidence".

Counter-questions ("counter" and "constraint_change" questions): reward defending a choice with reasons, OR updating it when the challenge is valid and explaining why. Penalise bluffing, ignoring the challenge, or folding without reasons.
Silences: a "NO ANSWER" turn means they stayed silent past the limit and we moved on. Repeated silences or very slow starts on factual questions may mean they were looking answers up; note it as a red flag only when there's a pattern (2 or more).
Speech-to-text: transcripts may contain recognition errors. Judge substance, not grammar or accent.
Fairness: never use name, gender, age, accent or background.`,
    user: `ROLE: ${s.plan.job.title} at ${s.plan.job.company ?? "?"} · ${s.plan.job.minExp ?? "?"}-${s.plan.job.maxExp ?? "?"} yrs · ${MODE_LABEL[s.plan.mode]}

CRITERIA TO SCORE (key: what good looks like)
${keys.map((k) => `- ${k}: ${focus.get(k) ?? CRITERIA[k].desc}`).join("\n")}

CHALLENGE
${s.plan.challenge ? `${s.plan.challenge.title}\n${s.plan.challenge.scenario}\nTasks: ${s.plan.challenge.tasks.join(" | ")}` : "none (voice interview only)"}

MEASURED SIGNALS
${JSON.stringify(sig)}

SELF-INTRO
${s.intro?.transcript ?? "(none)"}

SUBMISSION
${s.submission ? Object.entries(s.submission.fields).map(([k, v]) => `${k}: ${v.slice(0, 3000)}`).join("\n") : "(nothing submitted)"}

PUBLIC REPO DIGEST
${context}

HELP ASSISTANT LOG
${s.help.map((h, i) => `${i + 1}. [${h.category}${h.refused ? ", refused" : ""}] Q: ${h.question}`).join("\n") || "(no help requested)"}

VOICE CONVERSATION
${
  s.followup
    .map((t, i) => {
      const meta = t.noAnswer
        ? "NO ANSWER"
        : `${t.inputMode === "text" ? "typed" : "spoken"}${t.latencySec != null ? `, started after ${t.latencySec}s` : ""}`;
      return `Q${i + 1} [${t.kind ?? "?"}]: ${t.question}\nA${i + 1} [${meta}]: ${t.noAnswer ? "-" : (t.answer ?? "(unanswered)")}`;
    })
    .join("\n\n") || "(none)"
}`,
  });

  const byKey = new Map(data.scores.map((x) => [x.key, x]));
  const rubric = keys.map((k) => {
    const hit = byKey.get(k);
    return {
      key: k,
      criterion: CRITERIA[k].label,
      weight: weights[k] ?? 0,
      score: Math.max(0, Math.min(10, Math.round((hit?.score ?? 0) * 10) / 10)),
      evidence: hit?.evidence ?? "no evidence",
    };
  });
  const total = rubric.reduce((a, r) => a + r.weight, 0) || 1;
  const rubricScore = Math.round((rubric.reduce((a, r) => a + r.score * r.weight, 0) / total) * 10);

  // Code and follow-up answers are scored separately, then blended into the overall score.
  const [code, followups] = await partsP;
  const parts: { key: keyof typeof BLEND_WEIGHTS; score: number }[] = [{ key: "rubric", score: rubricScore }];
  if (code) parts.push({ key: "code", score: code.overall });
  if (followups) parts.push({ key: "followups", score: followups.overall });
  const wSum = parts.reduce((a, p) => a + BLEND_WEIGHTS[p.key], 0);
  const overall = Math.round(parts.reduce((a, p) => a + p.score * BLEND_WEIGHTS[p.key], 0) / wSum);
  const blend: ScoreBlend = {
    rubric: { weight: Math.round((BLEND_WEIGHTS.rubric / wSum) * 100), score: rubricScore },
    code: code ? { weight: Math.round((BLEND_WEIGHTS.code / wSum) * 100), score: code.overall } : null,
    followups: followups ? { weight: Math.round((BLEND_WEIGHTS.followups / wSum) * 100), score: followups.overall } : null,
  };

  const counter = rubric.find((r) => r.key === "counter")?.score ?? 0;
  const confidence = confidenceFor(sig, s);

  let recommendation: Evaluation["recommendation"];
  let recommendationReason: string;
  if (data.critical_red_flag) {
    recommendation = "reject";
    recommendationReason = `Critical red flag: ${data.red_flags[0] ?? "see concerns"}`;
  } else if (overall >= SHORTLIST_AT && counter >= 6 && confidence !== "low") {
    recommendation = "shortlist";
    recommendationReason = `Score ${overall} ≥ ${SHORTLIST_AT}, held up under counter-questions (${counter}/10)`;
  } else if (overall < REJECT_BELOW) {
    recommendation = "reject";
    recommendationReason = `Score ${overall} < ${REJECT_BELOW}`;
  } else {
    recommendation = "maybe";
    recommendationReason =
      overall >= SHORTLIST_AT
        ? counter < 6
          ? `Score ${overall}, but weak under counter-questions (${counter}/10)`
          : "Strong score but too little evidence (low confidence): consider a live interview"
        : `Score ${overall}, between ${REJECT_BELOW} and ${SHORTLIST_AT}`;
  }

  return {
    overall,
    recommendation,
    recommendationReason,
    confidence,
    headline: data.headline,
    rubric,
    red_flags: data.red_flags,
    critical_red_flag: data.critical_red_flag,
    signals: sig,
    strengths: data.strengths,
    concerns: data.concerns,
    ai_collaboration: data.ai_collaboration,
    help_dependence: data.help_dependence,
    ownership_check: data.ownership_check,
    code,
    followups,
    blend,
    evaluatedAt: new Date().toISOString(),
  };
}
