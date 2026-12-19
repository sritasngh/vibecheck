import "server-only";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * ElevenLabs: text-to-speech for the AI interviewer, Scribe speech-to-text for
 * the candidate's answers. Creator plan ≈ 131k characters/month, so TTS audio
 * is cached on disk by (voice, model, text).
 */
const API = "https://api.elevenlabs.io/v1";
const VOICE_ID = process.env.ELEVENLABS_VOICE_ID || "EXAVITQu4vr4xnSDxMaL"; // Sarah: calm, professional
const TTS_MODEL = process.env.ELEVENLABS_TTS_MODEL || "eleven_flash_v2_5";
const STT_MODEL = process.env.ELEVENLABS_STT_MODEL || "scribe_v1";
const AUDIO_DIR =
  process.env.VERCEL ? "/tmp/vibecheck-audio" : path.join(process.cwd(), ".cache", "tts-audio");

function key(): string {
  const k = process.env.ELEVENLABS_API_KEY;
  if (!k) throw new Error("ELEVENLABS_API_KEY is not set (see web/.env.example)");
  return k;
}

export function voiceEnabled(): boolean {
  return Boolean(process.env.ELEVENLABS_API_KEY);
}

export async function textToSpeech(text: string): Promise<Buffer> {
  const clean = text.trim().slice(0, 1200);
  const hash = createHash("sha256").update(`${VOICE_ID}|${TTS_MODEL}|${clean}`).digest("hex").slice(0, 32);
  const file = path.join(AUDIO_DIR, `${hash}.mp3`);
  try {
    return await readFile(file);
  } catch {
    // not cached
  }
  const res = await fetch(`${API}/text-to-speech/${VOICE_ID}?output_format=mp3_44100_64`, {
    method: "POST",
    headers: { "xi-api-key": key(), "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({
      text: clean,
      model_id: TTS_MODEL,
      voice_settings: { stability: 0.5, similarity_boost: 0.75 },
    }),
  });
  if (!res.ok) throw new Error(`ElevenLabs TTS ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const buf = Buffer.from(await res.arrayBuffer());
  try {
    await mkdir(AUDIO_DIR, { recursive: true });
    await writeFile(file, buf);
  } catch {
    // best-effort cache
  }
  return buf;
}

export async function speechToText(audio: Blob, filename = "answer.webm"): Promise<{ text: string; sec: number | null }> {
  const form = new FormData();
  form.append("model_id", STT_MODEL);
  form.append("file", audio, filename);
  form.append("tag_audio_events", "false");
  const res = await fetch(`${API}/speech-to-text`, {
    method: "POST",
    headers: { "xi-api-key": key() },
    body: form,
  });
  if (!res.ok) throw new Error(`ElevenLabs STT ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { text?: string; words?: { end?: number }[] };
  const words = data.words ?? [];
  const sec = words.length ? Math.round(words[words.length - 1].end ?? 0) : null;
  return { text: (data.text ?? "").trim(), sec };
}
