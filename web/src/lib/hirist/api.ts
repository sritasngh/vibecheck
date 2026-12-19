import "server-only";
import { callTool } from "./client";
import type {
  CandidateProfile,
  CandidateSummary,
  HiristJobMatch,
  HiristJobSearchHit,
  Paged,
  SqlResult,
} from "./types";

/** Last day of data in the Hirist snapshot. "Now" for freshness math. */
export const DATA_AS_OF = process.env.HIRIST_DATA_AS_OF ?? "2026-12-15";

export function getCandidate(candidateId: number, applicationsLimit = 0) {
  return callTool<CandidateProfile>("get_candidate", {
    candidate_id: candidateId,
    applications_limit: applicationsLimit,
  });
}

export function searchCandidates(args: {
  query?: string;
  skills?: string[];
  min_experience_yrs?: number;
  max_experience_yrs?: number;
  city?: string;
  limit?: number;
}) {
  return callTool<Paged<CandidateSummary>>("search_candidates", args);
}

export async function matchJobsToCandidate(candidateId: number, limit = 50) {
  const res = await callTool<{ candidate_id: number; results: HiristJobMatch[] }>(
    "match_jobs_to_candidate",
    { candidate_id: candidateId, limit, exclude_applied: true },
  );
  return res.results;
}

export async function searchJobs(args: {
  query?: string;
  skills?: string[];
  city?: string;
  experience_years?: number;
  posted_after?: string;
  sort?: "relevance" | "newest" | "salary" | "most_applied";
  limit?: number;
}) {
  const res = await callTool<Paged<HiristJobSearchHit>>("search_jobs", args);
  return res.results;
}

export async function runSql<T>(sql: string): Promise<T[]> {
  const res = await callTool<SqlResult<T>>("run_sql", { sql });
  return res.rows;
}

/** Only for numeric id lists we build ourselves; never interpolate user text. */
export function sqlIdList(ids: number[]): string {
  const clean = ids.filter((n) => Number.isInteger(n) && n > 0);
  if (clean.length === 0) throw new Error("sqlIdList: no valid ids");
  return clean.join(",");
}

const SAFE_SQL_STRING = /^[\p{L}\p{N} +#./&()_-]{1,60}$/u;

/**
 * Quote a list of short strings (skill names) for an IN (...) clause.
 * Values come from resumes, so anything outside a strict character set is dropped.
 */
export function sqlStringList(values: string[]): string {
  const clean = [...new Set(values.map((v) => v.trim()).filter((v) => SAFE_SQL_STRING.test(v)))];
  if (clean.length === 0) throw new Error("sqlStringList: no valid values");
  return clean.map((v) => `'${v.replace(/'/g, "''")}'`).join(",");
}
