import { errorResponse, readAnswer, viewResponse } from "@/lib/screening/http";
import { recordIntro } from "@/lib/screening/session";

export const maxDuration = 60;

/** POST /api/screening/:id/intro (multipart: audio | text) → transcribes and opens the work stage. */
export async function POST(request: Request, ctx: RouteContext<"/api/screening/[id]/intro">) {
  const { id } = await ctx.params;
  try {
    const answer = await readAnswer(request);
    const { session } = await recordIntro(id, { transcript: answer.text, inputMode: answer.inputMode, sec: answer.sec });
    return viewResponse(session);
  } catch (err) {
    return errorResponse(err, "intro failed");
  }
}
