"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MODE_LABEL, SCREEN_MODES, type ScreenMode } from "@/lib/screening/types";
import { AboutMatrix } from "./about-matrix";

interface Row {
  id: string;
  reviewId: string;
  createdAt: string;
  candidate: { name: string; hiristId: number | null };
  job: { id: number; title: string; company: string | null };
  mode: ScreenMode;
  status: string;
  helpCount: number;
  overall: number | null;
  recommendation: string | null;
  demo: "live" | "sample" | null;
}

interface Created {
  inviteUrl: string;
  reviewUrl: string;
  modeLabel: string;
  challengeTitle: string | null;
  durationMin: number;
}

const SAMPLE_JOBS = [
  { id: 6564, label: "React.js dev, 1-2 yrs → build" },
  { id: 125518, label: "Java/Kafka engineer → build" },
  { id: 125500, label: "Product designer → design" },
  { id: 125501, label: "PM, warehouse systems → case" },
  { id: 125523, label: "Pre-sales AI architect" },
];

const STATUS_STYLE: Record<string, string> = {
  invited: "bg-stone-100 text-stone-600",
  intro: "bg-sky-100 text-sky-800",
  work: "bg-indigo-100 text-indigo-800",
  followup: "bg-violet-100 text-violet-800",
  completed: "bg-emerald-100 text-emerald-800",
};

