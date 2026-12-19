import "server-only";
import { z } from "zod";
import { jsonCompletion, MODELS } from "@/lib/llm/divyam";
import type { HelpEntry, ScreeningSession } from "./types";
import { MODE_LABEL } from "./types";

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
  done: z.boolean().describe("true only if enough evidence has been gathered or the turn budget is used"),
  question: z.string().describe("the next question, spoken aloud: one question, under 45 words, no lists"),
});

export async function nextFollowupQuestion(
  s: ScreeningSession,
  repoContext: string,
): Promise<{ done: boolean; question: string }> {
  const asked = s.followup.filter((t) => t.answer !== null);
  if (asked.length >= s.plan.followupTurns) return { done: true, question: "" };

  const transcript = asked.map((t, i) => `Q${i + 1}: ${t.question}\nA${i + 1}: ${t.answer}`).join("\n\n");
  const isInterview = s.plan.mode === "interview";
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
    system: `You are a sharp, friendly voice interviewer for: ${jobLine(s)}. Round type: ${MODE_LABEL[s.plan.mode]}.
${
  isInterview
    ? "This voice conversation IS the assessment. Work through the question bank in spirit, but adapt: if an answer was vague, ask for a concrete example, numbers or what they personally did before moving on."
    : "The candidate has just submitted their work (links only, no written notes). Across the conversation you MUST cover: their overall approach and the key trade-off, and how they used AI tools (what they delegated, what the AI got wrong, how they verified). Then probe ownership: specific choices, what breaks, what they'd change. Reference concrete details from the repo/submission so a copy-paster would struggle. Start with the approach if it hasn't been covered."
}
Rules: one question at a time, conversational, under 45 words, no preamble like "great answer". Never repeat a question. Question ${asked.length + 1} of at most ${s.plan.followupTurns}.`,
    user: `QUESTION BANK / ANGLES
${s.plan.question_bank.map((q, i) => `${i + 1}. ${q}`).join("\n")}

${isInterview ? "" : `CHALLENGE\n${challengeText(s)}\n\nSUBMISSION\n${submission}\n\nREPO\n${repoContext}\n\n`}SELF-INTRO
${s.intro?.transcript ?? "(none)"}

CONVERSATION SO FAR
${transcript || "(none yet)"}`,
  });
  if (asked.length >= s.plan.followupTurns) return { done: true, question: "" };
  return data;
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
  if (!s.intro?.transcript) return fallback;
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
