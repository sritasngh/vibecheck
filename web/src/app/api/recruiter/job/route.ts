import { callTool } from "@/lib/hirist/client";

/** Full job posting as the recruiter sees it. Read-only, from the Hirist MCP. */
export interface JobDetail {
  id: number;
  title: string;
  designation: string | null;
  company: string;
  status: string;
  description: string;
  functional_area: string | null;
  min_experience_yrs: number | null;
  max_experience_yrs: number | null;
  min_salary_lpa: number | null;
  max_salary_lpa: number | null;
  work_mode: string | null;
  cities: string[];
  skills: string[];
  applications_count: number;
  posted_at: string | null;
}

/** GET /api/recruiter/job?id=125147 */
export async function GET(request: Request) {
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return Response.json({ error: "id must be a positive integer" }, { status: 400 });
  }
  try {
    const job = await callTool<JobDetail>("get_job", { job_id: id });
    return Response.json(job);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: `Could not load job ${id}: ${msg}` }, { status: 404 });
  }
}
