import "server-only";
import { z } from "zod";
import { jsonCompletion } from "@/lib/llm/divyam";
import { submissionContext } from "./prototype";
import { readSafe } from "./select-files";
import {
  CODE_PARAMS,
  FOLLOWUP_PARAMS,
  type CodeParamKey,
  type CodeScore,
  type FollowupParamKey,
  type FollowupScore,
  type ScreeningSession,
} from "./types";

const MAX_FILE_CHARS = 12_000;
const MAX_TOTAL_CHARS = 80_000;
const clamp10 = (n: number) => Math.max(0, Math.min(10, Math.round(n * 10) / 10));

/** Read files most useful for judging the brief first: README, tests, server, client, then the rest. */
function priority(p: string): number {
  const l = p.toLowerCase();
  if (/(^|\/)readme(\.md)?$/.test(l)) return 0;
  if (/(test|spec)/.test(l)) return 1;
  if (/(server|backend|api)\//.test(l) || /(route|controller|model|middleware|validator|error)/.test(l)) return 2;
  if (/\.(jsx?|tsx?|py|go|java|rb)$/.test(l)) return 3;
  if (/package\.json$/.test(l)) return 4;
  return 5;
}

async function readCode(s: ScreeningSession): Promise<{ text: string; listed: string[]; omitted: string[] } | null> {
  const a = s.submission?.archive;
  if (!a?.extractedDir || !a.files?.length) return null;
  const files = [...a.files].sort((x, y) => priority(x.path) - priority(y.path) || x.path.localeCompare(y.path));
  const parts: string[] = [];
  const listed: string[] = [];
  const omitted: string[] = [];
  let total = 0;
  for (const f of files) {
    if (total >= MAX_TOTAL_CHARS) {
      omitted.push(f.path);
      continue;
    }
    const body = await readSafe(a.extractedDir, f.path);
    if (body == null) continue;
    const clipped = body.length > MAX_FILE_CHARS ? `${body.slice(0, MAX_FILE_CHARS)}\n… (truncated)` : body;
    parts.push(`=== FILE: ${f.path} (${f.loc} lines)\n${clipped}`);
    listed.push(f.path);
    total += clipped.length;
  }
  return { text: parts.join("\n\n"), listed, omitted };
}

const CodeSchema = z.object({
  scores: z.array(
    z.object({
      key: z.string(),
      score: z.number().describe("0-10"),
      evidence: z.string().describe("cite files/functions; say what is present or missing"),
    }),
  ),
  summary: z.string().describe("2-3 sentences: what was built and how well it meets the brief"),
});

/** Score the submitted code against the brief. Uses the uploaded files; falls back to the public repo digest. */
export async function scoreCode(s: ScreeningSession): Promise<CodeScore | null> {
  const ch = s.plan.challenge;
  if (!ch || !s.submission) return null;
  const code = await readCode(s);
  let source: CodeScore["source"] = "archive";
  let material: string;
  if (code) {
    material = `FILES (${code.listed.length} read${code.omitted.length ? `, ${code.omitted.length} not shown: ${code.omitted.slice(0, 20).join(", ")}` : ""})\n\n${code.text}`;
  } else {
    const ctx = await submissionContext(s);
    if (!/github/i.test(ctx) || /no repo|not found|unavailable/i.test(ctx)) return null;
    source = "repo";
    material = `Only a digest of the public repo is available (not every file):\n${ctx}`;
  }

  const keys = Object.keys(CODE_PARAMS) as CodeParamKey[];
  const { data } = await jsonCompletion({
    schema: CodeSchema,
    schemaName: "code_review",
    maxTokens: 2500,
    system: `You are a senior engineer reviewing a take-home submission against its brief. Score only what is in the code shown.
Anchors: 9-10 exceptional, 7-8 solid with minor gaps, 5-6 works but shallow or partly missing, 3-4 major gaps, 0-2 absent or broken.
If something required is missing (e.g. no test files), score that parameter 0-2 and say so. Do not reward length. Do not guess at files you were not shown.`,
    user: `BRIEF: ${ch.title}
${ch.scenario}
Tasks:
${ch.tasks.map((t, i) => `${i + 1}. ${t}`).join("\n")}
Constraints: ${ch.constraints.join(" | ")}
Stretch (bonus only): ${ch.stretch.join(" | ")}

PARAMETERS TO SCORE (key: what good looks like)
${keys.map((k) => `- ${k}: ${CODE_PARAMS[k].desc}`).join("\n")}

${material}`,
  });

  const byKey = new Map(data.scores.map((x) => [x.key, x]));
  const params = keys.map((k) => ({
    key: k,
    label: CODE_PARAMS[k].label,
    weight: CODE_PARAMS[k].weight,
    score: clamp10(byKey.get(k)?.score ?? 0),
    evidence: byKey.get(k)?.evidence ?? "no evidence",
  }));
  const total = params.reduce((a, p) => a + p.weight, 0);
  const overall = Math.round((params.reduce((a, p) => a + p.score * p.weight, 0) / total) * 10);
  return { overall, source, params, summary: data.summary };
}

const FollowupSchema = z.object({
  turns: z.array(
    z.object({
      index: z.number().int().describe("1-based question number"),
      scores: z.array(z.object({ key: z.string(), score: z.number().describe("0-10") })),
      verdict: z.string().describe("one sentence: what the answer showed or failed to show"),
    }),
  ),
});

/** Score each answered follow-up on its own. Silences score 0 without an LLM call. */
export async function scoreFollowups(s: ScreeningSession, codeSummary: string | null): Promise<FollowupScore | null> {
  const turns = s.followup.filter((t) => t.answer !== null || t.noAnswer);
  if (!turns.length) return null;
  const keys = Object.keys(FOLLOWUP_PARAMS) as FollowupParamKey[];
  const spoken = turns.map((t, i) => ({ t, i })).filter(({ t }) => !t.noAnswer && t.answer?.trim());

  const byIndex = new Map<number, { scores: { key: string; score: number }[]; verdict: string }>();
  if (spoken.length) {
    const { data } = await jsonCompletion({
      schema: FollowupSchema,
      schemaName: "followup_scores",
      maxTokens: 2000,
      system: `You score a candidate's spoken answers to follow-up questions about their own submission. Score every listed answer on every parameter, 0-10.
Anchors: 9-10 precise and insightful, 7-8 clear and correct, 5-6 partial or generic, 3-4 vague or partly wrong, 0-2 no real answer, "I don't know", or just repeats the question.
Transcripts come from speech-to-text: ignore filler words, grammar and accent; judge substance. Admitting a gap honestly is better than bluffing, but still earns little on accuracy and depth.`,
      user: `PARAMETERS
${keys.map((k) => `- ${k}: ${FOLLOWUP_PARAMS[k].desc}`).join("\n")}

WHAT THEY SUBMITTED
${codeSummary ?? "(see questions)"}

ANSWERS TO SCORE
${spoken.map(({ t, i }) => `Q${i + 1} [${t.kind ?? "?"}]: ${t.question}\nA${i + 1}: ${t.answer}`).join("\n\n")}`,
    });
    for (const r of data.turns) byIndex.set(r.index, r);
  }

  const scored = turns.map((t, i) => {
    const hit = t.noAnswer || !t.answer?.trim() ? null : byIndex.get(i + 1);
    const m = new Map((hit?.scores ?? []).map((x) => [x.key, x.score]));
    const scores = keys.map((k) => ({ key: k, label: FOLLOWUP_PARAMS[k].label, score: clamp10(m.get(k) ?? 0) }));
    const score = clamp10(scores.reduce((a, x) => a + x.score, 0) / scores.length);
    return {
      question: t.question,
      kind: t.kind,
      answer: t.noAnswer ? null : t.answer,
      noAnswer: Boolean(t.noAnswer),
      scores,
      score,
      verdict: t.noAnswer ? "No answer: stayed silent past the limit." : (hit?.verdict ?? "Not scored."),
    };
  });
  const overall = Math.round((scored.reduce((a, x) => a + x.score, 0) / scored.length) * 10);
  return { overall, turns: scored };
}
