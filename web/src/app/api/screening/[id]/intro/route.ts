import { errorResponse, readAnswer, viewResponse } from "@/lib/screening/http";
import { acknowledgeIntro, recordIntro } from "@/lib/screening/session";

export const maxDuration = 60;

/** POST /api/screening/:id/intro (multipart: audio | text) → transcribes and opens the work stage. */
export async function POST(request: Request, ctx: RouteContext<"/api/screening/[id]/intro">) {
  const { id } = await ctx.params;
  try {
    const answer = await readAnswer(request);
    await recordIntro(id, { transcript: answer.text, inputMode: answer.inputMode, sec: answer.sec });
    return viewResponse(await acknowledgeIntro(id));
  } catch (err) {
    return errorResponse(err, "intro failed");
  }
}
