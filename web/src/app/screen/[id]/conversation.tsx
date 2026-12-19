"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { NO_START_SEC } from "@/lib/screening/types";
import { createOrbGL } from "./orb-shader";

/**
 * Hands-free voice turn around a realistic orb (WebGL).
 * The AI speaks (ElevenLabs audio through an analyser), the caption reveals in
 * time with the voice, then the mic opens by itself and the turn ends after a
 * pause (voice-activity detection). Nothing to click on the orb.
 * Hold-to-talk mode (noisy rooms, the stage demo): nothing is recorded until the
 * candidate holds the button or the Space bar, and releasing it sends the answer.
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

/** Call inside any click handler so later turns can play audio without another tap. */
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

/** Ask for the mic up front (on the Start screen) so the permission prompt never interrupts a turn. */
export async function prepareMic(): Promise<boolean> {
  try {
    await getMic();
    return true;
  } catch {
    return false;
  }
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

export type Phase = "waiting" | "loading" | "speaking" | "listening" | "sending" | "retry" | "done";

export function Orb({
  phase,
  levelRef,
  cssTarget,
}: {
  phase: Phase;
  levelRef: React.RefObject<number>;
  /** Element that receives the smoothed --level CSS variable (glow, meter). */
  cssTarget: React.RefObject<HTMLElement | null>;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef(phase);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const orb = createOrbGL(canvas);
    if (!orb) {
      const t = setTimeout(() => setFallback(true), 0);
      return () => clearTimeout(t);
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ro = new ResizeObserver(() => orb.resize());
    ro.observe(canvas);

    let t = 0;
    let last = performance.now();
    let speed = 0.6;
    let mix = 0;
    let lvl = 0;
    let raf = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const ph = phaseRef.current;
      // Slow attack / slower release so syllables don't make the orb twitch.
      const want = levelRef.current ?? 0;
      lvl += (want - lvl) * (want > lvl ? 0.07 : 0.03);
      const target =
        ph === "speaking" ? 1.0 + lvl * 0.9 : ph === "listening" ? 0.8 + lvl * 1.0 : ph === "sending" || ph === "loading" ? 1.8 : 0.6;
      speed += (target - speed) * 0.02;
      t += dt * speed * (reduced ? 0.3 : 1);
      mix += ((ph === "listening" ? 1 : ph === "sending" ? 0.45 : 0) - mix) * 0.03;
      orb.draw(t, lvl, mix);
      cssTarget.current?.style.setProperty("--level", lvl.toFixed(3));
      cssTarget.current?.style.setProperty("--mix", mix.toFixed(3));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      orb.dispose();
    };
  }, [levelRef, cssTarget]);

  return (
    <div className="orb-stage" data-phase={phase}>
      <div className="orb-glow" />
      <div className="orb-floor" />
      {fallback ? <div className="orb-fallback" /> : <canvas ref={canvasRef} className="orb-canvas" />}
    </div>
  );
}

// ---------------------------------------------------------------- caption

function Caption({
  text,
  revealMs,
  startedAt,
  dim,
}: {
  text: string;
  revealMs: number | null;
  startedAt: number | null;
  /** Before the voice starts: all words faint, then they light up with it. */
  dim: boolean;
}) {
  const words = text.split(/\s+/).filter(Boolean);
  const [shown, setShown] = useState(dim ? 0 : words.length);

  useEffect(() => {
    if (!revealMs || !startedAt) {
      const t = setTimeout(() => setShown(dim ? 0 : words.length), 0);
      return () => clearTimeout(t);
    }
    const iv = setInterval(() => {
      const k = Math.min(1, (performance.now() - startedAt) / revealMs);
      setShown(Math.ceil(words.length * k));
      if (k >= 1) clearInterval(iv);
    }, 50);
    return () => clearInterval(iv);
  }, [revealMs, startedAt, words.length, dim]);

  return (
    <p className="mx-auto max-w-3xl text-center text-[22px] font-medium leading-snug tracking-tight text-stone-900 sm:text-[27px]">
      {words.map((w, i) => (
        <span key={i} className={i < shown ? "caption-word is-on" : "caption-word"}>
          {w}{" "}
        </span>
      ))}
    </p>
  );
}

