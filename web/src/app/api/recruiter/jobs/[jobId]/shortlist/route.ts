import { isRecruiter } from "@/lib/screening/auth";
import { getShortlist, toCsv } from "@/lib/screening/shortlist";

/** GET /api/recruiter/jobs/:jobId/shortlist[?format=csv]. Signed share links get an anonymised view. */
export async function GET(request: Request, ctx: RouteContext<"/api/recruiter/jobs/[jobId]/shortlist">) {
  const jobId = Number((await ctx.params).jobId);
  if (!Number.isInteger(jobId) || jobId <= 0) return Response.json({ error: "Invalid job id" }, { status: 400 });
  if (!(await isRecruiter(request, jobId))) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const sp = new URL(request.url).searchParams;
  const data = await getShortlist(jobId, { anonymous: sp.has("sig") });
  if (sp.get("format") === "csv") {
    return new Response(toCsv(data.ranked), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="shortlist-job-${jobId}.csv"`,
      },
    });
  }
  return Response.json(data);
}
