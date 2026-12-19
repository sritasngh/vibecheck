"use client";

import { useRef, useState } from "react";
import type { Flag, MatchRun, RankedJob, Verdict } from "@/lib/matching/types";
import type { CandidateInput } from "@/lib/profile/types";
import { TailorPanel, loadApplications, recordApplication, type Application } from "./tailor-panel";

const SAMPLE_PROFILES = [
  { id: 46292, label: "Backend AI Engineer · 4.8y" },
  { id: 35997, label: "Frontend (React) · 2.5y" },
  { id: 40386, label: "DevOps · 4.3y" },
  { id: 55916, label: "Lead Java · 8.4y" },
];

const STAGES: Record<string, string> = {
  profile: "Loading profile",
  recall: "Pulling matching jobs from Hirist",
  enrich: "Reading full job descriptions",
  score: "Scoring fit, freshness and recruiter activity",
  evaluate: "AI recruiter evaluating the shortlist",
};

const VERDICT_STYLE: Record<Verdict, { label: string; cls: string }> = {
  strong_apply: { label: "Strong apply", cls: "bg-emerald-600 text-white" },
  apply: { label: "Apply", cls: "bg-emerald-100 text-emerald-800" },
  maybe: { label: "Maybe", cls: "bg-amber-100 text-amber-800" },
  skip: { label: "Skip", cls: "bg-stone-200 text-stone-700" },
};

const FLAG_STYLE: Record<Flag["kind"], string> = {
  good: "bg-emerald-50 text-emerald-800 border-emerald-200",
  warn: "bg-amber-50 text-amber-800 border-amber-200",
  bad: "bg-red-50 text-red-800 border-red-200",
};

const MATCH_ICON = { strong: "✅", partial: "⚠️", missing: "❌" } as const;

type Step = "upload" | "review" | "results";

const splitList = (s: string) =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
const numOrNull = (s: string) => (s.trim() === "" || Number.isNaN(Number(s)) ? null : Number(s));

