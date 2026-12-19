import { errorResponse, viewResponse } from "@/lib/screening/http";
import { ArchiveError, attachArchive } from "@/lib/screening/prototype";

export const maxDuration = 120;

/** POST /api/screening/:id/archive (multipart: file=code.zip). Accepted while the work is open. */
export async function POST(request: Request, ctx: RouteContext<"/api/screening/[id]/archive">) {
  const { id } = await ctx.params;
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "Expected multipart/form-data" }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return Response.json({ error: "Choose a .zip of your code" }, { status: 400 });
  try {
    const buf = Buffer.from(await file.arrayBuffer());
    return viewResponse(await attachArchive(id, buf));
  } catch (err) {
    if (err instanceof ArchiveError) return Response.json({ error: err.message }, { status: err.status });
    return errorResponse(err, "upload failed");
  }
}
