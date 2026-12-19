import "server-only";
import { z } from "zod";
import { jsonCompletion, MODELS } from "@/lib/llm/divyam";
import { untestedSkills } from "./skills";
import type { HelpEntry, QuestionKind, ScreeningSession } from "./types";
import { MODE_LABEL, QUESTION_KINDS } from "./types";

function challengeText(s: ScreeningSession): string {
  const c = s.plan.challenge;
  if (!c) return "(no challenge: voice interview only)";
  return `${c.title}
${c.scenario}
Tasks:
${c.tasks.map((t, i) => `${i + 1}. ${t}`).join("\n")}
Constraints: ${c.constraints.join("; ")}
Deliverables: ${c.deliverables.map((d) => `${d.label}${d.required ? " (required)" : ""}`).join("; ")}`;
}

function jobLine(s: ScreeningSession): string {
  const j = s.plan.job;
  return `${j.title} at ${j.company ?? "the company"} (${j.minExp ?? "?"}-${j.maxExp ?? "?"} yrs; skills: ${j.skills.slice(0, 12).join(", ")})`;
}

// ---------------------------------------------------------------- assistant

const AssistSchema = z.object({
  reply: z.string().describe("the answer shown to the candidate, plain text, under 120 words"),
  category: z.enum(["clarification", "concept", "debugging", "tooling", "solution_request", "other"]),
  refused: z.boolean().describe("true if you declined because it would solve the challenge for them"),
});

export async function assistantReply(s: ScreeningSession, message: string): Promise<Omit<HelpEntry, "at" | "question">> {
  const history = s.help
    .slice(-6)
    .map((h) => `Candidate: ${h.question}\nAssistant: ${h.reply}`)
    .join("\n\n");
  const { data } = await jsonCompletion({
    schema: AssistSchema,
    schemaName: "assistant_reply",
    model: MODELS.fast,
    maxTokens: 700,
    system: `You are the help desk inside a timed hiring challenge for: ${jobLine(s)}.
The candidate may use any AI tools to do the work; you are NOT one of those tools. Your job is to unblock them without doing the challenge.

You may: clarify requirements and scope, say what is out of scope, explain a concept briefly, help with environment/tooling problems (install errors, ports, deploy hiccups), point them in a direction with a question.
You must not: write the solution code, pick the architecture or design for them, draft their case answer, or rank their options. If asked, decline kindly in one sentence and offer a nudge instead (refused=true, category=solution_request).
Recruiter's boundaries for this challenge: ${s.plan.assistant_boundaries}

THE CHALLENGE
${challengeText(s)}

Be brief and friendly. Plain text, no markdown headings. Every exchange is logged for the recruiter.`,
    user: `${history ? `Earlier in this session:\n${history}\n\n` : ""}Candidate now asks:\n${message}`,
  });
  return data;
}

// ---------------------------------------------------------------- follow-up interviewer

const NextQuestionSchema = z.object({
  kind: z.enum(QUESTION_KINDS),
  question: z
    .string()
    .describe("the next question, spoken aloud: ONE question, under 40 words, no lists, no compound 'and also' questions"),
});

function turnLog(s: ScreeningSession) {
  return s.followup
    .filter((t) => t.answer !== null)
    .map((t, i) => {
      const meta = t.noAnswer
        ? "[NO ANSWER: stayed silent, we moved on]"
        : `[${t.inputMode === "text" ? "typed" : "spoken"}${t.latencySec != null ? `, started after ${t.latencySec}s` : ""}]`;
      return `Q${i + 1} (${t.kind ?? "?"}): ${t.question}\nA${i + 1} ${meta}: ${t.noAnswer ? "-" : t.answer}`;
    })
    .join("\n\n");
}

/**
 * Pick the next question. The interviewer works through a plan of question
 * kinds but adapts: weak or vague answers get a counter-question on the spot.
 */
