import type { CandidateInput } from "@/lib/profile/types";
import type { JobEvaluation } from "./evaluate";

export type RecallSource = "hirist_match" | "skills" | "search";

/** A job with everything we need to score it, loaded in bulk via run_sql. */
export interface EnrichedJob {
  id: number;
  title: string;
  designation: string | null;
  description: string;
  company: string | null;
  functional_area: string | null;
  min_experience_yrs: number | null;
  max_experience_yrs: number | null;
  min_salary_lpa: number | null;
  max_salary_lpa: number | null;
  salary_disclosed: boolean;
  work_mode: string | null;
  posted_on: string;
  applications_count: number;
  skills: { name: string; mustHave: boolean }[];
  cities: string[];
  funnel: RecruiterFunnel;
}

/** What recruiters actually did with this job's applications. */
export interface RecruiterFunnel {
  total: number;
  untouched: number; // still "Applied"
  reviewed: number; // viewed, downloaded, saved, called, shortlisted or rejected
  shortlisted: number; // shortlisted or called
  rejected: number;
}

export type FlagKind = "good" | "warn" | "bad";
export interface Flag {
  kind: FlagKind;
  label: string;
}

export interface PreScore {
  score: number; // 0–100, deterministic
  components: {
    mustHaves: number;
    skills: number;
    role: number;
    experience: number;
    location: number;
    salary: number;
    freshness: number;
    responsiveness: number;
    interests: number;
  };
  matchedSkills: string[];
  missingMustHaves: string[];
  missingSkills: string[];
  daysSincePosted: number;
  reviewRate: number | null; // share of applications a recruiter acted on
  flags: Flag[];
}

export type Verdict = "strong_apply" | "apply" | "maybe" | "skip";

export interface RankedJob {
  rank: number;
  job: EnrichedJob;
  sources: RecallSource[];
  hirist: { score: number; reasons: string[]; rank: number } | null;
  pre: PreScore;
  evaluation: (JobEvaluation & { verdict: Verdict }) | null;
}

export interface MatchRun {
  candidate: CandidateInput;
  results: RankedJob[];
  stats: {
    recalled: number;
    fromHiristMatch: number;
    fromSkills: number;
    fromSearch: number;
    evaluated: number;
    evalCacheHits: number;
    evalFailures: number;
    staleSkipped: number;
    promptTokens: number;
    completionTokens: number;
    ms: number;
    llm: boolean;
    dataAsOf: string;
  };
}
