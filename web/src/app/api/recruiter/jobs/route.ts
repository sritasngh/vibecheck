import { DATA_AS_OF, runSql } from "@/lib/hirist/api";

/**
 * GET /api/recruiter/jobs: active jobs with the most applicants in the demo window, for the job picker.
 * The window (24h ending at the data cut-off) overlaps the last two dates, since applied_on has no time.
 */
export async function GET() {
  try {
    const rows = await runSql<{ id: number; title: string; company: string; n: number }>(
      `SELECT j.id, j.title, c.name AS company, COUNT(DISTINCT a.candidate_id) AS n
         FROM applications a JOIN jobs j ON j.id = a.job_id JOIN companies c ON c.id = j.company_id
        WHERE a.applied_on >= (SELECT MAX(applied_on) - INTERVAL 1 DAY FROM applications) AND j.status = 'active'
        GROUP BY j.id, j.title, c.name ORDER BY n DESC LIMIT 12`,
    );
    return Response.json({ dataAsOf: DATA_AS_OF, jobs: rows });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
