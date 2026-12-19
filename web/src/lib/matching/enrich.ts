import "server-only";
import { runSql, sqlIdList } from "@/lib/hirist/api";
import type { EnrichedJob, RecruiterFunnel } from "./types";

interface JobRow {
  id: number;
  title: string;
  designation: string | null;
  description: string | null;
  company: string | null;
  functional_area: string | null;
  min_experience_yrs: number | null;
  max_experience_yrs: number | null;
  min_salary_lpa: number | string | null;
  max_salary_lpa: number | string | null;
  salary_disclosed: number | null;
  work_mode: string | null;
  posted_on: string;
  applications_count: number | null;
  skills: string | null; // "Python*|AWS|..." (* = must-have)
  cities: string | null; // "Bengaluru / Bangalore|Hyderabad"
}

interface FunnelRow {
  job_id: number;
  total: number | string;
  untouched: number | string;
  other: number | string;
  shortlisted: number | string;
  rejected: number | string;
}

const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));

const DESCRIPTION_CHARS = 6000;

/**
 * Stage 2: load full details for many jobs in two SQL calls (one row per job),
 * instead of one get_job call per job. Keeps us far under the 120 req/min limit.
 */
export async function enrichJobs(jobIds: number[]): Promise<Map<number, EnrichedJob>> {
  if (jobIds.length === 0) return new Map();
  const ids = sqlIdList(jobIds);

  const [jobs, funnels] = await Promise.all([
    runSql<JobRow>(`
      SELECT j.id, j.title, j.designation, LEFT(j.description, ${DESCRIPTION_CHARS}) AS description,
             c.name AS company, fa.name AS functional_area,
             j.min_experience_yrs, j.max_experience_yrs, j.min_salary_lpa, j.max_salary_lpa,
             j.salary_disclosed, j.work_mode, DATE_FORMAT(j.posted_at, '%Y-%m-%d') AS posted_on,
             j.applications_count,
             (SELECT GROUP_CONCAT(CONCAT(js.skill, IF(js.is_mandatory = 1, '*', ''))
                     ORDER BY js.is_mandatory DESC SEPARATOR '|')
                FROM job_skills js WHERE js.job_id = j.id) AS skills,
             (SELECT GROUP_CONCAT(ci.name SEPARATOR '|')
                FROM job_locations jl JOIN cities ci ON ci.id = jl.city_id
               WHERE jl.job_id = j.id) AS cities
        FROM jobs j
        LEFT JOIN companies c ON c.id = j.company_id
        LEFT JOIN functional_areas fa ON fa.id = j.functional_area_id
       WHERE j.id IN (${ids})`),
    runSql<FunnelRow>(`
      SELECT job_id, COUNT(*) AS total,
             SUM(status = 'Applied') AS untouched,
             SUM(status = 'Other') AS other,
             SUM(status IN ('Shortlisted', 'Called')) AS shortlisted,
             SUM(status = 'Rejected') AS rejected
        FROM applications
       WHERE job_id IN (${ids})
       GROUP BY job_id`),
  ]);

  const funnelById = new Map<number, RecruiterFunnel>();
  for (const f of funnels) {
    const total = Number(f.total);
    const untouched = Number(f.untouched);
    const other = Number(f.other);
    funnelById.set(Number(f.job_id), {
      total,
      untouched,
      reviewed: Math.max(0, total - untouched - other),
      shortlisted: Number(f.shortlisted),
      rejected: Number(f.rejected),
    });
  }

  const out = new Map<number, EnrichedJob>();
  for (const r of jobs) {
    const id = Number(r.id);
    out.set(id, {
      id,
      title: r.title,
      designation: r.designation,
      description: r.description ?? "",
      company: r.company,
      functional_area: r.functional_area,
      min_experience_yrs: num(r.min_experience_yrs),
      max_experience_yrs: num(r.max_experience_yrs),
      min_salary_lpa: num(r.min_salary_lpa),
      max_salary_lpa: num(r.max_salary_lpa),
      salary_disclosed: r.salary_disclosed === 1,
      work_mode: r.work_mode,
      posted_on: r.posted_on,
      applications_count: Number(r.applications_count ?? 0),
      skills: (r.skills ?? "")
        .split("|")
        .filter(Boolean)
        .map((s) => ({ name: s.replace(/\*$/, ""), mustHave: s.endsWith("*") })),
      cities: (r.cities ?? "").split("|").filter(Boolean),
      funnel: funnelById.get(id) ?? { total: 0, untouched: 0, reviewed: 0, shortlisted: 0, rejected: 0 },
    });
  }
  return out;
}
