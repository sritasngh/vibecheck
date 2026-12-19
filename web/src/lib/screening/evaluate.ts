import "server-only";
import { z } from "zod";
import { jsonCompletion } from "@/lib/llm/divyam";
import { digestFromSubmission, formatDigest } from "./repo";
import type { Evaluation, ScreeningSession } from "./types";
import { MODE_LABEL } from "./types";

const EvalSchema = z.object({
  rubric: z.array(
    z.object({
      criterion: z.string(),
      weight: z.number(),
      score: z.number().describe("0-10"),
      evidence: z.string().describe("specific, quotable evidence from the session; say 'no evidence' if none"),
    }),
  ),
  recommendation: z.enum(["shortlist", "maybe", "reject"]),
  headline: z.string().describe("one sentence for HR"),
  strengths: z.array(z.string()).describe("2-4"),
  concerns: z.array(z.string()).describe("0-4"),
  ai_collaboration: z.string().describe("how they directed and verified AI tools, from their notes/log and answers"),
  help_dependence: z.enum(["low", "medium", "high"]),
  ownership_check: z
    .string()
    .describe("did the voice answers show they understand their own submission? cite answers"),
});

function minutesBetween(a: string | null, b: string | null): number | null {
  if (!a || !b) return null;
  return Math.round((Date.parse(b) - Date.parse(a)) / 60_000);
}

export async function evaluateSession(s: ScreeningSession): Promise<Evaluation> {
  const repo = s.submission ? await digestFromSubmission(s.submission.fields) : null;
  const helpByCat = s.help.reduce<Record<string, number>>((acc, h) => {
    acc[h.category] = (acc[h.category] ?? 0) + 1;
    return acc;
  }, {});

  const { data } = await jsonCompletion({
    schema: EvalSchema,
    schemaName: "screening_evaluation",
    maxTokens: 3000,
    system: `You are the hiring panel's evaluator. Score one candidate's screening round against the rubric, using only evidence from the session. Be fair, specific and calibrated:
- 8-10: clearly strong, would impress a senior interviewer. 5-7: competent with gaps. 0-4: weak or no evidence.
- AI use is allowed and expected. Reward directing AI well, verifying output and explaining choices. Penalise only blind copy-paste that the candidate can't explain in the voice answers.
- Help requests: clarifications are healthy. Many solution_request or debugging-the-basics requests indicate dependence.
- There are no written notes: evidence for approach, trade-offs and AI usage comes from the voice follow-up and the repo README.
- Voice transcripts come from speech-to-text and may contain recognition errors; judge substance, not grammar or accent.
- recommendation: shortlist if the weighted score is clearly good and there are no red flags; reject if core requirements are missing; otherwise maybe.
- Never use the candidate's name, gender, age or background; judge the work.`,
    user: `ROLE: ${s.plan.job.title} at ${s.plan.job.company ?? "?"} · ${s.plan.job.minExp ?? "?"}-${s.plan.job.maxExp ?? "?"} yrs
ROUND: ${MODE_LABEL[s.plan.mode]}

RUBRIC
${s.plan.rubric.map((r) => `- ${r.criterion} (${r.weight}%): ${r.look_for}`).join("\n")}

CHALLENGE
${s.plan.challenge ? `${s.plan.challenge.title}\n${s.plan.challenge.scenario}\nTasks: ${s.plan.challenge.tasks.join(" | ")}` : "none (voice interview only)"}

TIMING
time limit: ${s.plan.durationMin} min · work time used: ${minutesBetween(s.workStartedAt, s.submission?.at ?? null) ?? "?"} min · late: ${s.submission?.late ?? false} · auto-submitted at timeout: ${s.submission?.autoSubmitted ?? false}

SELF-INTRO (speech-to-text)
${s.intro?.transcript ?? "(none)"}

SUBMISSION
${s.submission ? Object.entries(s.submission.fields).map(([k, v]) => `${k}:\n${v.slice(0, 4000)}`).join("\n\n") : "(nothing submitted)"}

PUBLIC REPO DIGEST
${formatDigest(repo)}

HELP ASSISTANT LOG (${s.help.length} requests: ${JSON.stringify(helpByCat)})
${s.help.map((h, i) => `${i + 1}. [${h.category}${h.refused ? ", refused" : ""}] Q: ${h.question}\n   A: ${h.reply}`).join("\n") || "(no help requested)"}

VOICE FOLLOW-UP (speech-to-text)
${s.followup.map((t, i) => `Q${i + 1}: ${t.question}\nA${i + 1}: ${t.answer ?? "(no answer)"}`).join("\n\n") || "(none)"}`,
  });

  const totalWeight = data.rubric.reduce((a, r) => a + r.weight, 0) || 1;
  const overall = Math.round(
    (data.rubric.reduce((a, r) => a + Math.max(0, Math.min(10, r.score)) * r.weight, 0) / totalWeight) * 10,
  );
  return { ...data, overall, evaluatedAt: new Date().toISOString() };
}