export default function CandidatePage() {
  const [step, setStep] = useState<Step>("upload");
  const [profile, setProfile] = useState<CandidateInput | null>(null);
  const [parsing, setParsing] = useState(false);
  const [useLLM, setUseLLM] = useState(true);
  const [running, setRunning] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [run, setRun] = useState<MatchRun | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [tailoring, setTailoring] = useState<RankedJob[] | null>(null);
  // Applications live in this browser; read them once so applied jobs can't be re-selected.
  const [apps, setApps] = useState<Application[]>(() => (typeof window === "undefined" ? [] : loadApplications()));
  const fileInput = useRef<HTMLInputElement>(null);
  const appliedIds = new Set(apps.map((a) => a.jobId));

  // Whenever the application list changes, drop applied jobs from the selection.
  function onApplied(next: Application[]) {
    setApps(next);
    const ids = new Set(next.map((a) => a.jobId));
    setSelected((prev) => new Set([...prev].filter((id) => !ids.has(id))));
  }

  function markApplied(r: RankedJob) {
    onApplied(recordApplication(r));
  }

  async function upload(file: File) {
    setParsing(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/resume", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Couldn't read that resume");
      setProfile(data.profile);
      setStep("review");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setParsing(false);
    }
  }

  async function useSampleResume() {
    const blob = await (await fetch("/samples/resume-priya-fullstack.pdf")).blob();
    await upload(new File([blob], "resume-priya-fullstack.pdf", { type: "application/pdf" }));
  }

  async function match(body: { profile: CandidateInput } | { candidateId: number }) {
    setRunning(true);
    setRun(null);
    setError(null);
    setSelected(new Set());
    setTailoring(null);
    setStage("profile");
    setStep("results");
    try {
      const res = await fetch("/api/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, useLLM, excludeJobIds: [...appliedIds] }),
      });
      if (!res.ok || !res.body) throw new Error((await res.json()).error ?? `HTTP ${res.status}`);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const msg = JSON.parse(line);
          if (msg.type === "progress") setStage(`${STAGES[msg.stage] ?? msg.stage}${msg.detail ? ` · ${msg.detail}` : ""}`);
          if (msg.type === "result") {
            setRun(msg.run);
            setProfile(msg.run.candidate);
          }
          if (msg.type === "error") throw new Error(msg.message);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
      setStage(null);
    }
  }

  function toggle(jobId: number) {
    if (appliedIds.has(jobId)) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(jobId)) next.delete(jobId);
      else next.add(jobId);
      return next;
    });
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Upload your resume. Get your 15 best-fit jobs.</h1>
      <p className="mt-1 text-sm text-stone-600">
        We read your resume, ask what you&apos;re looking for, then check ~100 live hirist jobs — which are still open, which
        recruiters actually respond — and an AI recruiter scores the best ones against your real experience and goals.
      </p>
      <Steps step={step} />

      {error && <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}

      {step === "upload" && (
        <section className="mt-6 space-y-4">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files[0];
              if (f) upload(f);
            }}
            className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-stone-300 bg-white px-6 py-14 text-center"
          >
            <p className="text-lg font-medium">{parsing ? "Reading your resume…" : "Drop your resume here"}</p>
            <p className="mt-1 text-sm text-stone-500">PDF, DOCX or TXT · up to 5 MB · contact details are stripped before AI sees it</p>
            <div className="mt-4 flex gap-2">
              <button
                disabled={parsing}
                onClick={() => fileInput.current?.click()}
                className="rounded-md bg-stone-900 px-4 py-2 text-sm text-white disabled:opacity-50"
              >
                Choose file
              </button>
              <button
                disabled={parsing}
                onClick={useSampleResume}
                className="rounded-md border border-stone-300 px-4 py-2 text-sm hover:border-stone-500 disabled:opacity-50"
              >
                Try a sample resume
              </button>
            </div>
            <input
              ref={fileInput}
              type="file"
              accept=".pdf,.docx,.txt,.md"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) upload(f);
                e.target.value = "";
              }}
            />
          </div>
          <div className="text-sm text-stone-500">
            No resume handy? Use a hirist sample profile:{" "}
            {SAMPLE_PROFILES.map((p) => (
              <button
                key={p.id}
                onClick={() => match({ candidateId: p.id })}
                className="mr-2 mt-1 rounded-full border border-stone-300 px-3 py-0.5 text-xs hover:border-stone-500"
              >
                {p.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {step === "review" && profile && (
        <ReviewForm
          profile={profile}
          onChange={setProfile}
          useLLM={useLLM}
          setUseLLM={setUseLLM}
          onBack={() => setStep("upload")}
          onSubmit={(p) => {
            setProfile(p);
            match({ profile: p });
          }}
        />
      )}

      {step === "results" && (
        <>
          {running && (
            <div className="mt-6 flex items-center gap-3 rounded-xl border border-stone-200 bg-white p-4 text-sm">
              <span className="h-3 w-3 animate-pulse rounded-full bg-emerald-500" />
              {stage ?? "Working"}…
            </div>
          )}
          {run && (
            <>
              <Summary run={run} onEdit={() => setStep("review")} onRestart={() => { setStep("upload"); setRun(null); setProfile(null); }} />
              <div className="mt-4 space-y-3">
                {run.results.map((r) => (
                  <JobCard
                    key={r.job.id}
                    r={r}
                    selected={selected.has(r.job.id)}
                    applied={appliedIds.has(r.job.id)}
                    onToggle={() => toggle(r.job.id)}
                    onMarkApplied={() => markApplied(r)}
                  />
                ))}
              </div>
              {tailoring && profile && (
                <TailorPanel profile={profile} jobs={tailoring} onClose={() => setTailoring(null)} onApplied={onApplied} />
              )}
              {apps.length > 0 && (
                <section className="mt-6 rounded-xl border border-stone-200 bg-white p-4">
                  <h2 className="font-semibold">My applications</h2>
                  <ul className="mt-2 divide-y divide-stone-100 text-sm">
                    {apps.map((a) => (
                      <li key={a.jobId} className="flex gap-3 py-1.5">
                        <span className="flex-1">
                          {a.title} <span className="text-stone-500">· {a.company}</span>
                        </span>
                        {a.score !== null && <span className="text-stone-500">{a.score.toFixed(1)}/5</span>}
                        <span className="text-emerald-700">Submitted · {new Date(a.appliedAt).toLocaleString()}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <div className="sticky bottom-4 mt-6 flex items-center justify-between rounded-xl border border-stone-200 bg-white p-4 shadow-lg">
                <span className="text-sm text-stone-600">{selected.size} selected for a tailored resume</span>
                <button
                  disabled={selected.size === 0}
                  onClick={() => {
                    setTailoring(run.results.filter((r) => selected.has(r.job.id) && !appliedIds.has(r.job.id)));
                    setTimeout(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" }), 50);
                  }}
                  className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
                >
                  Tailor resume{selected.size > 1 ? "s" : ""} →
                </button>
              </div>
            </>
          )}
        </>
      )}
    </main>
  );
}

function Steps({ step }: { step: Step }) {
  const items: [Step, string][] = [
    ["upload", "1 · Resume"],
    ["review", "2 · What you want"],
    ["results", "3 · Your top 15"],
  ];
  return (
    <ol className="mt-4 flex gap-2 text-xs">
      {items.map(([s, label]) => (
        <li key={s} className={`rounded-full px-3 py-1 ${s === step ? "bg-stone-900 text-white" : "bg-stone-200 text-stone-600"}`}>
          {label}
        </li>
      ))}
    </ol>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="font-medium">{label}</span>
      {hint && <span className="ml-2 text-xs text-stone-500">{hint}</span>}
      <div className="mt-1">{children}</div>
    </label>
  );
}

const inputCls = "w-full rounded-md border border-stone-300 px-3 py-1.5 text-sm";

function ReviewForm({
  profile,
  onChange,
  useLLM,
  setUseLLM,
  onBack,
  onSubmit,
}: {
  profile: CandidateInput;
  onChange: (p: CandidateInput) => void;
  useLLM: boolean;
  setUseLLM: (v: boolean) => void;
  onBack: () => void;
  onSubmit: (p: CandidateInput) => void;
}) {
  const set = <K extends keyof CandidateInput>(k: K, v: CandidateInput[K]) => onChange({ ...profile, [k]: v });
  // Keep raw text for list fields so typing commas works naturally.
  const [roles, setRoles] = useState(profile.target_roles.join(", "));
  const [interests, setInterests] = useState(profile.interests.join(", "));
  const [cities, setCities] = useState(profile.preferred_cities.join(", "));
  const [skills, setSkills] = useState(profile.skills.join(", "));

  function submit() {
    onSubmit({
      ...profile,
      target_roles: splitList(roles).slice(0, 5),
      interests: splitList(interests).slice(0, 10),
      preferred_cities: splitList(cities).slice(0, 15),
      skills: splitList(skills).slice(0, 80),
    });
  }

  return (
    <section className="mt-6 grid gap-6 lg:grid-cols-3">
      <div className="space-y-4 rounded-xl border border-stone-200 bg-white p-5 lg:col-span-2">
        <h2 className="text-lg font-semibold">What are you looking for?</h2>
        <Field label="Roles you want" hint="comma-separated — this drives the search">
          <input className={inputCls} value={roles} onChange={(e) => setRoles(e.target.value)} placeholder="AI Engineer, Backend Engineer" />
        </Field>
        <Field label="Interests" hint="domains or tech you care about">
          <input className={inputCls} value={interests} onChange={(e) => setInterests(e.target.value)} placeholder="fintech, LLMs, developer tools" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Current city">
            <input className={inputCls} value={profile.current_city ?? ""} onChange={(e) => set("current_city", e.target.value || null)} placeholder="Bengaluru" />
          </Field>
          <Field label="Preferred cities">
            <input className={inputCls} value={cities} onChange={(e) => setCities(e.target.value)} placeholder="Bengaluru, Pune" />
          </Field>
          <Field label="Expected CTC (LPA)">
            <input className={inputCls} inputMode="decimal" value={profile.expected_ctc_lpa ?? ""} onChange={(e) => set("expected_ctc_lpa", numOrNull(e.target.value))} />
          </Field>
          <Field label="Current CTC (LPA)" hint="optional">
            <input className={inputCls} inputMode="decimal" value={profile.current_ctc_lpa ?? ""} onChange={(e) => set("current_ctc_lpa", numOrNull(e.target.value))} />
          </Field>
          <Field label="Years of experience">
            <input className={inputCls} inputMode="decimal" value={profile.total_experience_yrs ?? ""} onChange={(e) => set("total_experience_yrs", numOrNull(e.target.value))} />
          </Field>
          <Field label="Notice period">
            <input className={inputCls} value={profile.notice_period ?? ""} onChange={(e) => set("notice_period", e.target.value || null)} placeholder="1 month" />
          </Field>
        </div>
        <div className="flex flex-wrap gap-6 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={profile.open_to_remote} onChange={(e) => set("open_to_remote", e.target.checked)} /> Open to remote
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={profile.open_to_relocate} onChange={(e) => set("open_to_relocate", e.target.checked)} /> Open to relocating
          </label>
        </div>
        <div className="flex items-center gap-3 pt-2">
          <button onClick={submit} className="rounded-md bg-emerald-600 px-5 py-2 text-sm font-medium text-white">
            Find my top 15 jobs →
          </button>
          <button onClick={onBack} className="text-sm text-stone-500 hover:text-stone-900">
            Upload a different resume
          </button>
          <label className="ml-auto flex items-center gap-2 text-xs text-stone-500">
            <input type="checkbox" checked={useLLM} onChange={(e) => setUseLLM(e.target.checked)} /> AI evaluation
          </label>
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-5 text-sm">
        <h2 className="text-lg font-semibold">From your resume</h2>
        <div>
          <div className="font-medium">{profile.name || "—"}</div>
          <div className="text-stone-600">{profile.headline}</div>
        </div>
        <Field label="Skills" hint="edit if we missed any">
          <textarea className={`${inputCls} h-28`} value={skills} onChange={(e) => setSkills(e.target.value)} />
        </Field>
        <div>
          <div className="font-medium">Experience</div>
          <ul className="mt-1 space-y-1 text-xs text-stone-600">
            {profile.work_history.map((w, i) => (
              <li key={i}>
                {w.designation} · {w.company} · {w.start_year ?? "?"}–{w.is_current ? "now" : (w.end_year ?? "?")}
              </li>
            ))}
          </ul>
        </div>
        {profile.projects.length > 0 && (
          <div>
            <div className="font-medium">Projects</div>
            <ul className="mt-1 space-y-1 text-xs text-stone-600">
              {profile.projects.map((p) => (
                <li key={p.name}>{p.name}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

function Summary({ run, onEdit, onRestart }: { run: MatchRun; onEdit: () => void; onRestart: () => void }) {
  const c = run.candidate;
  const s = run.stats;
  const worth = run.results.filter((r) => r.evaluation && (r.evaluation.verdict === "apply" || r.evaluation.verdict === "strong_apply")).length;
  return (
    <section className="mt-6 rounded-xl border border-stone-200 bg-white p-4">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-lg font-semibold">{c.name || c.headline}</h2>
        <span className="text-stone-600">{c.headline}</span>
        <span className="text-sm text-stone-500">
          {c.total_experience_yrs ?? "?"} yrs · {c.current_city ?? "city not set"} · expects {c.expected_ctc_lpa ?? "?"} LPA
        </span>
        <span className="ml-auto flex gap-3 text-xs">
          {c.source === "resume" && (
            <button onClick={onEdit} className="text-stone-500 hover:text-stone-900">
              Edit preferences
            </button>
          )}
          <button onClick={onRestart} className="text-stone-500 hover:text-stone-900">
            Start over
          </button>
        </span>
      </div>
      <div className="mt-1 text-sm">
        <span className="text-stone-500">Looking for:</span> {c.target_roles.join(" · ") || "—"}
        {c.interests.length > 0 && (
          <>
            {" "}
            <span className="text-stone-500">· Interests:</span> {c.interests.join(", ")}
          </>
        )}
      </div>
      {s.llm && (
        <p className="mt-2 text-sm">
          <span className="font-semibold">{worth}</span> of these {run.results.length} are worth applying to now.
          {worth === 0 && " Open a card to see what's holding you back — location, a missing must-have, or pay."}
        </p>
      )}
      <div className="mt-2 text-xs text-stone-500">
        {s.recalled} jobs considered ({s.fromSkills} by skills, {s.fromSearch} by role search
        {s.fromHiristMatch ? `, ${s.fromHiristMatch} from Hirist's matcher` : ""}) · {s.evaluated} AI-evaluated
        {s.evalCacheHits ? ` (${s.evalCacheHits} cached)` : ""} · {(s.ms / 1000).toFixed(1)}s · data as of {s.dataAsOf}
      </div>
    </section>
  );
}

function JobCard({
  r,
  selected,
  applied,
  onToggle,
  onMarkApplied,
}: {
  r: RankedJob;
  selected: boolean;
  applied: boolean;
  onToggle: () => void;
  onMarkApplied: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { job, pre, evaluation: e } = r;
  const v = e ? VERDICT_STYLE[e.verdict] : null;
  return (
    <article className={`rounded-xl border bg-white p-4 ${selected ? "border-emerald-500 ring-1 ring-emerald-500" : "border-stone-200"}`}>
      <div className="flex items-start gap-4">
        <div className="w-8 pt-1 text-center text-lg font-semibold text-stone-400">{r.rank}</div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">{job.title}</h3>
            {v && <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${v.cls}`}>{v.label}</span>}
          </div>
          <div className="text-sm text-stone-600">
            {job.company} · {job.cities.slice(0, 3).join(", ") || "—"} · {job.work_mode ?? "—"} ·{" "}
            {job.max_salary_lpa ? `${job.min_salary_lpa ?? "?"}–${job.max_salary_lpa} LPA` : "salary undisclosed"} ·{" "}
            {job.min_experience_yrs ?? "?"}–{job.max_experience_yrs ?? "?"} yrs · posted {pre.daysSincePosted}d ago
          </div>
          {e && <p className="mt-2 text-sm">{e.headline}</p>}
          <div className="mt-2 flex flex-wrap gap-1">
            {pre.flags.map((f) => (
              <span key={f.label} className={`rounded border px-1.5 py-0.5 text-xs ${FLAG_STYLE[f.kind]}`}>
                {f.label}
              </span>
            ))}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1 text-right">
          {e && (
            <div className="text-2xl font-semibold">
              {e.global_score.toFixed(1)}
              <span className="text-sm text-stone-400">/5</span>
            </div>
          )}
          {e && <div className="text-xs text-stone-500">goal fit {e.dimensions.goal_alignment.score}/5</div>}
          <div className="text-xs text-stone-500">match {pre.score}/100</div>
          {applied ? (
            <span className="mt-1 rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-medium text-emerald-700">Applied ✓</span>
          ) : (
            <>
              <label className="mt-1 flex items-center gap-1 text-xs">
                <input type="checkbox" checked={selected} onChange={onToggle} /> select
              </label>
              <button onClick={onMarkApplied} className="text-xs text-stone-500 underline hover:text-stone-900">
                Mark as applied
              </button>
            </>
          )}
        </div>
      </div>

      <button onClick={() => setOpen(!open)} className="ml-12 mt-2 text-xs text-stone-500 hover:text-stone-900">
        {open ? "Hide details ▲" : "Why? ▼"}
      </button>

      {open && (
        <div className="ml-12 mt-3 grid gap-4 text-sm lg:grid-cols-2">
          {e ? (
            <>
              <div>
                <h4 className="mb-1 font-medium">Requirements vs your profile</h4>
                <table className="w-full text-xs">
                  <tbody>
                    {e.requirements.map((req, i) => {
                      const a = e.assessments.find((x) => x.requirement_index === i);
                      return (
                        <tr key={i} className="border-t border-stone-100 align-top">
                          <td className="py-1 pr-2">{a ? MATCH_ICON[a.match] : "·"}</td>
                          <td className="py-1 pr-2">
                            <div className="font-medium">{req.requirement}</div>
                            <div className="text-stone-500">{a?.evidence}</div>
                          </td>
                          <td className="py-1 text-stone-500">
                            {req.importance}
                            <div className="text-[10px]">{req.tier}</div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="space-y-3">
                <div>
                  <h4 className="mb-1 font-medium">Scores</h4>
                  <ul className="space-y-0.5 text-xs">
                    {Object.entries(e.dimensions).map(([k, d]) => (
                      <li key={k}>
                        <span className="inline-block w-32 text-stone-500">{k.replace(/_/g, " ")}</span>
                        <span className="font-medium">{d.score}/5</span> <span className="text-stone-500">{d.note}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                {e.gaps.length > 0 && (
                  <div>
                    <h4 className="mb-1 font-medium">Gaps and how to handle them</h4>
                    <ul className="space-y-1 text-xs">
                      {e.gaps.map((g) => (
                        <li key={g.gap}>
                          <span className={g.severity === "blocker" ? "text-red-700" : "text-amber-700"}>{g.gap}</span> — {g.mitigation}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {e.red_flags.length > 0 && (
                  <div>
                    <h4 className="mb-1 font-medium">Red flags</h4>
                    <ul className="list-disc pl-4 text-xs text-red-800">
                      {e.red_flags.map((f) => (
                        <li key={f}>{f}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {e.resume_focus.length > 0 && (
                  <div>
                    <h4 className="mb-1 font-medium">Lead with on your resume</h4>
                    <div className="flex flex-wrap gap-1">
                      {e.resume_focus.map((f) => (
                        <span key={f} className="rounded bg-emerald-50 px-1.5 py-0.5 text-xs text-emerald-800">
                          {f}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="text-xs text-stone-500">
              No AI evaluation for this job. Matched: {pre.matchedSkills.join(", ") || "—"}. Missing: {pre.missingSkills.join(", ") || "—"}.
            </div>
          )}
          <div className="text-xs text-stone-500 lg:col-span-2">
            Recruiter activity: {job.funnel.total} applicants · {job.funnel.reviewed} reviewed · {job.funnel.shortlisted} shortlisted/called ·{" "}
            {job.funnel.rejected} rejected · Job #{job.id}
          </div>
        </div>
      )}
    </article>
  );
}
