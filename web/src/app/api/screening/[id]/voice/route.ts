import { spokenText } from "@/lib/screening/session";
import { getSession } from "@/lib/screening/store";
import { textToSpeech } from "@/lib/voice/elevenlabs";

/**
 * GET /api/screening/:id/voice?cue=intro|q0..qN|closing → audio/mpeg.
 * The text is looked up server-side, so this can't be used as an open TTS proxy.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/screening/[id]/voice">) {
  const { id } = await ctx.params;
  const cue = new URL(request.url).searchParams.get("cue") ?? "";
  const s = await getSession(id);
  if (!s) return Response.json({ error: "Session not found" }, { status: 404 });
  const text = spokenText(s, cue);
  if (!text) return Response.json({ error: "Unknown cue" }, { status: 400 });
  try {
    const audio = await textToSpeech(text);
    return new Response(new Uint8Array(audio), {
      headers: { "content-type": "audio/mpeg", "cache-control": "private, max-age=3600" },
    });
  } catch (err) {
    console.error("tts failed:", err);
    return Response.json({ error: "Voice unavailable" }, { status: 502 });
  }
}
