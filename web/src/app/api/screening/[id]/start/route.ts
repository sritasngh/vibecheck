import { errorResponse, viewResponse } from "@/lib/screening/http";
import { startSession } from "@/lib/screening/session";

/** POST /api/screening/:id/start: starts the clock (idempotent). */
export async function POST(_req: Request, ctx: RouteContext<"/api/screening/[id]/start">) {
  const { id } = await ctx.params;
  try {
    const { session } = await startSession(id);
    return viewResponse(session);
  } catch (err) {
    return errorResponse(err, "start failed");
  }
}
