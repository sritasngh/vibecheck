"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Hands-free voice turn: the AI speaks (ElevenLabs audio through an analyser so
 * the orb moves with the voice), then the mic opens automatically, the orb
 * follows the candidate's voice, and the turn ends on its own after a pause.
 */

// ---------------------------------------------------------------- shared audio

let ctx: AudioContext | null = null;
let micStream: MediaStream | null = null;

function audioCtx(): AudioContext {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

const audioUnlocked = () => ctx?.state === "running";

/** Call inside a click handler so later turns can play audio without another tap. */
export function unlockAudio() {
  audioCtx();
}

async function getMic(): Promise<MediaStream> {
  if (micStream && micStream.getAudioTracks().some((t) => t.readyState === "live")) return micStream;
  micStream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  return micStream;
}

export function releaseMic() {
  micStream?.getTracks().forEach((t) => t.stop());
  micStream = null;
}

function pickMime(): { mime: string; ext: string } {
  const options = [
    { mime: "audio/webm;codecs=opus", ext: "webm" },
    { mime: "audio/webm", ext: "webm" },
    { mime: "audio/mp4", ext: "mp4" },
  ];
  if (typeof MediaRecorder === "undefined") return options[0];
  return options.find((o) => MediaRecorder.isTypeSupported(o.mime)) ?? { mime: "", ext: "webm" };
}

function rms(analyser: AnalyserNode, buf: Uint8Array<ArrayBuffer>): number {
  analyser.getByteTimeDomainData(buf);
  let sum = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = (buf[i] - 128) / 128;
    sum += v * v;
  }
  return Math.sqrt(sum / buf.length);
}

// ---------------------------------------------------------------- orb

export type Phase = "ready" | "loading" | "speaking" | "listening" | "sending" | "retry" | "done";

export function Orb({
  phase,
  orbRef,
  onPlay,
}: {
  phase: Phase;
  orbRef: React.RefObject<HTMLDivElement | null>;
  onPlay?: () => void;
}) {
  return (
    <div className="orb-wrap">
      <div ref={orbRef} className="orb" data-phase={phase}>
        <div className="orb__layer orb__layer--a" />
        <div className="orb__layer orb__layer--b" />
        <div className="orb__shade" />
        <div className="orb__grain" />
        {(phase === "ready" || phase === "retry") && onPlay && (
          <button type="button" onClick={onPlay} className="orb__play" aria-label={phase === "retry" ? "Try again" : "Start"}>
            {phase === "retry" ? (
              <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="ml-1 h-9 w-9" fill="currentColor">
                <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z" />
              </svg>
            )}
          </button>
        )}
        {phase === "sending" && <div className="orb__ring" />}
      </div>
    </div>
  );
}

const PHASE_LABEL: Record<Phase, string> = {
  ready: "Tap to start",
  loading: "Connecting…",
  speaking: "Speaking",
  listening: "Listening… just talk, I'll know when you're done",
  sending: "Thinking…",
  retry: "Tap to try again",
  done: "",
};

// ---------------------------------------------------------------- one turn

