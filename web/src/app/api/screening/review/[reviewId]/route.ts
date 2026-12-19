import { getSessionByReviewId } from "@/lib/screening/store";

/** GET /api/screening/review/:reviewId → full session incl. rubric + evaluation (recruiter). */
export async function GET(_req: Request, ctx: RouteContext<"/api/screening/review/[reviewId]">) {
  const { reviewId } = await ctx.params;
  const s = await getSessionByReviewId(reviewId);
  if (!s) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(s);
}
