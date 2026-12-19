"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CandidateView, Deliverable, HelpEntry } from "@/lib/screening/types";
import { MODE_LABEL, NO_START_SEC } from "@/lib/screening/types";
import { ThemeToggle } from "../../theme-toggle";
import { prepareMic, releaseMic, unlockAudio, VoiceTurn } from "./conversation";

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data as T;
}

function useCountdown(deadline: string | null, skewMs: number) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!deadline) return;
    const end = Date.parse(deadline);
    const tick = () => setLeft(Math.max(0, end - (Date.now() + skewMs)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [deadline, skewMs]);
  return left;
}

/** Hold-to-talk preference: on by default in a live demo round (noisy hall), remembered per browser. */
function usePushToTalk(view: CandidateView | null) {
  const [ptt, setPtt] = useState<boolean | null>(null);
  let value = ptt;
  if (value === null) {
    const saved = typeof window !== "undefined" ? localStorage.getItem("vibecheck:ptt") : null;
    value = saved !== null ? saved === "1" : view?.demo?.kind === "live";
  }
  const set = (on: boolean) => {
    localStorage.setItem("vibecheck:ptt", on ? "1" : "0");
    setPtt(on);
  };
  return [value, set] as const;
}

const fmt = (ms: number) => {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(s % 60).padStart(2, "0")}`;
};

export function ScreenApp({ id }: { id: string }) {
  const [view, setView] = useState<CandidateView | null>(null);
  const [skew, setSkew] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const accept = useCallback((v: CandidateView) => {
    setView(v);
    setSkew(Date.parse(v.now) - Date.now());
    setError(null);
  }, []);

  useEffect(() => {
    api<CandidateView>(`/api/screening/${id}`).then(accept, (e) => setError(e.message));
  }, [id, accept]);

  const run = useCallback(
    async (fn: () => Promise<CandidateView>) => {
      setBusy(true);
      setError(null);
      try {
        accept(await fn());
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong");
      } finally {
        setBusy(false);
      }
    },
    [accept],
  );

  const left = useCountdown(view?.deadline ?? null, skew);
  const [ptt, setPtt] = usePushToTalk(view);

  if (!view) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-24 text-center text-stone-500">
        {error ?? "Loading your screening round…"}
      </main>
    );
  }

  const { plan } = view;
  const showTimer = view.status !== "invited" && view.status !== "completed" && left !== null;

  return (
    <div className="screen-app min-h-screen bg-stone-50">
      <header className="sticky top-0 z-10 border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-6 py-3">
          <span className="font-semibold tracking-tight">vibecheck</span>
          <span className="hidden text-sm text-stone-500 sm:inline">
            {plan.job.title} · {plan.job.company ?? "Hirist"} · {MODE_LABEL[plan.mode]}
          </span>
          <Stepper status={view.status} mode={plan.mode} />
          {view.demo?.kind === "live" && (
            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700">Live demo</span>
          )}
          <label
            className="ml-auto flex cursor-pointer select-none items-center gap-2 text-xs text-stone-500"
            title="Noisy room? Record only while you hold the button or the Space bar."
          >
            <input type="checkbox" checked={ptt} onChange={(e) => setPtt(e.target.checked)} className="accent-indigo-600" />
            Hold to talk
          </label>
          <ThemeToggle />
          {showTimer && (
            <span
              className={`rounded-full px-3 py-1 font-mono text-sm font-semibold ${
                left! < 5 * 60_000 ? "bg-red-100 text-red-700" : left! < 15 * 60_000 ? "bg-amber-100 text-amber-800" : "bg-stone-100 text-stone-800"
              }`}
              title="Time left in this round"
            >
              ⏱ {fmt(left!)}
            </span>
          )}
        </div>
      </header>

      {error && (
        <div className="mx-auto mt-4 max-w-3xl rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {view.status === "invited" && (
        <Welcome
          view={view}
          busy={busy}
          ptt={ptt}
          onStart={() => void run(() => api(`/api/screening/${id}/start`, { method: "POST" }))}
        />
      )}

      {view.status === "intro" && <IntroStage id={id} view={view} accept={accept} ptt={ptt} />}

      {view.status === "work" && plan.challenge && (
        <Workspace id={id} view={view} left={left} onSubmitted={accept} />
      )}

      {view.status === "followup" && <FollowUp id={id} view={view} accept={accept} ptt={ptt} />}

      {view.status === "completed" && (
        <VoiceStage step="Done" title="That's a wrap. Thank you!">
          <VoiceTurn
            src={`/api/screening/${id}/voice?cue=closing`}
            caption="Your work and answers are with the hiring team. You'll hear back soon. You can close this tab."
            listen={false}
            autoStart
            onSpoken={releaseMic}
          />
        </VoiceStage>
      )}
    </div>
  );
}

function Stepper({ status, mode }: { status: CandidateView["status"]; mode: CandidateView["plan"]["mode"] }) {
  const steps =
    mode === "interview"
      ? [
          { key: "intro", label: "Intro" },
          { key: "followup", label: "Interview" },
        ]
      : [
          { key: "intro", label: "Intro" },
          { key: "work", label: mode === "design" ? "Design" : mode === "case" ? "Case" : "Build" },
          { key: "followup", label: "Follow-up" },
        ];
  const order = ["invited", "intro", "work", "followup", "completed"];
  const cur = order.indexOf(status);
  return (
    <ol className="hidden items-center gap-1 text-xs md:flex">
      {steps.map((s, i) => {
        const idx = order.indexOf(s.key);
        const state = cur > idx ? "done" : cur === idx ? "now" : "next";
        return (
          <li key={s.key} className="flex items-center gap-1">
            {i > 0 && <span className="text-stone-300">→</span>}
            <span
              className={`rounded-full px-2 py-0.5 ${
                state === "now" ? "bg-ink text-white" : state === "done" ? "bg-emerald-100 text-emerald-800" : "bg-stone-100 text-stone-500"
              }`}
            >
              {state === "done" ? "✓ " : ""}
              {s.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Welcome({ view, busy, ptt, onStart }: { view: CandidateView; busy: boolean; ptt: boolean; onStart: () => void }) {
  const { plan } = view;
  const [mic, setMic] = useState<"unknown" | "blocked">("unknown");
  const [asking, setAsking] = useState(false);
  const steps =
    plan.mode === "interview"
      ? ["A short spoken introduction", `A voice interview of about ${plan.followupTurns} questions`]
      : [
          "A short spoken introduction",
          `${MODE_LABEL[plan.mode]}: a realistic problem from this job. Use any AI tools you like (Claude Code, Codex, Cursor, ChatGPT, Figma AI…)`,
          "A help assistant if you're stuck (it clarifies, it won't solve it for you; every request is logged)",
          `A ${plan.followupTurns}-question voice follow-up about your choices`,
        ];
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <div className="text-sm font-medium text-indigo-700">Screening round · {plan.job.company ?? "Hirist"}</div>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight">
        Hi {view.candidate.name.split(" ")[0] || "there"}, welcome to your {MODE_LABEL[plan.mode].toLowerCase()}
      </h1>
      <p className="mt-2 text-lg text-stone-600">
        {plan.job.title}. {plan.role_summary}
      </p>

      <div className="mt-8 rounded-2xl border border-stone-200 bg-white p-6">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">How it works</h2>
          <span className="rounded-full bg-stone-100 px-3 py-1 text-sm font-medium">⏱ {plan.durationMin} minutes</span>
        </div>
        <ol className="mt-4 space-y-3">
          {steps.map((s, i) => (
            <li key={i} className="flex gap-3 text-stone-700">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">
                {i + 1}
              </span>
              {s}
            </li>
          ))}
        </ol>
        <p className="mt-5 text-sm text-stone-500">
          The timer starts when you press Start and keeps running if you close the tab. Your audio is transcribed and not stored.
        </p>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-4">
        <button
          type="button"
          disabled={busy || asking}
          onClick={async () => {
            // Unlock audio and ask for the mic now, inside the click, so nothing interrupts the conversation later.
            unlockAudio();
            setAsking(true);
            const ok = await prepareMic();
            setAsking(false);
            if (ok) onStart();
            else setMic("blocked");
          }}
          className="rounded-full bg-ink px-7 py-2.5 font-semibold text-white shadow hover:bg-stone-800 disabled:opacity-50"
        >
          {busy ? "Starting…" : asking ? "Allow microphone access…" : "Allow mic & start the round"}
        </button>
        {mic === "blocked" && (
          <button type="button" onClick={onStart} className="text-sm text-stone-500 underline">
            Continue without mic (type answers)
          </button>
        )}
      </div>
      {mic === "blocked" && (
        <p className="mt-3 text-sm text-red-700">
          Microphone is blocked. Allow it from the icon in the address bar and press Start again, or continue by typing.
        </p>
      )}
      <p className="mt-4 text-xs text-stone-400">
        {ptt ? (
          <>Hold to talk is on: after each question, hold the button (or the Space bar) while you answer and let go to send.</>
        ) : (
          <>
            It&apos;s a conversation: after each question the mic opens by itself. If you don&apos;t start answering within about{" "}
            {NO_START_SEC} seconds, we move on to the next question.
          </>
        )}
      </p>
    </main>
  );
}

// ------------------------------------------------------------------ workspace

function Workspace({
  id,
  view,
  left,
  onSubmitted,
}: {
  id: string;
  view: CandidateView;
  left: number | null;
  onSubmitted: (v: CandidateView) => void;
}) {
  const challenge = view.plan.challenge!;
  const draftKey = `vibecheck:${id}:draft`;
  const [fields, setFields] = useState<Record<string, string>>(() => {
    // Live demo: links come pre-filled so the stage run skips the 80 minutes of building.
    const server = { ...(view.demo?.prefill ?? {}), ...(view.submission?.fields ?? {}) };
    if (typeof window === "undefined") return server;
    try {
      return { ...server, ...JSON.parse(localStorage.getItem(draftKey) ?? "{}") };
    } catch {
      return server;
    }
  });
  const [saved, setSaved] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [upload, setUpload] = useState<{ busy: boolean; msg: string | null; attached: boolean }>({
    busy: false,
    msg: view.submission?.archive ? "A code archive is already attached." : null,
    attached: !!view.submission?.archive,
  });
  const fieldsRef = useRef(fields);
  const autoFired = useRef(false);

  // Local draft on every change; server draft every 30s.
  useEffect(() => {
    fieldsRef.current = fields;
    localStorage.setItem(draftKey, JSON.stringify(fields));
  }, [fields, draftKey]);
  useEffect(() => {
    const t = setInterval(() => {
      fetch(`/api/screening/${id}/work`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fields: fieldsRef.current, final: false }),
      })
        .then((r) => r.ok && setSaved(new Date().toLocaleTimeString()))
        .catch(() => {});
    }, 30_000);
    return () => clearInterval(t);
  }, [id]);

  async function uploadZip(file: File) {
    setUpload((u) => ({ ...u, busy: true, msg: null }));
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await fetch(`/api/screening/${id}/archive`, { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      setUpload((u) => ({
        busy: false,
        attached: res.ok || u.attached,
        msg: res.ok ? `Uploaded: ${file.name}. We'll read it for your follow-up.` : (data.error ?? "Upload failed"),
      }));
    } catch {
      setUpload((u) => ({ ...u, busy: false, msg: "Upload failed. Check your connection." }));
    }
  }

  const submit = useCallback(
    async (auto: boolean) => {
      setSubmitting(true);
      setErr(null);
      try {
        const v = await api<CandidateView>(`/api/screening/${id}/work`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ fields: fieldsRef.current, final: true, auto }),
        });
        localStorage.removeItem(draftKey);
        onSubmitted(v);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Submit failed");
        setSubmitting(false);
      }
    },
    [id, draftKey, onSubmitted],
  );

  // Time's up → submit whatever is there.
  useEffect(() => {
    if (left === 0 && !autoFired.current) {
      autoFired.current = true;
      void submit(true);
    }
  }, [left, submit]);

  // In build mode an attached code .zip can stand in for the repo link.
  const zipCovers = (key: string) => key === "repo_url" && view.plan.mode === "build" && upload.attached;
  const missing = challenge.deliverables.filter((d) => d.required && !fields[d.key]?.trim() && !zipCovers(d.key));

  return (
    <main className="mx-auto grid max-w-7xl gap-6 px-6 py-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_340px]">
      <section className="rounded-2xl border border-stone-200 bg-white p-6 lg:max-h-[calc(100vh-110px)] lg:overflow-y-auto">
        <div className="text-xs font-medium uppercase tracking-wide text-indigo-700">{MODE_LABEL[view.plan.mode]}</div>
        <h1 className="mt-1 text-xl font-semibold">{challenge.title}</h1>
        <div className="mt-3 space-y-3 whitespace-pre-line text-[15px] leading-relaxed text-stone-700">{challenge.scenario}</div>
        <h2 className="mt-6 font-semibold">Your tasks</h2>
        <ol className="mt-2 list-decimal space-y-2 pl-5 text-[15px] text-stone-700">
          {challenge.tasks.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ol>
        {challenge.constraints.length > 0 && (
          <>
            <h2 className="mt-6 font-semibold">Scope & rules</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-stone-600">
              {challenge.constraints.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
              <li>Any AI tools are allowed. Tell us how you used them; that&apos;s part of what we look at.</li>
            </ul>
          </>
        )}
        {challenge.stretch.length > 0 && (
          <>
            <h2 className="mt-6 font-semibold text-stone-500">Stretch (optional)</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-stone-500">
              {challenge.stretch.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-6 lg:max-h-[calc(100vh-110px)] lg:overflow-y-auto">
        <h2 className="font-semibold">Your submission</h2>
        <p className="mt-1 text-sm text-stone-500">Saved in this browser as you type{saved ? ` · synced ${saved}` : ""}.</p>
        {view.demo?.prefill && (
          <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">Live demo: the repo link is pre-filled so we can skip the build time.</p>
        )}
        <div className="mt-4 space-y-4">
          {challenge.deliverables.map((d) => (
            <DeliverableField
              key={d.key}
              d={d}
              value={fields[d.key] ?? ""}
              onChange={(v) => setFields((f) => ({ ...f, [d.key]: v }))}
            />
          ))}
        </div>
        {view.plan.mode === "build" && (
          <div className="mt-4 rounded-xl border border-dashed border-stone-300 p-4">
            <label className="text-sm font-medium">Code (optional .zip, up to 25 MB)</label>
            <input
              type="file"
              accept=".zip,application/zip"
              disabled={upload.busy || submitting}
              onChange={(e) => e.target.files?.[0] && void uploadZip(e.target.files[0])}
              className="mt-2 block w-full text-sm"
            />
            {upload.busy && <p className="mt-1 text-xs text-stone-500">Uploading…</p>}
            {upload.msg && <p className="mt-1 text-xs text-stone-600">{upload.msg}</p>}
          </div>
        )}
        {err && <p className="mt-3 text-sm text-red-700">{err}</p>}
        <button
          type="button"
          disabled={submitting || missing.length > 0}
          onClick={() => {
            if (confirm("Submit your work? You can't edit it afterwards; the voice follow-up starts next.")) void submit(false);
          }}
          className="mt-6 w-full rounded-full bg-ink py-3 font-semibold text-white hover:bg-stone-800 disabled:opacity-40"
        >
          {submitting ? "Submitting… preparing your follow-up questions" : "Submit & start voice follow-up"}
        </button>
        {missing.length > 0 && (
          <p className="mt-2 text-center text-xs text-stone-500">Required: {missing.map((d) => d.label).join(", ")}</p>
        )}
      </section>

      <Assistant id={id} initial={view.help} />
    </main>
  );
}

function DeliverableField({ d, value, onChange }: { d: Deliverable; value: string; onChange: (v: string) => void }) {
  const cls = "mt-1 w-full rounded-xl border border-stone-300 p-3 text-[15px] outline-none focus:border-indigo-500";
  return (
    <label className="block">
      <span className="text-sm font-medium">
        {d.label} {d.required ? <span className="text-red-600">*</span> : <span className="font-normal text-stone-400">(optional)</span>}
      </span>
      {d.kind === "longtext" ? (
        <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={7} placeholder={d.hint} className={cls} />
      ) : (
        <input
          type={d.kind === "url" ? "url" : "text"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={d.hint}
          className={cls}
        />
      )}
    </label>
  );
}

function Assistant({ id, initial }: { id: string; initial: HelpEntry[] }) {
  const [log, setLog] = useState<HelpEntry[]>(initial);
  const [msg, setMsg] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    // Braces matter: newer Chrome returns a Promise from scrollIntoView, and React treats a returned value as cleanup.
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [log, pending]);

  async function send() {
    const text = msg.trim();
    if (!text || pending) return;
    setMsg("");
    setPending(text);
    setErr(null);
    try {
      const { entry } = await api<{ entry: HelpEntry }>(`/api/screening/${id}/assist`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      setLog((l) => [...l, entry]);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Assistant unavailable");
      setMsg(text);
    } finally {
      setPending(null);
    }
  }

  return (
    <aside className="flex flex-col rounded-2xl border border-stone-200 bg-white lg:h-[calc(100vh-110px)]">
      <div className="border-b border-stone-100 p-4">
        <h2 className="font-semibold">Stuck? Ask the assistant</h2>
        <p className="mt-0.5 text-xs text-stone-500">Clarifies scope, concepts and setup issues. Won&apos;t do the challenge for you. Logged for the recruiter.</p>
      </div>
      <div className="min-h-48 flex-1 space-y-3 overflow-y-auto p-4 text-sm">
        {log.length === 0 && !pending && <p className="text-stone-400">No questions yet.</p>}
        {log.map((h, i) => (
          <div key={i} className="space-y-2">
            <div className="ml-6 rounded-xl bg-ink px-3 py-2 text-white">{h.question}</div>
            <div className={`mr-6 rounded-xl px-3 py-2 ${h.refused ? "bg-amber-50 text-amber-900" : "bg-stone-100 text-stone-800"}`}>
              {h.reply}
            </div>
          </div>
        ))}
        {pending && (
          <div className="space-y-2">
            <div className="ml-6 rounded-xl bg-ink px-3 py-2 text-white">{pending}</div>
            <div className="mr-6 animate-pulse rounded-xl bg-stone-100 px-3 py-2 text-stone-400">Thinking…</div>
          </div>
        )}
        <div ref={endRef} />
      </div>
      {err && <p className="px-4 text-xs text-red-700">{err}</p>}
      <form
        className="flex gap-2 border-t border-stone-100 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input
          value={msg}
          onChange={(e) => setMsg(e.target.value)}
          maxLength={2000}
          placeholder="e.g. Is auth in scope?"
          className="min-w-0 flex-1 rounded-full border border-stone-300 px-4 py-2 text-sm outline-none focus:border-indigo-500"
        />
        <button type="submit" disabled={!msg.trim() || !!pending} className="rounded-full bg-stone-900 px-4 text-sm text-white disabled:opacity-40">
          Ask
        </button>
      </form>
    </aside>
  );
}

// ------------------------------------------------------------------ voice stages

function VoiceStage({ step, title, children }: { step: string; title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex max-w-4xl flex-col items-center px-6 pb-16 pt-8 text-center">
      <div className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-400">{step}</div>
      <h1 className="mt-1 text-lg font-medium text-stone-600">{title}</h1>
      <div className="mt-2 w-full">{children}</div>
    </main>
  );
}

function IntroStage({ id, view, accept, ptt }: { id: string; view: CandidateView; accept: (v: CandidateView) => void; ptt: boolean }) {
  const [next, setNext] = useState<CandidateView | null>(null);

  if (next?.intro?.ack) {
    return (
      <VoiceStage step="Intro" title="Nice to meet you">
        <VoiceTurn
          key="ack"
          src={`/api/screening/${id}/voice?cue=ack`}
          caption={next.intro.ack}
          listen={false}
          autoStart
          onSpoken={() => setTimeout(() => accept(next), 700)}
        />
        <button type="button" onClick={() => accept(next)} className="mt-6 text-sm text-stone-500 underline">
          Skip to the challenge →
        </button>
      </VoiceStage>
    );
  }

  return (
    <VoiceStage step="Intro" title="Say hello. Tell us about yourself in a minute or so">
      <VoiceTurn
        key="intro"
        src={`/api/screening/${id}/voice?cue=intro`}
        caption={view.plan.intro_script}
        autoStart
        maxSec={150}
        silenceMs={2600}
        thinkingLabel="Listening back…"
        noStartSec={20}
        pushToTalk={ptt}
        onAnswer={async (form) => {
          const v = await api<CandidateView>(`/api/screening/${id}/intro`, { method: "POST", body: form });
          if (v.status === "work" && v.intro?.ack) setNext(v);
          else accept(v);
        }}
      />
    </VoiceStage>
  );
}

function FollowUp({ id, view, accept, ptt }: { id: string; view: CandidateView; accept: (v: CandidateView) => void; ptt: boolean }) {
  const idx = view.followup.findIndex((t) => t.answer === null);
  const isInterview = view.plan.mode === "interview";
  const total = view.plan.followupTurns;
  const answered = view.followup.filter((t) => t.answer !== null);

  return (
    <VoiceStage
      step={isInterview ? `Interview · ${Math.max(idx, 0) + 1} of ${total}` : `Follow-up · ${Math.max(idx, 0) + 1} of ${total}`}
      title={isInterview ? "Just talk it through, like a normal conversation" : "A few questions about the choices you made"}
    >
      {idx === -1 ? (
        <p className="mt-10 text-stone-500">Preparing the next question…</p>
      ) : (
        <VoiceTurn
          key={idx}
          src={`/api/screening/${id}/voice?cue=q${idx}`}
          caption={view.followup[idx].question}
          autoStart
          maxSec={180}
          silenceMs={2400}
          thinkingLabel="Thinking about what you said…"
          pushToTalk={ptt}
          onAnswer={async (form) => {
            accept(await api<CandidateView>(`/api/screening/${id}/answer`, { method: "POST", body: form }));
          }}
        />
      )}
      {answered.length > 0 && (
        <details className="mx-auto mt-10 max-w-2xl text-left text-sm text-stone-500">
          <summary className="cursor-pointer text-center">Conversation so far ({answered.length})</summary>
          <ol className="mt-3 space-y-3">
            {answered.map((t, i) => (
              <li key={i}>
                <div className="font-medium text-stone-700">{t.question}</div>
                <div className="mt-1">{t.answer}</div>
              </li>
            ))}
          </ol>
        </details>
      )}
    </VoiceStage>
  );
}
