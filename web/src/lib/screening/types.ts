import { z } from "zod";

/**
 * How a candidate is screened depends on the role:
 * - build:     engineers, data, QA, DevOps: ship a working prototype with any AI tools
 * - design:    UI/UX, product/visual designers: a design challenge (Figma/prototype + rationale)
 * - case:      PM, business analyst, project manager: a written case study / spec
 * - interview: roles with nothing to build (brand, sales, HR, ops leadership): voice interview only
 */
export const SCREEN_MODES = ["build", "design", "case", "interview"] as const;
export type ScreenMode = (typeof SCREEN_MODES)[number];

export const MODE_LABEL: Record<ScreenMode, string> = {
  build: "Build challenge",
  design: "Design challenge",
  case: "Case study",
  interview: "Voice interview",
};

/** Default session length per mode (minutes). The whole session, intro to last answer. */
export const MODE_DURATION_MIN: Record<ScreenMode, number> = {
  build: 120,
  design: 120,
  case: 90,
  interview: 30,
};

/** Voice follow-up questions after the work (interview mode: the whole interview). */
export const MODE_FOLLOWUP_TURNS: Record<ScreenMode, number> = {
  build: 4,
  design: 4,
  case: 4,
  interview: 7,
};

export const DeliverableSchema = z.object({
  key: z.string().describe("snake_case id, e.g. repo_url"),
  label: z.string(),
  kind: z.enum(["url", "text", "longtext"]),
  required: z.boolean(),
  hint: z.string().describe("one line telling the candidate what to put here"),
});
export type Deliverable = z.infer<typeof DeliverableSchema>;

export const ChallengeSchema = z.object({
  title: z.string(),
  scenario: z.string().describe("2-4 short paragraphs: the realistic business situation, grounded in the JD"),
  tasks: z.array(z.string()).describe("3-6 concrete things to produce, in order"),
  constraints: z.array(z.string()).describe("scope limits, what to skip, what is allowed"),
  deliverables: z.array(DeliverableSchema),
  stretch: z.array(z.string()).describe("optional extras for strong candidates"),
});
export type Challenge = z.infer<typeof ChallengeSchema>;

export const RubricItemSchema = z.object({
  criterion: z.string(),
  weight: z.number().describe("percent; all weights sum to 100"),
  look_for: z.string(),
});
export type RubricItem = z.infer<typeof RubricItemSchema>;

/** What the LLM generates from the JD. */
export const PlanDraftSchema = z.object({
  mode: z.enum(SCREEN_MODES),
  mode_reason: z.string(),
  role_summary: z.string().describe("one sentence: what this person will actually do"),
  intro_script: z
    .string()
    .describe("what the AI interviewer says aloud to open (under 70 words), ending by asking for a 60-90s self-introduction"),
  challenge: ChallengeSchema.nullable().describe("null when mode is interview"),
  question_bank: z
    .array(z.string())
    .describe("interview mode: 8 role-specific questions; other modes: 4 follow-up angles about the submitted work"),
  rubric: z.array(RubricItemSchema),
  assistant_boundaries: z
    .string()
    .describe("what the help assistant may and may not do for this challenge (no solving it for them)"),
});
export type PlanDraft = z.infer<typeof PlanDraftSchema>;

export interface ScreeningJob {
  id: number;
  title: string;
  company: string | null;
  family: string | null;
  category: string | null;
  minExp: number | null;
  maxExp: number | null;
  skills: string[];
  mustHaves: string[];
  description: string;
}

export interface ScreeningPlan extends PlanDraft {
  job: Omit<ScreeningJob, "description">;
  durationMin: number;
  followupTurns: number;
  generatedAt: string;
}

export type SessionStatus = "invited" | "intro" | "work" | "followup" | "completed";

export interface HelpEntry {
  at: string;
  question: string;
  reply: string;
  category: "clarification" | "concept" | "debugging" | "tooling" | "solution_request" | "other";
  refused: boolean;
}

export interface VoiceTurn {
  question: string;
  answer: string | null;
  askedAt: string;
  answeredAt: string | null;
  inputMode: "voice" | "text" | null;
  answerSec: number | null;
}

export interface Evaluation {
  overall: number; // 0-100
  recommendation: "shortlist" | "maybe" | "reject";
  headline: string;
  rubric: { criterion: string; weight: number; score: number; evidence: string }[];
  strengths: string[];
  concerns: string[];
  ai_collaboration: string;
  help_dependence: "low" | "medium" | "high";
  ownership_check: string;
  evaluatedAt: string;
}

export interface ScreeningSession {
  id: string; // candidate invite token
  reviewId: string; // recruiter-only token
  createdAt: string;
  candidate: { name: string; hiristId: number | null; email?: string | null };
  plan: ScreeningPlan;
  status: SessionStatus;
  startedAt: string | null;
  deadline: string | null;
  intro: { transcript: string; inputMode: "voice" | "text"; sec: number | null; at: string; ack?: string } | null;
  workStartedAt: string | null;
  submission: { fields: Record<string, string>; at: string; late: boolean; autoSubmitted: boolean } | null;
  help: HelpEntry[];
  followup: VoiceTurn[];
  completedAt: string | null;
  evaluation: Evaluation | null;
}

/** One row in the candidate's Screening tab (the "you're shortlisted" email). */
export interface InboxItem {
  id: string;
  createdAt: string;
  candidateName: string;
  job: { id: number; title: string; company: string | null };
  mode: ScreenMode;
  durationMin: number;
  status: SessionStatus;
  roleSummary: string;
}

/** What the candidate's browser is allowed to see. */
export type CandidateView = Omit<ScreeningSession, "reviewId" | "evaluation" | "plan"> & {
  plan: Omit<ScreeningPlan, "rubric" | "question_bank" | "assistant_boundaries" | "mode_reason">;
  now: string;
};

export function toCandidateView(s: ScreeningSession): CandidateView {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { reviewId, evaluation, plan, ...rest } = s;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { rubric, question_bank, assistant_boundaries, mode_reason, ...safePlan } = plan;
  return { ...rest, plan: safePlan, now: new Date().toISOString() };
}
