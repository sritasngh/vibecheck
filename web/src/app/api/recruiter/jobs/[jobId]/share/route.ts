import { isRecruiter, signShare } from "@/lib/screening/auth";

const SEVEN_DAYS = 7 * 24 * 3600 * 1000;

/** POST /api/recruiter/jobs/:jobId/share → { url, expiresAt }: read-only, anonymised shortlist link for HR. */
export async function POST(request: Request, ctx: RouteContext<"/api/recruiter/jobs/[jobId]/share">) {
  const jobId = Number((await ctx.params).jobId);
  if (!Number.isInteger(jobId) || jobId <= 0) return Response.json({ error: "Invalid job id" }, { status: 400 });
  if (!process.env.RECRUITER_TOKEN) return Response.json({ error: "Set RECRUITER_TOKEN to enable share links" }, { status: 501 });
  if (!(await isRecruiter(request, jobId))) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const exp = Date.now() + SEVEN_DAYS;
  const origin = new URL(request.url).origin;
  const url = `${origin}/recruiter/jobs/${jobId}?exp=${exp}&sig=${signShare(jobId, exp)}`;
  return Response.json({ url, expiresAt: new Date(exp).toISOString() });
}
