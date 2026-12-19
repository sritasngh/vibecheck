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
  build: 6,
  design: 6,
  case: 6,
  interview: 8,
};

/** If the candidate hasn't started speaking this long after a question, we move on (and flag it). */
export const NO_START_SEC = 15;

/**
 * Fixed rubric, so every candidate (and every job) is scored on the same scale.
 * Anyone can ship a prototype with AI tools now, so the build itself weighs
 * little: thinking, decisions and how they handle pushback weigh most.
 */
export const CRITERIA = {
  approach: { label: "Problem framing & approach", desc: "Understood the real problem, scoped it, chose a sensible plan before building" },
  decisions: { label: "Decisions & trade-offs", desc: "Made explicit choices, knows the alternatives and why they rejected them, honest about costs" },
  counter: { label: "Handling counter-questions", desc: "Under pushback: defends with reasons, adapts when the challenge is right, admits gaps without bluffing" },
  depth: { label: "Depth of thinking", desc: "First principles, edge cases, failure modes, scale; reasons beyond the happy path" },
  ai: { label: "AI collaboration & verification", desc: "Directed AI tools deliberately, verified output, caught where the AI was wrong" },
  execution: { label: "Execution", desc: "The submitted work exists, runs or is coherent, and matches what they describe" },
  experience: { label: "Relevant experience & impact", desc: "Concrete, owned examples with outcomes and numbers, not team-level generalities" },
  communication: { label: "Communication", desc: "Clear, structured, concise; adapts explanation to the listener" },
} as const;
export type CriterionKey = keyof typeof CRITERIA;

export const MODE_WEIGHTS: Record<ScreenMode, Partial<Record<CriterionKey, number>>> = {
  build: { approach: 20, decisions: 25, counter: 20, depth: 15, ai: 10, execution: 10 },
  design: { approach: 20, decisions: 25, counter: 20, depth: 15, ai: 10, execution: 10 },
  case: { approach: 25, decisions: 25, counter: 20, depth: 15, ai: 5, execution: 10 },
  interview: { experience: 25, decisions: 25, counter: 20, depth: 20, communication: 10 },
};

export const QUESTION_KINDS = ["approach", "decision", "counter", "constraint_change", "ai_usage", "experience", "reflection"] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];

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

export interface RubricItem {
  key: CriterionKey;
  criterion: string;
  weight: number;
  look_for: string;
}

/** JD-specific "what good looks like" for each fixed criterion (weights stay fixed in code). */
export const RubricFocusSchema = z.object({
  approach: z.string(),
  decisions: z.string(),
  counter: z.string().describe("which of their likely decisions to push back on, and what a strong defence sounds like"),
  depth: z.string(),
  ai: z.string(),
  execution: z.string(),
  experience: z.string(),
  communication: z.string(),
});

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
  rubric_focus: RubricFocusSchema.describe("one line per criterion: what a strong candidate shows for THIS job"),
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
  rubric: RubricItem[];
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
  kind?: QuestionKind;
  answer: string | null;
  askedAt: string;
  answeredAt: string | null;
  inputMode: "voice" | "text" | "none" | null;
  answerSec: number | null;
  /** Seconds from the end of the question to the first word. */
  latencySec?: number | null;
  /** Candidate stayed silent past NO_START_SEC; we moved on. */
  noAnswer?: boolean;
}

export interface SessionSignals {
  workMinutes: number | null;
  late: boolean;
  autoSubmitted: boolean;
  helpTotal: number;
  helpSolutionRequests: number;
  answers: number;
  noAnswers: number;
  typedAnswers: number;
  medianLatencySec: number | null;
  slowStarts: number; // answers that started after 8s
}

/** Parameters the submitted code is scored on (0-10 each), weighted to a 0-100 code score. */
export const CODE_PARAMS = {
  coverage: { label: "Requirements coverage", weight: 25, desc: "Every task in the brief is implemented; nothing required is missing" },
  correctness: { label: "API design & correctness", weight: 20, desc: "Sensible endpoints and status codes, logic is right, edge cases handled" },
  errors: { label: "Validation & error handling", weight: 20, desc: "Input validated, failures return a consistent shape and correct HTTP status" },
  structure: { label: "Code structure & quality", weight: 15, desc: "Clear separation of concerns, readable, no dead code, async used correctly" },
  tests: { label: "Automated tests", weight: 10, desc: "Meaningful tests exist and cover the important routes and failures" },
  docs: { label: "README & run instructions", weight: 10, desc: "Someone else can set it up and run it; trade-offs and limits are explained" },
} as const;
export type CodeParamKey = keyof typeof CODE_PARAMS;

/** Parameters each follow-up answer is scored on (0-10 each, equal weight). */
export const FOLLOWUP_PARAMS = {
  relevance: { label: "Answers the question", desc: "Addresses what was actually asked instead of repeating it or drifting" },
  accuracy: { label: "Technical accuracy", desc: "What they say is correct" },
  depth: { label: "Depth & specificity", desc: "Concrete reasons, trade-offs, examples; not generic" },
  ownership: { label: "Ownership of the code", desc: "Refers to their own code and decisions in a way only the author could" },
} as const;
export type FollowupParamKey = keyof typeof FOLLOWUP_PARAMS;

