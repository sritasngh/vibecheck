import { errorResponse, readAnswer, viewResponse } from "@/lib/screening/http";
import { answerFollowup } from "@/lib/screening/session";

export const maxDuration = 90;

/** POST /api/screening/:id/answer (multipart: audio | text) → transcribes, then asks the next question or completes. */
export async function POST(request: Request, ctx: RouteContext<"/api/screening/[id]/answer">) {
  const { id } = await ctx.params;
  try {
    const answer = await readAnswer(request);
    return viewResponse(await answerFollowup(id, answer));
  } catch (err) {
    return errorResponse(err, "answer failed");
  }
}
