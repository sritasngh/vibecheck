import "server-only";
import { speechToText } from "@/lib/voice/elevenlabs";
import { SessionError } from "./session";
import { toCandidateView, type ScreeningSession } from "./types";

const MAX_AUDIO_BYTES = 12 * 1024 * 1024;

export function errorResponse(err: unknown, fallback = "Request failed") {
  if (err instanceof SessionError) return Response.json({ error: err.message }, { status: err.status });
  console.error(fallback, err);
  return Response.json({ error: err instanceof Error ? err.message : fallback }, { status: 500 });
}

export function viewResponse(s: ScreeningSession | null) {
  if (!s) return Response.json({ error: "Session not found" }, { status: 404 });
  return Response.json(toCandidateView(s));
}

/**
 * Read a spoken answer (multipart field "audio") or a typed fallback ("text").
 * Audio is transcribed with ElevenLabs Scribe and never stored.
 */
export async function readAnswer(request: Request): Promise<{ text: string; inputMode: "voice" | "text"; sec: number | null }> {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new SessionError("Expected multipart form data");
  }
  const audio = form.get("audio");
  if (audio instanceof Blob && audio.size > 0) {
    if (audio.size > MAX_AUDIO_BYTES) throw new SessionError("Recording is too long", 413);
    const name = audio instanceof File && audio.name ? audio.name : "answer.webm";
    const { text, sec } = await speechToText(audio, name);
    if (!text) throw new SessionError("We couldn't hear anything in that recording. Try again, or type your answer.", 422);
    return { text, inputMode: "voice", sec };
  }
  const text = String(form.get("text") ?? "").trim();
  if (!text) throw new SessionError("Send a recording or a typed answer");
  return { text: text.slice(0, 6000), inputMode: "text", sec: null };
}