export async function nextFollowupQuestion(
  s: ScreeningSession,
  repoContext: string,
): Promise<{ done: boolean; question: string; kind: QuestionKind }> {
  const asked = s.followup.filter((t) => t.answer !== null);
  const budget = s.plan.followupTurns;
  if (asked.length >= budget) return { done: true, question: "", kind: "reflection" };

  const isInterview = s.plan.mode === "interview";
  const kinds = asked.map((t) => t.kind);
  const counters = kinds.filter((k) => k === "counter").length;
  const last = asked[asked.length - 1];
  const remaining = budget - asked.length;
  // Skills in this round's rubric that no question has touched yet: cover them before the turns run out.
  const untested = untestedSkills(s);
  const coverage = untested.length
    ? `Not yet tested: ${untested.map((k) => `${k.label} (ask: ${k.probes.join(" or ")})`).join("; ")}. ${
        untested.length >= remaining ? "Turns are running out: the next question MUST test one of these." : "Cover these before the round ends."
      }`
    : "Every skill in the rubric has been probed at least once.";

  const plan = isInterview
    ? "experience → decision → counter → constraint_change → counter → experience → decision → reflection"
    : "approach → decision → counter → constraint_change → ai_usage → counter or reflection";

  const submission = s.submission
    ? Object.entries(s.submission.fields)
        .map(([k, v]) => `${k}: ${v.slice(0, 2500)}`)
        .join("\n")
    : "(nothing submitted)";

  const { data } = await jsonCompletion({
    schema: NextQuestionSchema,
    schemaName: "next_question",
    model: MODELS.fast,
    maxTokens: 400,
    system: `You are a sharp, fair senior interviewer for: ${jobLine(s)}. Round: ${MODE_LABEL[s.plan.mode]}.
${
  isInterview
    ? "This voice conversation IS the assessment."
    : "The candidate built their submission with any AI tools they liked, so the build itself proves little. What matters: how they think, the decisions they made, and how they handle being challenged."
}

Question kinds:
- approach: how they framed and planned the problem.
- decision: one specific choice they made, and the alternatives they rejected.
- counter: push back on something they JUST said or chose. Name it, then challenge it with a concrete scenario or a strong alternative ("If X happens, doesn't your Y break?" / "Why not Z, which avoids that?"). Not hostile, but don't accept hand-waving.
- constraint_change: change one constraint and ask what they'd change (10x scale, half the budget, a new compliance rule, a deadline cut).
- ai_usage: what they delegated to AI, where it was wrong, and how they verified.
- experience: a concrete past situation they personally owned, with outcome and numbers.
- reflection: what they'd do differently, or what they're least sure about.

Default order: ${plan}. Adapt it:
- If the last answer was vague, generic, or dodged the question, the next question is a counter on that exact point (ask for specifics).
- If the last answer was strong, raise the difficulty (counter or constraint_change).
- If the last turn was NO ANSWER: move forward. Switch to a DIFFERENT topic (never re-ask or rephrase the skipped one), using constraint_change, ai_usage, decision on another part, or experience.
- Ask at least 2 counter questions in total (asked so far: ${counters}; turns left: ${remaining}).
- At most 2 counters on the same point. After two, move to a different decision or topic.
- Coverage: ${coverage}
- Reference concrete details from their submission or earlier answers so it can't be answered generically.
Style: one question, under 40 words, conversational, no praise ("great answer"), no preamble. Never repeat a question.`,
    user: `QUESTION BANK / ANGLES
${s.plan.question_bank.map((q, i) => `${i + 1}. ${q}`).join("\n")}

WHAT TO PUSH BACK ON (recruiter notes)
${s.plan.rubric_focus?.counter ?? "-"}

${isInterview ? "" : `CHALLENGE\n${challengeText(s)}\n\nSUBMISSION\n${submission}\n\nREPO\n${repoContext}\n\n`}SELF-INTRO
${s.intro?.transcript ?? "(none)"}

CONVERSATION SO FAR
${turnLog(s) || "(none yet)"}
${last ? `\nLAST TURN: ${last.noAnswer ? "no answer" : `"${(last.answer ?? "").slice(0, 600)}"`}` : ""}

Question ${asked.length + 1} of ${budget}.`,
  });
  return { done: false, question: data.question, kind: data.kind };
}

export function closingLine(s: ScreeningSession): string {
  return `Thank you${s.candidate.name ? `, ${s.candidate.name.split(" ")[0]}` : ""}. That's the end of the round. The ${
    s.plan.job.company ?? "hiring"
  } team will review everything and get back to you soon.`;
}

// ---------------------------------------------------------------- intro acknowledgement

const AckSchema = z.object({
  ack: z.string().describe("spoken reply, under 40 words"),
});

/** A short, human reply to the self-intro before the challenge opens. */
export async function introAck(s: ScreeningSession): Promise<string> {
  const first = s.candidate.name.split(" ")[0] || "";
  const fallback = `Thanks${first ? `, ${first}` : ""}, great to meet you. Your challenge is ready on the next screen. Take a minute to read it, and good luck.`;
  if (!s.intro?.transcript || s.intro.inputMode === "none") {
    return `No problem${first ? `, ${first}` : ""}. Let's go straight to it. Your challenge is ready on the next screen. Good luck.`;
  }
  try {
    const { data } = await jsonCompletion({
      schema: AckSchema,
      schemaName: "intro_ack",
      model: MODELS.fast,
      maxTokens: 200,
      system: `You are a warm voice interviewer for: ${jobLine(s)}. The candidate just introduced themselves. Reply in under 40 words: thank them${first ? ` by first name (${first})` : ""}, reflect ONE specific thing they said that's relevant to this role (no flattery, no judgement), then say the ${MODE_LABEL[s.plan.mode].toLowerCase()} is ready on the next screen and wish them luck. Plain spoken English, no markdown.`,
      user: s.intro.transcript.slice(0, 3000),
    });
    return data.ack.trim() || fallback;
  } catch {
    return fallback;
  }
}
