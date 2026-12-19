import { z } from "zod";
import { errorResponse, viewResponse } from "@/lib/screening/http";
import { saveWork } from "@/lib/screening/session";

export const maxDuration = 90;

const Body = z.object({
  fields: z.record(z.string(), z.string().max(20_000)),
  final: z.boolean().default(false),
  auto: z.boolean().optional(),
});

/** POST /api/screening/:id/work { fields, final, auto? }: draft save, or final submit → first follow-up question. */
export async function POST(request: Request, ctx: RouteContext<"/api/screening/[id]/work">) {
  const { id } = await ctx.params;
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = Body.safeParse(json);
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });
  try {
    return viewResponse(await saveWork(id, parsed.data.fields, { final: parsed.data.final, auto: parsed.data.auto }));
  } catch (err) {
    return errorResponse(err, "save work failed");
  }
}