export function VoiceTurn({
  src,
  caption,
  listen = true,
  autoStart = false,
  maxSec = 150,
  silenceMs = 2200,
  thinkingLabel,
  onAnswer,
  onSpoken,
}: {
  src: string;
  caption: string;
  listen?: boolean;
  autoStart?: boolean;
  maxSec?: number;
  silenceMs?: number;
  thinkingLabel?: string;
  /** Receives FormData with "audio" or "text". Throw to let the candidate retry. */
  onAnswer?: (form: FormData) => Promise<void>;
  /** Called when the AI finishes speaking and listen=false. */
  onSpoken?: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("ready");
  const [error, setError] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [heard, setHeard] = useState(false);

  const orbRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const finishRef = useRef<() => void>(() => {});
  const alive = useRef(true);

  const setLevel = (v: number) => orbRef.current?.style.setProperty("--level", v.toFixed(3));

  const stopLoop = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    orbRef.current?.style.setProperty("--level", "0");
  }, []);

  const send = useCallback(
    async (form: FormData) => {
      if (!onAnswer) return;
      setPhase("sending");
      setError(null);
      try {
        await onAnswer(form);
        if (alive.current) setPhase("done");
      } catch (e) {
        if (!alive.current) return;
        setError(e instanceof Error ? e.message : "Something went wrong");
        setPhase("retry");
      }
    },
    [onAnswer],
  );

  const startListening = useCallback(async () => {
    setError(null);
    setHeard(false);
    setElapsed(0);
    let stream: MediaStream;
    try {
      stream = await getMic();
    } catch {
      setError("Microphone blocked. Allow mic access in your browser, or type your answer below.");
      setTyping(true);
      setPhase("retry");
      return;
    }
    const ac = audioCtx();
    const src = ac.createMediaStreamSource(stream);
    const analyser = ac.createAnalyser();
    analyser.fftSize = 1024;
    src.connect(analyser);
    const buf = new Uint8Array(analyser.fftSize);

    const { mime, ext } = pickMime();
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    let cancelled = false;
    rec.onstop = () => {
      src.disconnect();
      stopLoop();
      if (cancelled || !alive.current) return;
      const form = new FormData();
      form.append("audio", new Blob(chunks, { type: rec.mimeType || mime }), `answer.${ext}`);
      void send(form);
    };
    recRef.current = rec;
    rec.start(500);
    setPhase("listening");

    // Voice-activity detection: calibrate the room for 400ms, then end the turn
    // after `silenceMs` of quiet once the candidate has spoken for a bit.
    const t0 = performance.now();
    let floor = 0;
    let floorN = 0;
    let speechMs = 0;
    let lastVoice = 0;
    let last = t0;
    let smooth = 0;
    let shownSec = -1;

    const finish = (opts: { cancel?: boolean } = {}) => {
      cancelled = Boolean(opts.cancel);
      if (rec.state === "recording") rec.stop();
    };
    finishRef.current = () => finish();

    const loop = (now: number) => {
      const dt = now - last;
      last = now;
      const level = rms(analyser, buf);
      smooth = smooth * 0.7 + level * 0.3;
      setLevel(Math.min(1, smooth * 7));
      const since = now - t0;
      if (since < 400) {
        floor += level;
        floorN++;
      } else {
        const threshold = Math.max(0.018, (floor / Math.max(1, floorN)) * 2.2);
        if (level > threshold) {
          speechMs += dt;
          lastVoice = now;
          if (speechMs > 300) setHeard(true);
        }
        if (speechMs > 1200 && now - lastVoice > silenceMs) return finish();
      }
      const sec = Math.floor(since / 1000);
      if (sec !== shownSec) {
        shownSec = sec;
        setElapsed(sec);
      }
      if (since > maxSec * 1000) return finish();
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);

    // Expose cancel for "type instead".
    recRef.current.addEventListener("cancel-turn", () => finish({ cancel: true }));
  }, [maxSec, silenceMs, send, stopLoop]);

  const speak = useCallback(async () => {
    setError(null);
    setPhase("loading");
    const ac = audioCtx();
    try {
      const res = await fetch(src);
      if (!res.ok) throw new Error("voice unavailable");
      const audio = await ac.decodeAudioData(await res.arrayBuffer());
      if (!alive.current) return;
      const node = ac.createBufferSource();
      node.buffer = audio;
      const analyser = ac.createAnalyser();
      analyser.fftSize = 1024;
      node.connect(analyser);
      analyser.connect(ac.destination);
      const buf = new Uint8Array(analyser.fftSize);
      let smooth = 0;
      const loop = () => {
        smooth = smooth * 0.6 + rms(analyser, buf) * 0.4;
        setLevel(Math.min(1, smooth * 5));
        rafRef.current = requestAnimationFrame(loop);
      };
      await new Promise<void>((resolve) => {
        node.onended = () => resolve();
        sourceRef.current = node;
        node.start();
        setPhase("speaking");
        rafRef.current = requestAnimationFrame(loop);
      });
      stopLoop();
    } catch {
      // No voice: the caption is on screen, carry on.
      stopLoop();
      await new Promise((r) => setTimeout(r, 600));
    }
    if (!alive.current) return;
    if (listen) void startListening();
    else {
      setPhase("done");
      onSpoken?.();
    }
  }, [src, listen, startListening, onSpoken, stopLoop]);

  useEffect(() => {
    alive.current = true;
    // Deferred so React StrictMode's mount→unmount→mount in dev doesn't speak twice.
    const timer = autoStart && audioUnlocked() ? setTimeout(() => void speak(), 0) : null;
    return () => {
      if (timer) clearTimeout(timer);
      alive.current = false;
      stopLoop();
      try {
        sourceRef.current?.stop();
      } catch {
        // already stopped
      }
      if (recRef.current?.state === "recording") {
        recRef.current.dispatchEvent(new Event("cancel-turn"));
      }
    };
    // Run once per turn (parent keys this component by turn).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onPlay = () => {
    audioCtx(); // unlock audio inside the click
    if (phase === "retry") void startListening();
    else void speak();
  };

  const sendTyped = () => {
    if (!text.trim()) return;
    if (recRef.current?.state === "recording") recRef.current.dispatchEvent(new Event("cancel-turn"));
    const form = new FormData();
    form.append("text", text.trim());
    void send(form);
  };

  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const label = phase === "sending" && thinkingLabel ? thinkingLabel : PHASE_LABEL[phase];

  return (
    <div className="flex flex-col items-center">
      <Orb phase={phase} orbRef={orbRef} onPlay={onPlay} />

      <div className="mt-6 h-6 text-sm font-medium tracking-wide text-stone-500" aria-live="polite">
        {phase === "listening" ? (
          <span className="inline-flex items-center gap-2">
            <span className={`h-2 w-2 rounded-full ${heard ? "animate-pulse bg-rose-500" : "bg-stone-400"}`} />
            {heard ? `Listening · ${mmss(elapsed)}` : label}
          </span>
        ) : (
          label
        )}
      </div>

      <p className="mt-3 max-w-2xl text-center text-xl leading-relaxed text-stone-800 sm:text-2xl">{caption}</p>

      {error && <p className="mt-4 max-w-xl text-center text-sm text-red-700">{error}</p>}

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3 text-sm">
        {phase === "listening" && (
          <button
            type="button"
            onClick={() => finishRef.current()}
            className="rounded-full bg-stone-900 px-5 py-2 font-medium text-white hover:bg-stone-700"
          >
            I&apos;m done
          </button>
        )}
        {listen && onAnswer && (phase === "listening" || phase === "retry" || phase === "ready") && !typing && (
          <button type="button" onClick={() => setTyping(true)} className="text-stone-500 underline">
            Type instead
          </button>
        )}
      </div>

      {typing && listen && onAnswer && phase !== "sending" && phase !== "done" && (
        <div className="mt-4 w-full max-w-xl">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            maxLength={6000}
            placeholder="Type your answer…"
            className="w-full rounded-2xl border border-stone-300 bg-white p-4 text-[15px] outline-none focus:border-stone-500"
          />
          <div className="mt-2 flex justify-end">
            <button
              type="button"
              disabled={!text.trim()}
              onClick={sendTyped}
              className="rounded-full bg-stone-900 px-5 py-2 text-sm font-medium text-white disabled:opacity-40"
            >
              Send
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
