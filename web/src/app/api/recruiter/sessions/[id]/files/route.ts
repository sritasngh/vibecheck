import { isRecruiter } from "@/lib/screening/auth";
import { readSafe } from "@/lib/screening/select-files";
import { getSession } from "@/lib/screening/store";

/**
 * GET /api/recruiter/sessions/:id/files            → file tree + hotspots
 * GET /api/recruiter/sessions/:id/files?path=a/b   → file content (text/plain, never rendered as HTML)
 */
export async function GET(request: Request, ctx: RouteContext<"/api/recruiter/sessions/[id]/files">) {
  const { id } = await ctx.params;
  const s = await getSession(id);
  const a = s?.submission?.archive;
  if (!s || !a?.extractedDir || !a.files) return Response.json({ error: "Not found" }, { status: 404 });
  if (!(await isRecruiter(request, s.plan.job.id))) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const p = new URL(request.url).searchParams.get("path");
  if (!p) {
    return Response.json({ files: a.files, skipped: a.skipped ?? [], hotspots: s.digest?.hotspots ?? [] });
  }
  if (!a.files.some((f) => f.path === p)) return Response.json({ error: "Not found" }, { status: 404 });
  const text = await readSafe(a.extractedDir, p);
  if (text == null) return Response.json({ error: "Not found" }, { status: 404 });
  return new Response(text, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'",
    },
  });
}
