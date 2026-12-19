"use client";

import { useEffect, useMemo, useRef, useState } from "react";

/** Plays a server-resolved voice cue (ElevenLabs TTS). Tries autoplay, falls back to a button. */
export function VoicePlayer({ src, caption, autoPlay = true }: { src: string; caption: string; autoPlay?: boolean }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [state, setState] = useState<"loading" | "playing" | "idle" | "error">("loading");

  useEffect(() => {
    const a = new Audio(src);
    audioRef.current = a;
    a.onplaying = () => setState("playing");
    a.onended = () => setState("idle");
    a.onpause = () => setState("idle");
    a.onerror = () => setState("error");
    a.oncanplay = () => setState((s) => (s === "loading" ? "idle" : s));
    if (autoPlay) a.play().catch(() => setState("idle"));
    return () => {
      a.pause();
      a.src = "";
    };
  }, [src, autoPlay]);

  return (
    <div className="flex items-start gap-4 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-5">
      <button
        type="button"
        onClick={() => {
          const a = audioRef.current;
          if (!a) return;
          if (state === "playing") a.pause();
          else {
            a.currentTime = 0;
            a.play().catch(() => setState("error"));
          }
        }}
        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-lg text-white shadow ${
          state === "playing" ? "animate-pulse bg-indigo-600" : "bg-indigo-500 hover:bg-indigo-600"
        }`}
        aria-label={state === "playing" ? "Pause interviewer" : "Play interviewer"}
      >
        {state === "playing" ? "❚❚" : "▶"}
      </button>
      <div className="min-w-0">
        <div className="text-xs font-medium uppercase tracking-wide text-indigo-700">
          AI interviewer {state === "loading" ? "· preparing voice…" : state === "error" ? "· voice unavailable, read below" : ""}
        </div>
        <p className="mt-1 text-[15px] leading-relaxed text-stone-800">{caption}</p>
      </div>
    </div>
  );
}

function pickMime(): { mime: string; ext: string } {
  const options = [
    { mime: "audio/webm;codecs=opus", ext: "webm" },
    { mime: "audio/webm", ext: "webm" },
    { mime: "audio/mp4", ext: "mp4" },
    { mime: "audio/ogg;codecs=opus", ext: "ogg" },
  ];
  if (typeof MediaRecorder === "undefined") return options[0];
  return options.find((o) => MediaRecorder.isTypeSupported(o.mime)) ?? { mime: "", ext: "webm" };
}

/**
 * Records one spoken answer, or takes a typed one. Calls onSubmit with a
 * FormData holding either "audio" or "text".
 */
export function AnswerRecorder({
  maxSec,
  busy,
  busyLabel = "Transcribing…",
  onSubmit,
}: {
  maxSec: number;
  busy: boolean;
  busyLabel?: string;
  onSubmit: (form: FormData) => void;
}) {
  const [mode, setMode] = useState<"voice" | "text">("voice");
  const [rec, setRec] = useState<"idle" | "recording" | "done">("idle");
  const [sec, setSec] = useState(0);
  const [blob, setBlob] = useState<{ data: Blob; ext: string } | null>(null);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearInterval(timerRef.current);
      mediaRef.current?.stream.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  async function start() {
    setErr(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const { mime, ext } = pickMime();
      const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setBlob({ data: new Blob(chunks, { type: mr.mimeType || mime }), ext });
        setRec("done");
      };
      mediaRef.current = mr;
      mr.start(1000);
      setSec(0);
      setRec("recording");
      const t0 = Date.now();
      timerRef.current = setInterval(() => {
        const s = Math.floor((Date.now() - t0) / 1000);
        setSec(s);
        if (s >= maxSec) stop();
      }, 250);
    } catch {
      setErr("Microphone blocked. Allow mic access in the browser, or type your answer instead.");
    }
  }

  function stop() {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    if (mediaRef.current?.state === "recording") mediaRef.current.stop();
  }

  function submit() {
    const form = new FormData();
    if (mode === "voice" && blob) form.append("audio", blob.data, `answer.${blob.ext}`);
    else form.append("text", text);
    onSubmit(form);
  }

  const blobUrl = useMemo(() => (blob ? URL.createObjectURL(blob.data) : null), [blob]);
  useEffect(() => () => void (blobUrl && URL.revokeObjectURL(blobUrl)), [blobUrl]);

  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

  if (busy) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-white p-5 text-stone-600">
        <span className="h-3 w-3 animate-ping rounded-full bg-indigo-500" /> {busyLabel}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-5">
      {mode === "voice" ? (
        <div className="flex flex-wrap items-center gap-3">
          {rec !== "recording" ? (
            <button
              type="button"
              onClick={start}
              className="flex items-center gap-2 rounded-full bg-rose-600 px-5 py-2.5 font-medium text-white hover:bg-rose-700"
            >
              <span className="h-2.5 w-2.5 rounded-full bg-white" /> {rec === "done" ? "Re-record" : "Start recording"}
            </button>
          ) : (
            <button
              type="button"
              onClick={stop}
              className="flex items-center gap-2 rounded-full bg-stone-900 px-5 py-2.5 font-medium text-white"
            >
              <span className="h-2.5 w-2.5 animate-pulse rounded-sm bg-rose-500" /> Stop · {mmss(sec)} / {mmss(maxSec)}
            </button>
          )}
          {rec === "done" && blobUrl && (
            <>
              <audio controls src={blobUrl} className="h-10" />
              <button
                type="button"
                onClick={submit}
                className="rounded-full bg-indigo-600 px-5 py-2.5 font-medium text-white hover:bg-indigo-700"
              >
                Send answer
              </button>
            </>
          )}
          <button type="button" onClick={() => setMode("text")} className="ml-auto text-sm text-stone-500 underline">
            Type instead
          </button>
        </div>
      ) : (
        <div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={5}
            maxLength={6000}
            placeholder="Type your answer…"
            className="w-full rounded-xl border border-stone-300 p-3 text-[15px] outline-none focus:border-indigo-500"
          />
          <div className="mt-2 flex items-center gap-3">
            <button
              type="button"
              disabled={!text.trim()}
              onClick={submit}
              className="rounded-full bg-indigo-600 px-5 py-2 font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
            >
              Send answer
            </button>
            <button type="button" onClick={() => setMode("voice")} className="text-sm text-stone-500 underline">
              Use voice instead
            </button>
            <span className="ml-auto text-xs text-stone-400">Voice answers are preferred; typed answers are marked as typed.</span>
          </div>
        </div>
      )}
      {err && <p className="mt-3 text-sm text-red-700">{err}</p>}
    </div>
  );
}
