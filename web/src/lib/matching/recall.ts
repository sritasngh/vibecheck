import "server-only";
import { DATA_AS_OF, matchJobsToCandidate, runSql, searchJobs, sqlStringList } from "@/lib/hirist/api";
import type { HiristJobMatch } from "@/lib/hirist/types";
import type { CandidateInput } from "@/lib/profile/types";
import type { RecallSource } from "./types";

export interface RecallHit {
  id: number;
  sources: RecallSource[];
  hirist: { score: number; reasons: string[]; rank: number } | null;
}

const SENIORITY_WORDS =
  /\b(senior|sr|junior|jr|lead|principal|staff|associate|trainee|intern|ii|iii|iv|i|l\d)\b/gi;

/** Turn a headline like "Senior Software Engineer (Backend)" into a full-text query. */
export function headlineQuery(headline: string): string {
  return headline
    .replace(/[^a-zA-Z0-9 ]+/g, " ")
    .replace(SENIORITY_WORDS, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .slice(0, 5)
    .join(" ");
}

function daysBefore(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/**
 * Skill-overlap recall in SQL: the same idea as Hirist's match_jobs_to_candidate,
 * but works for any profile (an uploaded resume has no Hirist candidate id).
 */
async function recallBySkills(profile: CandidateInput, limit = 60): Promise<number[]> {
  const skills = profile.skills.slice(0, 25);
  if (skills.length === 0) return [];
  let inList: string;
  try {
    inList = sqlStringList(skills);
  } catch {
    return [];
  }
  const exp = profile.total_experience_yrs;
  const expFilter =
    exp === null
      ? ""
      : `AND (j.min_experience_yrs IS NULL OR j.min_experience_yrs <= ${exp + 1})
         AND (j.max_experience_yrs IS NULL OR j.max_experience_yrs >= ${Math.max(0, exp - 1)})`;
  const rows = await runSql<{ id: number }>(`
    SELECT js.job_id AS id, COUNT(*) AS matched, MAX(j.posted_at) AS posted_at
      FROM job_skills js
      JOIN jobs j ON j.id = js.job_id
     WHERE js.skill IN (${inList})
       AND j.status = 'active'
       AND j.posted_at >= '${daysBefore(DATA_AS_OF, 365)}'
       ${expFilter}
     GROUP BY js.job_id
     ORDER BY matched DESC, posted_at DESC
     LIMIT ${limit}`);
  return rows.map((r) => Number(r.id));
}

/**
 * Stage 1: wide, cheap recall from independent sources, merged.
 * - skills:       SQL skill overlap (any profile)
 * - search:       full-text search per target role, last 90 days, experience band
 * - hirist_match: Hirist's own matcher (only for Hirist sample candidates)
 */
export async function recallJobs(profile: CandidateInput, excludeJobIds: number[] = []): Promise<RecallHit[]> {
  const exclude = new Set(excludeJobIds);
  // One full-text search per target role (falls back to the headline).
  const roles = profile.target_roles.length ? profile.target_roles : [profile.headline];
  const queries = [...new Set(roles.map((r) => headlineQuery(r ?? "")).filter(Boolean))].slice(0, 3);

  const [matches, skillIds, searchHits] = await Promise.all([
    profile.hiristId
      ? matchJobsToCandidate(profile.hiristId, 50).catch(() => [] as HiristJobMatch[])
      : Promise.resolve([] as HiristJobMatch[]),
    recallBySkills(profile).catch((err) => {
      console.error("skill recall failed:", err instanceof Error ? err.message : err);
      return [] as number[];
    }),
    Promise.all(
      queries.map((query) =>
        searchJobs({
          query,
          experience_years: profile.total_experience_yrs ?? undefined,
          posted_after: daysBefore(DATA_AS_OF, 90),
          limit: queries.length > 1 ? 20 : 30,
        }).catch(() => []),
      ),
    ).then((lists) => lists.flat()),
  ]);

  const byId = new Map<number, RecallHit>();
  const add = (id: number, source: RecallSource, hirist: RecallHit["hirist"] = null) => {
    if (exclude.has(id)) return;
    const existing = byId.get(id);
    if (existing) {
      if (!existing.sources.includes(source)) existing.sources.push(source);
      if (hirist) existing.hirist = hirist;
    } else byId.set(id, { id, sources: [source], hirist });
  };
  matches.forEach((m, i) => add(m.id, "hirist_match", { score: m.score, reasons: m.reasons, rank: i + 1 }));
  skillIds.forEach((id) => add(id, "skills"));
  searchHits.forEach((h) => add(h.id, "search"));
  return [...byId.values()];
}
