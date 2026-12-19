import { viewResponse } from "@/lib/screening/http";
import { getSession } from "@/lib/screening/store";

/** GET /api/screening/:id → candidate-safe view (no rubric, no evaluation). */
export async function GET(_req: Request, ctx: RouteContext<"/api/screening/[id]">) {
  const { id } = await ctx.params;
  return viewResponse(await getSession(id));
}