export default function ScreeningAdmin() {
  const [jobId, setJobId] = useState("");
  const [name, setName] = useState("");
  const [hiristId, setHiristId] = useState("");
  const [mode, setMode] = useState<"" | ScreenMode>("");
  const [demo, setDemo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [token, setToken] = useState("");

  const refresh = () =>
    fetch("/api/screening")
      .then((r) => {
        if (r.status === 401) {
          setNeedsLogin(true);
          return [] as Row[];
        }
        setNeedsLogin(false);
        return r.json();
      })
      .then((list: Row[]) =>
        // Rank: evaluated candidates by score (best first), then the rest by recency.
        setRows(
          [...list].sort((a, b) =>
            a.overall !== null && b.overall !== null
              ? b.overall - a.overall
              : a.overall !== null
                ? -1
                : b.overall !== null
                  ? 1
                  : b.createdAt.localeCompare(a.createdAt),
          ),
        ),
      )
      .catch(() => {});

  useEffect(() => {
    void refresh();
  }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setCreated(null);
    try {
      const res = await fetch("/api/screening", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jobId: Number(jobId),
          candidateName: name,
          hiristCandidateId: hiristId ? Number(hiristId) : null,
          ...(mode ? { mode } : {}),
          ...(demo ? { demo: true } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed");
      setCreated(data);
      void refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">AI screening rounds</h1>
        {!needsLogin && <AboutMatrix />}
      </div>
      <p className="mt-2 max-w-2xl text-stone-600">
        Pick a Hirist job. We read the JD and choose the round: a <b>build</b> challenge for engineers, a <b>design</b> challenge
        for designers, a written <b>case</b> for PMs and analysts, or a <b>voice interview</b> when there&apos;s nothing to build.
        Every candidate for the same job gets the same challenge.
      </p>

      {needsLogin && (
        <form
          action="/api/recruiter/login"
          method="get"
          className="mt-6 flex flex-wrap items-end gap-3 rounded-2xl border border-stone-200 bg-white p-5"
        >
          <label className="block flex-1">
            <span className="flex items-center gap-1.5 text-sm font-medium text-ink">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                <rect x="5" y="11" width="14" height="9" rx="2" />
                <path d="M8 11V8a4 4 0 0 1 8 0v3" />
              </svg>
              Recruiter login required
            </span>
            <input
              name="token"
              type="password"
              required
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste RECRUITER_TOKEN from web/.env.local"
              className="mt-2 w-full rounded-lg border border-stone-300 px-3 py-2 outline-none focus:border-ink"
            />
          </label>
          <button type="submit" className="rounded-full bg-ink px-5 py-2 text-sm font-medium text-white transition hover:bg-stone-800">
            Log in
          </button>
        </form>
      )}

      <form onSubmit={create} className="mt-8 grid gap-4 rounded-2xl border border-stone-200 bg-white p-6 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-medium">Hirist job ID</span>
          <input
            required
            inputMode="numeric"
            value={jobId}
            onChange={(e) => setJobId(e.target.value.replace(/\D/g, ""))}
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"
            placeholder="125518"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {SAMPLE_JOBS.map((j) => (
              <button
                key={j.id}
                type="button"
                onClick={() => setJobId(String(j.id))}
                className="rounded-full border border-stone-200 px-2.5 py-0.5 text-xs text-stone-600 hover:border-stone-400"
              >
                {j.label}
              </button>
            ))}
          </div>
        </label>
        <label className="block">
          <span className="text-sm font-medium">Candidate name</span>
          <input
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"
            placeholder="Priya Sharma"
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium">
            Hirist candidate ID <span className="font-normal text-stone-400">(optional)</span>
          </span>
          <input
            inputMode="numeric"
            value={hiristId}
            onChange={(e) => setHiristId(e.target.value.replace(/\D/g, ""))}
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium">Round type</span>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as "" | ScreenMode)}
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"
          >
            <option value="">Auto: decide from the JD</option>
            {SCREEN_MODES.map((m) => (
              <option key={m} value={m}>
                {MODE_LABEL[m]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-start gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} className="mt-1 accent-rose-600" />
          <span>
            <b>Short demo round</b> <span className="text-stone-500">(for the stage: 10 minutes, 3 follow-up questions, repo link pre-filled from DEMO_REPO_URL, hold-to-talk on)</span>
          </span>
        </label>
        <div className="sm:col-span-2">
          <button disabled={busy} className="rounded-full bg-ink px-6 py-2.5 font-semibold text-white hover:bg-stone-800 disabled:opacity-50">
            {busy ? "Reading the JD and designing the round… (~20s first time)" : "Shortlist & send invite"}
          </button>
          {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
        </div>
      </form>

      {created && (
        <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-6">
          <div className="text-sm font-medium text-emerald-800">
            {created.modeLabel} · {created.durationMin} min{created.challengeTitle ? ` · “${created.challengeTitle}”` : ""}
          </div>
          <div className="mt-3 grid gap-2 text-sm">
            <div>
              Candidate link:{" "}
              <a href={created.inviteUrl} target="_blank" className="break-all font-mono text-indigo-700 underline">
                {created.inviteUrl}
              </a>
            </div>
            <div>
              Recruiter review:{" "}
              <a href={created.reviewUrl} className="break-all font-mono text-indigo-700 underline">
                {created.reviewUrl}
              </a>
            </div>
          </div>
        </div>
      )}

      <div className="mt-10 flex items-baseline justify-between">
        <h2 className="text-xl font-semibold">Sessions</h2>
        <button type="button" onClick={refresh} className="text-sm text-stone-500 hover:underline">
          Refresh
        </button>
      </div>
      <div className="mt-3 overflow-hidden rounded-2xl border border-stone-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-left text-stone-500">
            <tr>
              <th className="px-4 py-2 font-medium">Candidate</th>
              <th className="px-4 py-2 font-medium">Job</th>
              <th className="px-4 py-2 font-medium">Round</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2 font-medium">Help</th>
              <th className="px-4 py-2 font-medium">Score</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-stone-400">
                  No sessions yet.
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-stone-100">
                <td className="px-4 py-2 font-medium">
                  {r.candidate.name}
                  {r.demo === "sample" && (
                    <span className="ml-2 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-stone-500" title="Example candidate loaded for the demo">
                      sample
                    </span>
                  )}
                  {r.demo === "live" && (
                    <span className="ml-2 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-rose-700">live demo</span>
                  )}
                </td>
                <td className="px-4 py-2 text-stone-600">
                  {r.job.title} <span className="text-stone-400">#{r.job.id}</span>
                </td>
                <td className="px-4 py-2">{MODE_LABEL[r.mode]}</td>
                <td className="px-4 py-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_STYLE[r.status] ?? ""}`}>{r.status}</span>
                </td>
                <td className="px-4 py-2">{r.helpCount}</td>
                <td className="px-4 py-2">
                  {r.overall !== null ? (
                    <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${r.recommendation === "shortlist" ? "bg-emerald-600 text-white" : r.recommendation === "maybe" ? "bg-amber-100 text-amber-900" : "bg-stone-200 text-stone-700"}`}>
                      {r.overall} · {r.recommendation}
                    </span>
                  ) : r.status === "completed" ? (
                    <span className="text-xs text-stone-400">scoring…</span>
                  ) : (
                    "–"
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-2 text-right">
                  <a href={`/screen/${r.id}`} target="_blank" className="mr-3 text-indigo-700 hover:underline">
                    Candidate view
                  </a>
                  <Link href={`/screening/${r.reviewId}`} className="text-indigo-700 hover:underline">
                    Review →
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
