import { evaluateSession } from "@/lib/screening/evaluate";
import { errorResponse } from "@/lib/screening/http";
import { getSessionByReviewId, updateSession } from "@/lib/screening/store";

export const maxDuration = 180;

/** POST /api/screening/review/:reviewId/evaluate → runs (or re-runs) the AI evaluation. */
export async function POST(_req: Request, ctx: RouteContext<"/api/screening/review/[reviewId]/evaluate">) {
  const { reviewId } = await ctx.params;
  const s = await getSessionByReviewId(reviewId);
  if (!s) return Response.json({ error: "Not found" }, { status: 404 });
  if (s.status !== "completed" && !s.submission && s.followup.every((t) => t.answer === null)) {
    return Response.json({ error: "Nothing to evaluate yet" }, { status: 409 });
  }
  try {
    const evaluation = await evaluateSession(s);
    const r = await updateSession(s.id, (cur) => {
      cur.evaluation = evaluation;
    });
    return Response.json(r?.session ?? { ...s, evaluation });
  } catch (err) {
    return errorResponse(err, "evaluate failed");
  }
}
