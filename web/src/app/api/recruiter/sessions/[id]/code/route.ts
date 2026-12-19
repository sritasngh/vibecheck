import { readFile } from "node:fs/promises";
import { isRecruiter } from "@/lib/screening/auth";
import { getSession } from "@/lib/screening/store";

/** GET /api/recruiter/sessions/:id/code → the candidate's uploaded zip, unchanged. */
export async function GET(request: Request, ctx: RouteContext<"/api/recruiter/sessions/[id]/code">) {
  const { id } = await ctx.params;
  const s = await getSession(id);
  const a = s?.submission?.archive;
  if (!s || !a) return Response.json({ error: "Not found" }, { status: 404 });
  if (!(await isRecruiter(request, s.plan.job.id))) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const buf = await readFile(a.path);
  return new Response(new Uint8Array(buf), {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="submission-${id.slice(0, 6)}.zip"`,
      "x-content-sha256": a.sha256,
    },
  });
}