export interface CodeScore {
  overall: number; // 0-100
  source: "archive" | "repo";
  params: { key: CodeParamKey; label: string; weight: number; score: number; evidence: string }[];
  summary: string;
}

export interface FollowupScore {
  overall: number; // 0-100, mean of all turns (silences count as 0)
  turns: {
    question: string;
    kind?: QuestionKind;
    answer: string | null;
    noAnswer: boolean;
    scores: { key: FollowupParamKey; label: string; score: number }[];
    score: number; // 0-10, mean of the params
    verdict: string;
  }[];
}

/** How the final score was put together (weights in %, parts 0-100). */
export interface ScoreBlend {
  rubric: { weight: number; score: number };
  code: { weight: number; score: number } | null;
  followups: { weight: number; score: number } | null;
}

export interface Evaluation {
  overall: number; // 0-100, weighted from the fixed rubric
  recommendation: "shortlist" | "maybe" | "reject";
  recommendationReason: string;
  confidence: "low" | "medium" | "high";
  headline: string;
  rubric: { key?: string; criterion: string; weight: number; score: number; evidence: string }[];
  red_flags?: string[];
  critical_red_flag?: boolean;
  signals?: SessionSignals;
  strengths: string[];
  concerns: string[];
  ai_collaboration: string;
  help_dependence: "low" | "medium" | "high";
  ownership_check: string;
  /** Code reviewed file by file against the brief (absent if nothing to read). */
  code?: CodeScore | null;
  /** Each follow-up answer scored on its own. */
  followups?: FollowupScore | null;
  /** Weights used for the overall score. */
  blend?: ScoreBlend;
  evaluatedAt: string;
}

export type SkipReason = "ignored_dir" | "ignored_file" | "binary" | "too_large" | "unsafe_path" | "limit" | "secret";

export interface ExtractedFile {
  path: string;
  bytes: number;
  loc: number;
  lang: string;
}

/** A zipped prototype uploaded by the candidate. Stored on disk, never served to the candidate. */
export interface Archive {
  path: string;
  sha256: string;
  sizeBytes: number;
  extractedDir?: string;
  files?: ExtractedFile[];
  skipped?: { path: string; reason: SkipReason }[];
  flags?: string[];
  oldestMtime?: string;
}

export interface CodeRef {
  path: string;
  lines: string; // "L10-L42"
}

/** Factual description of a submitted prototype, built from its code (no scoring here). */
export interface PrototypeDigest {
  summary: string;
  briefCoverage: { requirement: string; status: "done" | "partial" | "missing"; evidence: string }[];
  stack: string[];
  designDecisions: string[];
  gaps: string[];
  codeMap: { path: string; role: string; loc: number }[];
  hotspots: (CodeRef & { note: string })[];
  codeStats: { files: number; loc: number; languages: Record<string, number>; partialView: boolean };
  integrityFlags: string[];
}

/** Result of a server-side reachability check on a submitted link (informational, never blocks). */
export interface LiveCheck {
  reachable: boolean;
  httpStatus?: number;
  title?: string;
  checkedAt: string;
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
  intro: {
    transcript: string;
    inputMode: "voice" | "text" | "none";
    sec: number | null;
    at: string;
    ack?: string;
    latencySec?: number | null;
  } | null;
  workStartedAt: string | null;
  submission: {
    fields: Record<string, string>;
    at: string;
    late: boolean;
    autoSubmitted: boolean;
    /** Reachability of each submitted URL, keyed by deliverable key. Filled in after final submit. */
    linkChecks?: Record<string, LiveCheck>;
    /** Zipped prototype, if the candidate uploaded one (build mode). */
    archive?: Archive;
  } | null;
  /** Built from the zipped prototype once extracted. Feeds the follow-up interview and the evaluation. */
  digest?: PrototypeDigest | null;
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
export type CandidateView = Omit<ScreeningSession, "reviewId" | "evaluation" | "plan" | "submission" | "digest"> & {
  plan: Omit<ScreeningPlan, "rubric" | "rubric_focus" | "question_bank" | "assistant_boundaries" | "mode_reason">;
  submission: (Omit<NonNullable<ScreeningSession["submission"]>, "archive" | "linkChecks"> & {
    archive?: { sizeBytes: number; files: number };
  }) | null;
  now: string;
};

export function toCandidateView(s: ScreeningSession): CandidateView {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { reviewId, evaluation, plan, ...rest } = s;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { rubric, rubric_focus, question_bank, assistant_boundaries, mode_reason, ...safePlan } = plan;
  // Server file locations, link checks and the digest stay on the server.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { digest, submission: sub, ...restNoDigest } = rest;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { linkChecks, archive, ...subRest } = sub ?? { fields: {}, at: "", late: false, autoSubmitted: false };
  const submission = sub
    ? { ...subRest, archive: archive ? { sizeBytes: archive.sizeBytes, files: archive.files?.length ?? 0 } : undefined }
    : null;
  return { ...restNoDigest, submission, plan: safePlan, now: new Date().toISOString() };
}
