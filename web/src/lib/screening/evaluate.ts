import "server-only";
import { z } from "zod";
import { jsonCompletion } from "@/lib/llm/divyam";
import { submissionContext } from "./prototype";
import { scoreCode, scoreFollowups } from "./score-parts";
import { skillBrief, skillsFor, weightOf } from "./skills";
import type { Evaluation, ScoreBlend, ScreeningSession, SessionSignals } from "./types";
import { MODE_LABEL } from "./types";

/**
 * Precise, comparable scoring:
 * - fixed skills and weights per mode, one file each in ./skills (thinking, decisions and
 *   counter-question handling weigh most)
 * - a skill that was never probed this session is "not assessed": it drops out and the other
 *   weights are rescaled, instead of a default low mark dragging the score down
 * - the LLM scores each assessed skill 0-10 against that skill's anchors, with quoted evidence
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

/** Share of the mode's weight that must be assessed for a confident verdict. */
const MIN_ASSESSED_WEIGHT = 70;

function confidenceFor(sig: SessionSignals, s: ScreeningSession, assessedWeight: number): Evaluation["confidence"] {
  const spoken = sig.answers - sig.noAnswers;
  const hasWork = s.plan.mode === "interview" || Boolean(s.submission);
  if (assessedWeight < 50) return "low";
  if (spoken >= Math.max(4, s.plan.followupTurns - 1) && hasWork && assessedWeight >= MIN_ASSESSED_WEIGHT) return "high";
  if (spoken >= 3) return "medium";
  return "low";
}

export async function evaluateSession(s: ScreeningSession): Promise<Evaluation> {
  const mode = s.plan.mode;
  const skills = skillsFor(mode);
  const scored = skills.filter((k) => k.assessed(s));
  const skipped = skills.filter((k) => !k.assessed(s));
  const jobFocus = new Map(Object.entries(s.plan.rubric_focus ?? {}));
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
Each skill below has its own anchors for what strong, adequate and weak look like: use them.
If a listed skill turns out to have no real evidence, score it 3 or lower and say "no evidence".
Score ONLY the skills listed under SKILLS TO SCORE. Skills marked NOT ASSESSED were never probed; ignore them.

Counter-questions ("counter" and "constraint_change" questions): reward defending a choice with reasons, OR updating it when the challenge is valid and explaining why. Penalise bluffing, ignoring the challenge, or folding without reasons.
Silences: a "NO ANSWER" turn means they stayed silent past the limit and we moved on. Repeated silences or very slow starts on factual questions may mean they were looking answers up; note it as a red flag only when there's a pattern (2 or more).
Speech-to-text: transcripts may contain recognition errors. Judge substance, not grammar or accent.
Fairness: never use name, gender, age, accent or background.`,
    user: `ROLE: ${s.plan.job.title} at ${s.plan.job.company ?? "?"} · ${s.plan.job.minExp ?? "?"}-${s.plan.job.maxExp ?? "?"} yrs · ${MODE_LABEL[s.plan.mode]}

SKILLS TO SCORE (use these keys)
${scored.map((k) => skillBrief(k, jobFocus.get(k.key))).join("\n\n")}
${skipped.length ? `\nNOT ASSESSED (never probed this session, do not score): ${skipped.map((k) => k.key).join(", ")}` : ""}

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
  const rubric = skills.map((k) => {
    const assessed = k.assessed(s);
    const hit = assessed ? byKey.get(k.key) : undefined;
    return {
      key: k.key,
      criterion: k.label,
      weight: weightOf(k, mode),
      score: assessed ? Math.max(0, Math.min(10, Math.round((hit?.score ?? 0) * 10) / 10)) : 0,
      evidence: assessed ? (hit?.evidence ?? "no evidence") : "Not assessed: never probed in this session, left out of the score",
      assessed,
    };
  });
  const counted = rubric.filter((r) => r.assessed);
  const assessedWeight = counted.reduce((a, r) => a + r.weight, 0);
  const rubricScore = assessedWeight ? Math.round((counted.reduce((a, r) => a + r.score * r.weight, 0) / assessedWeight) * 10) : 0;

  // Code and follow-up answers are scored separately, then blended into the overall score.
  const [code, followups] = await partsP;
  const parts: { key: keyof typeof BLEND_WEIGHTS; score: number }[] = [];
  if (assessedWeight) parts.push({ key: "rubric", score: rubricScore });
  if (code) parts.push({ key: "code", score: code.overall });
  if (followups) parts.push({ key: "followups", score: followups.overall });
  const wSum = parts.reduce((a, p) => a + BLEND_WEIGHTS[p.key], 0);
  const overall = wSum ? Math.round(parts.reduce((a, p) => a + p.score * BLEND_WEIGHTS[p.key], 0) / wSum) : 0;
  const share = (k: keyof typeof BLEND_WEIGHTS) => (wSum ? Math.round((BLEND_WEIGHTS[k] / wSum) * 100) : 0);
  const blend: ScoreBlend = {
    rubric: { weight: assessedWeight ? share("rubric") : 0, score: rubricScore },
    code: code ? { weight: share("code"), score: code.overall } : null,
    followups: followups ? { weight: share("followups"), score: followups.overall } : null,
  };

  const counterRow = rubric.find((r) => r.key === "counter");
  const counterTested = Boolean(counterRow?.assessed);
  const counter = counterRow?.score ?? 0;
  const confidence = confidenceFor(sig, s, assessedWeight);

  let recommendation: Evaluation["recommendation"];
  let recommendationReason: string;
  if (data.critical_red_flag) {
    recommendation = "reject";
    recommendationReason = `Critical red flag: ${data.red_flags[0] ?? "see concerns"}`;
  } else if (overall >= SHORTLIST_AT && counterTested && counter >= 6 && confidence !== "low") {
    recommendation = "shortlist";
    recommendationReason = `Score ${overall} ≥ ${SHORTLIST_AT}, held up under counter-questions (${counter}/10)`;
  } else if (overall < REJECT_BELOW) {
    recommendation = "reject";
    recommendationReason = `Score ${overall} < ${REJECT_BELOW}`;
  } else {
    recommendation = "maybe";
    recommendationReason =
      overall >= SHORTLIST_AT
        ? !counterTested
          ? `Score ${overall}, but counter-questions were never tested: consider a live interview`
          : counter < 6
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
