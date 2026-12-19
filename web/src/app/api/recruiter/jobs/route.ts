import { DATA_AS_OF, runSql } from "@/lib/hirist/api";

/** GET /api/recruiter/jobs: active jobs with the most applications on the last day of data, for the job picker. */
export async function GET() {
  try {
    const rows = await runSql<{ id: number; title: string; company: string; n: number }>(
      `SELECT j.id, j.title, c.name AS company, COUNT(*) AS n
         FROM applications a JOIN jobs j ON j.id = a.job_id JOIN companies c ON c.id = j.company_id
        WHERE a.applied_on = (SELECT MAX(applied_on) FROM applications) AND j.status = 'active'
        GROUP BY j.id, j.title, c.name ORDER BY n DESC LIMIT 12`,
    );
    return Response.json({ dataAsOf: DATA_AS_OF, jobs: rows });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