// ---------------------------------------------------------------- one turn

export function VoiceTurn({
  src,
  caption,
  listen = true,
  autoStart = true,
  maxSec = 150,
  silenceMs = 2200,
  thinkingLabel = "Thinking",
  noStartSec = NO_START_SEC,
  pushToTalk = false,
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
  /** No speech this long after the question → recorded as no answer, and we move on. */
  noStartSec?: number;
  /** Record only while the button / Space is held (no auto turn-ending, no silence rule). */
  pushToTalk?: boolean;
  /** Receives FormData with "audio" or "text". Throw to let the candidate retry. */
  onAnswer?: (form: FormData) => Promise<void>;
  /** Called when the AI finishes speaking and listen=false. */
  onSpoken?: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("waiting");
  const [error, setError] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [heard, setHeard] = useState(false);
  const [reveal, setReveal] = useState<{ ms: number; at: number } | null>(null);
  const [waitLeft, setWaitLeft] = useState<number | null>(null);
  const [holding, setHolding] = useState(false);
  const pttRef = useRef<{ down: () => void; up: () => void } | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const levelRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const finishRef = useRef<(cancel?: boolean) => void>(() => {});
  const alive = useRef(true);
  const started = useRef(false);

  const stopLoop = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    levelRef.current = 0;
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
      setError("Microphone is blocked. Allow mic access in your browser, or type your answer.");
      setTyping(true);
      setPhase("retry");
      return;
    }
    if (!alive.current) return;
    const ac = audioCtx();
    const node = ac.createMediaStreamSource(stream);
    const analyser = ac.createAnalyser();
    analyser.fftSize = 1024;
    node.connect(analyser);
    const buf = new Uint8Array(analyser.fftSize);

    const { mime, ext } = pickMime();
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    let cancelled = false;
    let tooShort = false;
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    let firstVoiceMs: number | null = null;
    const release = () => {
      node.disconnect();
      stopLoop();
      setWaitLeft(null);
      setHolding(false);
      pttRef.current = null;
    };
    rec.onstop = () => {
      // Hold-to-talk tap that was too short: discard it and keep the turn open.
      if (tooShort) {
        tooShort = false;
        return;
      }
      release();
      if (cancelled || !alive.current) return;
      const form = new FormData();
      form.append("audio", new Blob(chunks, { type: rec.mimeType || mime }), `answer.${ext}`);
      if (firstVoiceMs !== null) form.append("latencyMs", String(Math.round(firstVoiceMs)));
      void send(form);
    };
    finishRef.current = (cancel = false) => {
      cancelled = cancel;
      if (rec.state === "recording") rec.stop();
      else if (cancel) release();
    };

    const t0 = performance.now();
    let holdAt = 0;
    if (pushToTalk) {
      pttRef.current = {
        down: () => {
          if (rec.state !== "inactive") return;
          chunks.length = 0;
          holdAt = performance.now();
          if (firstVoiceMs === null) firstVoiceMs = holdAt - t0;
          rec.start(250);
          setHolding(true);
          setHeard(true);
        },
        up: () => {
          if (rec.state !== "recording") return;
          setHolding(false);
          const held = performance.now() - holdAt;
          holdAt = 0;
          if (held < 600) {
            tooShort = true;
            firstVoiceMs = null;
            setHeard(false);
          }
          rec.stop();
        },
      };
    } else {
      rec.start(500);
    }
    setPhase("listening");

    // Calibrate to the room for 400ms, then end after `silenceMs` of quiet once they've spoken.
    let floor = 0;
    let floorN = 0;
    let speechMs = 0;
    let lastVoice = 0;
    let last = t0;
    let shownSec = -1;
    const loop = (now: number) => {
      const dt = now - last;
      last = now;
      const level = rms(analyser, buf);
      levelRef.current = Math.min(1, level * 6);
      const since = now - t0;
      if (pushToTalk) {
        // The candidate decides when the turn starts and ends; only drive the orb and the clock.
        const sec = holdAt ? Math.floor((now - holdAt) / 1000) : 0;
        if (sec !== shownSec) {
          shownSec = sec;
          setElapsed(sec);
        }
        rafRef.current = requestAnimationFrame(loop);
        return;
      }
      if (since < 400) {
        floor += level;
        floorN++;
      } else {
        const threshold = Math.max(0.018, (floor / Math.max(1, floorN)) * 2.2);
        if (level > threshold) {
          if (speechMs === 0) firstVoiceMs = since;
          speechMs += dt;
          lastVoice = now;
          if (speechMs > 300) {
            setHeard(true);
            setWaitLeft(null);
          }
        } else if (speechMs > 0 && speechMs < 300 && now - lastVoice > 1500) {
          speechMs = 0; // a cough or a click, not an answer
          firstVoiceMs = null;
        }
        if (speechMs > 1200 && now - lastVoice > silenceMs) return finishRef.current();
        // Never started talking: assume they're stuck (or looking it up) and move on.
        if (speechMs < 300) {
          const left = Math.ceil((noStartSec * 1000 - since) / 1000);
          if (left <= 5) setWaitLeft(Math.max(0, left));
          if (since >= noStartSec * 1000) {
            finishRef.current(true);
            setWaitLeft(null);
            const form = new FormData();
            form.append("noAnswer", "1");
            form.append("latencyMs", String(Math.round(since)));
            void send(form);
            return;
          }
        }
      }
      const sec = Math.floor(since / 1000);
      if (sec !== shownSec) {
        shownSec = sec;
        setElapsed(sec);
      }
      if (since > maxSec * 1000) return finishRef.current();
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  }, [maxSec, silenceMs, noStartSec, pushToTalk, send, stopLoop]);

  const speak = useCallback(async () => {
    if (started.current) return;
    started.current = true;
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
      const loop = () => {
        levelRef.current = Math.min(1, rms(analyser, buf) * 3);
        rafRef.current = requestAnimationFrame(loop);
      };
      await new Promise<void>((resolve) => {
        node.onended = () => resolve();
        sourceRef.current = node;
        node.start();
        setReveal({ ms: audio.duration * 1000 * 0.92, at: performance.now() });
        setPhase("speaking");
        rafRef.current = requestAnimationFrame(loop);
      });
      stopLoop();
    } catch {
      // No voice: the caption is on screen, carry on.
      stopLoop();
      setReveal(null);
      await new Promise((r) => setTimeout(r, 800));
    }
    if (!alive.current) return;
    if (listen) void startListening();
    else {
      setPhase("done");
      onSpoken?.();
    }
  }, [src, listen, startListening, onSpoken, stopLoop]);

  // Auto start. Browsers only allow audio after a user gesture, so if audio is
  // still locked (e.g. after a refresh) the first tap or key anywhere starts it.
  useEffect(() => {
    alive.current = true;
    started.current = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const kick = () => {
      audioCtx();
      void speak();
    };
    if (autoStart) {
      if (audioUnlocked()) timer = setTimeout(kick, 0);
      else {
        window.addEventListener("pointerdown", kick, { once: true });
        window.addEventListener("keydown", kick, { once: true });
      }
    }
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("pointerdown", kick);
      window.removeEventListener("keydown", kick);
      alive.current = false;
      stopLoop();
      try {
        sourceRef.current?.stop();
      } catch {
        // already stopped
      }
      finishRef.current(true);
    };
    // One run per turn: the parent keys this component by turn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Hold-to-talk with the Space bar too (ignored while typing in a field).
  useEffect(() => {
    if (!pushToTalk || phase !== "listening") return;
    const typingIn = (e: KeyboardEvent) => e.target instanceof HTMLElement && /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || typingIn(e)) return;
      e.preventDefault();
      pttRef.current?.down();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space" || typingIn(e)) return;
      e.preventDefault();
      pttRef.current?.up();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [pushToTalk, phase]);

  const sendTyped = () => {
    if (!text.trim()) return;
    finishRef.current(true);
    stopLoop();
    const form = new FormData();
    form.append("text", text.trim());
    void send(form);
  };

  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const status =
    phase === "waiting"
      ? "Tap anywhere to begin"
      : phase === "loading"
        ? "Connecting"
        : phase === "speaking"
          ? "Interviewer"
          : phase === "listening"
            ? pushToTalk
              ? holding
                ? `Recording · ${mmss(elapsed)} · release to send`
                : "Your turn · hold to talk"
              : heard
              ? `Listening · ${mmss(elapsed)}`
              : waitLeft !== null
                ? `Moving on in ${waitLeft}…`
                : "Your turn · just talk"
            : phase === "sending"
              ? thinkingLabel
              : phase === "retry"
                ? "Let's try that again"
                : "";

  return (
    <div ref={rootRef} className="voice-turn flex flex-col items-center" data-phase={phase}>
      <Orb phase={phase} levelRef={levelRef} cssTarget={rootRef} />

      <div className="mt-2 flex h-7 items-center gap-2.5 text-[12px] font-semibold uppercase tracking-[0.22em] text-stone-500" aria-live="polite">
        {phase === "listening" && (
          <span className="voice-meter" aria-hidden>
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
        )}
        {(phase === "sending" || phase === "loading") && (
          <span className="thinking-dots" aria-hidden>
            <i />
            <i />
            <i />
          </span>
        )}
        {phase === "speaking" && <span className="speaking-dot" aria-hidden />}
        <span>{status}</span>
      </div>

      <div className="mt-5 min-h-[6rem] px-4">
        <Caption
          text={caption}
          revealMs={phase === "speaking" ? (reveal?.ms ?? null) : null}
          startedAt={phase === "speaking" ? (reveal?.at ?? null) : null}
          dim={phase === "waiting" || phase === "loading"}
        />
      </div>

      {error && <p className="mt-3 max-w-xl text-center text-sm text-red-700">{error}</p>}

      <div className="mt-4 flex min-h-9 flex-wrap items-center justify-center gap-4 text-sm">
        {phase === "listening" && pushToTalk && !typing && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              pttRef.current?.down();
            }}
            onPointerUp={() => pttRef.current?.up()}
            onPointerCancel={() => pttRef.current?.up()}
            onContextMenu={(e) => e.preventDefault()}
            className={`select-none rounded-full px-7 py-2.5 font-semibold shadow transition ${
              holding ? "scale-105 bg-rose-600 text-white" : "bg-stone-900 text-white hover:bg-stone-800"
            }`}
          >
            {holding ? "● Recording… release to send" : "Hold to talk (or Space)"}
          </button>
        )}
        {phase === "listening" && heard && !pushToTalk && (
          <button
            type="button"
            onClick={() => finishRef.current()}
            className="rounded-full border border-stone-300 bg-white/60 px-4 py-1.5 font-medium text-stone-700 backdrop-blur hover:border-stone-500"
          >
            I&apos;m done
          </button>
        )}
        {phase === "retry" && !typing && (
          <button
            type="button"
            onClick={() => {
              audioCtx();
              void startListening();
            }}
            className="rounded-full border border-stone-300 bg-white/60 px-4 py-1.5 font-medium text-stone-700 hover:border-stone-500"
          >
            Try again
          </button>
        )}
        {listen && onAnswer && (phase === "listening" || phase === "retry") && !typing && (
          <button type="button" onClick={() => setTyping(true)} className="text-stone-400 underline-offset-4 hover:text-stone-600 hover:underline">
            Type instead
          </button>
        )}
      </div>

      {typing && listen && onAnswer && phase !== "sending" && phase !== "done" && (
        <div className="mt-2 w-full max-w-xl">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            maxLength={6000}
            placeholder="Type your answer…"
            className="w-full rounded-2xl border border-stone-300 bg-white/80 p-4 text-[15px] outline-none backdrop-blur focus:border-stone-500"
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
