"use client";

import { useEffect, useState } from "react";

// Job posting from /api/recruiter/job (mirrors JobDetail in that route).
interface JobDetail {
  id: number;
  title: string;
  designation: string | null;
  company: string;
  status: string;
  description: string;
  functional_area: string | null;
  min_experience_yrs: number | null;
  max_experience_yrs: number | null;
  min_salary_lpa: number | null;
  max_salary_lpa: number | null;
  work_mode: string | null;
  cities: string[];
  skills: string[];
  applications_count: number;
  posted_at: string | null;
}

// Shapes returned by the Python ranking service (app/pipeline.py: run_for_job).
interface SkillReport {
  mandatory_matched: number;
  mandatory_total: number;
  mandatory_missing: string[];
  overall_coverage: number;
}
interface Criterion {
  points: number;
  max: number;
  reason: string;
}
interface Ranked {
  candidate_id: number;
  rank: number;
  total: number;
  breakdown: Record<string, Criterion>;
  strengths: string[];
  concerns: string[];
  missing_criteria?: string[];
  profile: {
    name: string | null;
    headline: string | null;
    total_experience_yrs: number | null;
    current_city: string | null;
    open_to_relocate: boolean;
    notice_period: string | null;
    current_company: string | null;
    skill_report: SkillReport | null;
  };
}
interface Report {
  job_id: number;
  job: {
    title: string;
    company: string | null;
    cities: string[];
    min_experience_yrs: number | null;
    max_experience_yrs: number | null;
    work_mode: string | null;
    mandatory_skills: string[];
  };
  model: string;
  note: string | null;
  window: { start: string; trigger: string; note: string };
  applicants: number;
  passed_filters: number;
  ranked_pool: number;
  top: Ranked[];
  near_misses: { candidate_id: number; name: string | null; headline: string | null; failed_filters: string[] }[];
  scoring_errors: { candidate_id: number; error: string }[];
  invites: { candidate_id: number; status: string }[];
  dry_run: boolean;
  run_id: number;
  demo: { source_window: { start: string; end: string }; shift_hours: number; note: string } | null;
}
interface JobOption {
  id: number;
  title: string;
  company: string;
  n: number;
}

// Rubric groups (weights from docs/candidate-ranking-spec.md).
const GROUPS: { label: string; keys: string[] }[] = [
  { label: "Skills", keys: ["mandatory_coverage", "preferred_skills", "skill_depth"] },
  { label: "Experience", keys: ["title_similarity", "skill_recency", "domain_fit", "career_progression"] },
  { label: "Education", keys: ["degree", "institute_tier"] },
];
const LABELS: Record<string, string> = {
  mandatory_coverage: "Must-have coverage",
  preferred_skills: "Preferred skills",
  skill_depth: "Depth of use",
  title_similarity: "Title similarity",
  skill_recency: "Skill recency",
  domain_fit: "Company / domain fit",
  career_progression: "Career progression",
  degree: "Degree & field",
  institute_tier: "Institute tier",
};

// Hirist data ends on this day; a "now" run finds nothing until new applications arrive.
const DATA_CUTOFF = "2026-12-15T23:59";

const fmt = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";

export default function RecruiterPage() {
  const [jobs, setJobs] = useState<JobOption[]>([]);
  const [jobId, setJobId] = useState("");
  const [trigger, setTrigger] = useState(""); // empty = now
  const [demo, setDemo] = useState(true); // replay the 24h ending at the data cut-off, shown as "now"
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [job, setJob] = useState<JobDetail | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);
  const [jobLoading, setJobLoading] = useState(false);

  useEffect(() => {
    fetch("/api/recruiter/jobs")
      .then((r) => r.json())
      .then((d) => setJobs(d.jobs ?? []))
      .catch(() => {});
  }, []);

  // Load the job posting as soon as a job ID is entered, so the recruiter can read it before ranking.
  useEffect(() => {
    if (!jobId) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      setJobLoading(true);
      setJobError(null);
      try {
        const res = await fetch(`/api/recruiter/job?id=${jobId}`);
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
        setJob(data);
      } catch (e) {
        if (!cancelled) {
          setJob(null);
          setJobError(e instanceof Error ? e.message : String(e));
        }
      } finally {
        if (!cancelled) setJobLoading(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [jobId]);

  useEffect(() => {
    if (!running) return;
    const started = Date.now();
    const t = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(t);
  }, [running]);

  async function rank() {
    setRunning(true);
    setElapsed(0);
    setError(null);
    setReport(null);
    try {
      const res = await fetch("/api/recruiter/rank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId: Number(jobId),
          demo,
          trigger: !demo && trigger ? `${trigger}:00Z` : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setReport(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
    }
  }

  const input = "rounded-md border border-stone-300 bg-white px-3 py-2 text-sm";
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
      <h1 className="text-3xl font-semibold tracking-tight">Recruiter screening</h1>
      <p className="mt-2 max-w-3xl text-stone-600">
        For one job: take every application from the 24 hours before the run, apply the must-haves (minimum experience,
        location or relocation), score the rest on the weighted rubric (skills 50, experience 40, education 10), and rank
        them against each other. The top 10 go to the AI screening round.
      </p>

      <section className="mt-6 rounded-xl border border-stone-200 bg-white p-5">
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
          <label className="flex items-center gap-2 font-medium">
            <input type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} />
            Demo mode
          </label>
          <span className="text-amber-900">
            {demo
              ? "Shows the last 24 hours of real Hirist applications (ending 15 Dec 2026) as if they happened just now. Candidates, skills and scores are real; only the dates are shifted."
              : "Live window: uses the time you pick. Hirist's data ends 15 Dec 2026, so later times find no applications."}
          </span>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Job ID</span>
            <input
              className={`${input} w-36`}
              inputMode="numeric"
              placeholder="e.g. 125147"
              value={jobId}
              onChange={(e) => setJobId(e.target.value.replace(/\D/g, ""))}
            />
          </label>
          {!demo && (
            <>
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium">Run as of (UTC)</span>
                <input className={input} type="datetime-local" value={trigger} onChange={(e) => setTrigger(e.target.value)} />
              </label>
              <div className="flex gap-2 pb-0.5 text-xs">
                <button onClick={() => setTrigger("")} className="rounded border border-stone-300 px-2 py-1 hover:bg-stone-50">
                  Now
                </button>
                <button onClick={() => setTrigger(DATA_CUTOFF)} className="rounded border border-stone-300 px-2 py-1 hover:bg-stone-50">
                  Data cut-off (15 Dec)
                </button>
              </div>
            </>
          )}
          <button
            onClick={rank}
            disabled={!jobId || running}
            className="ml-auto rounded-md bg-emerald-600 px-5 py-2 text-sm font-medium text-white disabled:opacity-40"
          >
            {running ? `Ranking… ${elapsed}s` : "Find top 10 →"}
          </button>
        </div>
        <p className="mt-3 text-xs text-stone-500">
          {demo
            ? "Demo window: 24 hours ending 15 Dec 2026 23:59 UTC, shown as the 24 hours before now."
            : trigger
              ? `Window: 24 hours ending ${trigger.replace("T", " ")} UTC.`
              : "Window: the 24 hours before now."}{" "}
          Runs from this page are dry runs: invites are recorded, not sent.
        </p>
        {jobs.length > 0 && (
          <div className="mt-4">
            <div className="text-xs font-medium text-stone-500">Busiest jobs in the demo window (14–15 Dec)</div>
            <div className="mt-1 flex flex-wrap gap-2">
              {jobs.map((j) => (
                <button
                  key={j.id}
                  onClick={() => {
                    setJobId(String(j.id));
                    setTrigger(DATA_CUTOFF);
                  }}
                  className={`rounded-full border px-3 py-1 text-xs hover:bg-stone-50 ${
                    jobId === String(j.id) ? "border-emerald-500 bg-emerald-50" : "border-stone-300"
                  }`}
                  title={`${j.title} · ${j.company}`}
                >
                  {j.id} · {j.title.replace(/\s*\(.*\)\s*$/, "").slice(0, 32)} · {j.n} apps
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {jobId && (
        <JobPanel
          job={job && String(job.id) === jobId ? job : null}
          loading={jobLoading}
          error={jobError}
        />
      )}

      {error && <div className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
      {running && (
        <div className="mt-6 rounded-lg border border-stone-200 bg-white p-4 text-sm text-stone-600">
          Fetching applicants, filtering and scoring each candidate with the LLM. This can take a minute or two.
        </div>
      )}
      {report && <Results r={report} />}
    </main>
  );
}

function Results({ r }: { r: Report }) {
  const inviteBy = new Map(r.invites.map((i) => [i.candidate_id, i.status]));
  return (
    <>
      <section className="mt-6 rounded-xl border border-stone-200 bg-white p-5">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 className="text-xl font-semibold">{r.job.title}</h2>
          <span className="text-stone-600">{r.job.company}</span>
          <span className="text-sm text-stone-500">· job {r.job_id}</span>
        </div>
        <div className="mt-1 text-sm text-stone-600">
          {r.job.cities.join(", ") || "—"} · {r.job.work_mode ?? "—"} · {r.job.min_experience_yrs ?? "?"}–
          {r.job.max_experience_yrs ?? "?"} yrs · must-haves: {r.job.mandatory_skills.join(", ") || "none listed"}
        </div>
        <div className="mt-4 grid gap-3 text-center sm:grid-cols-4">
          <Stat label="Applied in window" value={r.applicants} />
          <Stat label="Passed must-haves" value={r.passed_filters} />
          <Stat label="Ranked" value={r.ranked_pool} />
          <Stat label="Shortlisted" value={r.top.length} />
        </div>
        <p className="mt-3 text-xs text-stone-500">
          {r.demo ? (
            <>
              Demo window {fmt(r.window.start)} → {fmt(r.window.trigger)} (real data from {fmt(r.demo.source_window.start)} →{" "}
              {fmt(r.demo.source_window.end)}, shifted {r.demo.shift_hours}h). 
            </>
          ) : (
            <>
              Window {fmt(r.window.start)} → {fmt(r.window.trigger)}.{" "}
            </>
          )}
          {r.window.note}. Scored by {r.model}. Run #{r.run_id}
          {r.dry_run ? " · dry run" : ""}.
        </p>
        {r.note && <p className="mt-2 text-sm font-medium text-amber-700">{r.note}</p>}
        {r.scoring_errors.length > 0 && (
          <p className="mt-2 text-sm text-amber-700">
            {r.scoring_errors.length} candidate{r.scoring_errors.length > 1 ? "s" : ""} could not be scored and are left out of
            the ranking.
          </p>
        )}
      </section>

      {r.top.length > 0 && (
        <section className="mt-6">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <h2 className="text-lg font-semibold">Top {r.top.length} for the screening round</h2>
              <p className="text-sm text-stone-500">Ranked against each other, not against a fixed bar.</p>
            </div>
            <InviteToScreening jobId={r.job_id} top={r.top} />
          </div>
          <div className="mt-3 space-y-3">
            {r.top.map((c) => (
              <CandidateCard key={c.candidate_id} c={c} invite={inviteBy.get(c.candidate_id)} />
            ))}
          </div>
        </section>
      )}

      {r.near_misses.length > 0 && (
        <section className="mt-8 rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="font-semibold">Near misses ({r.near_misses.length})</h2>
          <p className="text-sm text-stone-500">Failed a must-have. Not ranked or invited.</p>
          <ul className="mt-2 divide-y divide-stone-100 text-sm">
            {r.near_misses.map((n) => (
              <li key={n.candidate_id} className="flex flex-wrap gap-x-3 py-1.5">
                <span className="font-medium">{n.name ?? `Candidate ${n.candidate_id}`}</span>
                <span className="text-stone-500">{n.headline}</span>
                <span className="ml-auto text-amber-700">{n.failed_filters.join("; ")}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-stone-50 p-3">
      <div className="text-2xl font-semibold">{value}</div>
      <div className="text-xs text-stone-500">{label}</div>
    </div>
  );
}

function CandidateCard({ c, invite }: { c: Ranked; invite?: string }) {
  const [open, setOpen] = useState(false);
  const p = c.profile;
  const sr = p.skill_report;
  return (
    <article className="rounded-xl border border-stone-200 bg-white p-4">
      <div className="flex items-start gap-4">
        <div className="w-8 pt-1 text-center text-lg font-semibold text-stone-400">{c.rank}</div>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">{p.name ?? `Candidate ${c.candidate_id}`}</h3>
          <div className="text-sm text-stone-600">
            {p.headline} · {p.total_experience_yrs ?? "?"} yrs · {p.current_city ?? "—"}
            {p.open_to_relocate ? " (open to relocate)" : ""} · notice {p.notice_period ?? "—"}
          </div>
          {sr && (
            <div className="mt-1 text-xs text-stone-500">
              Must-haves listed: {sr.mandatory_matched}/{sr.mandatory_total}
              {sr.mandatory_missing.length > 0 && ` · missing ${sr.mandatory_missing.join(", ")}`}
            </div>
          )}
          <div className="mt-3 grid gap-3 text-sm md:grid-cols-2">
            <div>
              <div className="text-xs font-medium uppercase tracking-wide text-emerald-700">Strengths</div>
              <ul className="mt-1 list-disc pl-4">
                {c.strengths.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
            <div>
              <div className="text-xs font-medium uppercase tracking-wide text-amber-700">Concerns</div>
              <ul className="mt-1 list-disc pl-4">
                {c.concerns.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1 text-right">
          <div className="text-2xl font-semibold">
            {c.total.toFixed(1)}
            <span className="text-sm text-stone-400">/100</span>
          </div>
          {GROUPS.map((g) => {
            const pts = g.keys.reduce((a, k) => a + (c.breakdown[k]?.points ?? 0), 0);
            const max = g.keys.reduce((a, k) => a + (c.breakdown[k]?.max ?? 0), 0);
            return (
              <div key={g.label} className="text-xs text-stone-500">
                {g.label} {pts.toFixed(1)}/{max}
              </div>
            );
          })}
          {invite && (
            <span className="mt-1 rounded bg-stone-100 px-1.5 py-0.5 text-xs text-stone-600">
              invite: {invite === "dry_run" ? "not sent (dry run)" : invite}
            </span>
          )}
        </div>
      </div>
      <button onClick={() => setOpen(!open)} className="ml-12 mt-2 text-xs text-stone-500 hover:text-stone-900">
        {open ? "Hide score breakdown ▲" : "Score breakdown ▼"}
      </button>
      {open && (
        <table className="ml-12 mt-2 w-[calc(100%-3rem)] text-xs">
          <tbody>
            {GROUPS.flatMap((g) =>
              g.keys.map((k) => {
                const b = c.breakdown[k];
                return (
                  <tr key={k} className="border-t border-stone-100 align-top">
                    <td className="py-1 pr-3 text-stone-500">{g.label}</td>
                    <td className="py-1 pr-3 font-medium">{LABELS[k]}</td>
                    <td className="py-1 pr-3 tabular-nums">{b ? `${b.points.toFixed(1)}/${b.max}` : "—"}</td>
                    <td className="py-1 text-stone-600">{b?.reason || "—"}</td>
                  </tr>
                );
              }),
            )}
          </tbody>
        </table>
      )}
      {c.missing_criteria && c.missing_criteria.length > 0 && (
        <p className="ml-12 mt-1 text-xs text-amber-700">Not scored by the model: {c.missing_criteria.join(", ")}</p>
      )}
    </article>
  );
}

function JobPanel({ job, loading, error }: { job: JobDetail | null; loading: boolean; error: string | null }) {
  const [full, setFull] = useState(false);
  if (error) {
    return (
      <div className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        Job not found: {error}
      </div>
    );
  }
  if (!job) {
    return <div className="mt-6 text-sm text-stone-500">{loading ? "Loading job…" : null}</div>;
  }
  const must = job.skills.filter((k) => /\(must-have\)\s*$/i.test(k)).map((k) => k.replace(/\s*\(must-have\)\s*$/i, ""));
  const other = job.skills.filter((k) => !/\(must-have\)\s*$/i.test(k));
  const desc = job.description ?? "";
  const LIMIT = 500;
  const shown = full || desc.length <= LIMIT ? desc : desc.slice(0, LIMIT).replace(/\s+\S*$/, "") + "…";
  return (
    <section className="mt-6 rounded-xl border border-stone-200 bg-white p-5">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-xl font-semibold">{job.title}</h2>
        <span className="text-stone-600">{job.company}</span>
        <span className="text-sm text-stone-500">
          · job {job.id} · {job.status} · {job.applications_count} applications on Hirist
        </span>
      </div>
      <div className="mt-1 text-sm text-stone-600">
        {job.cities.join(", ") || "—"} · {job.work_mode ?? "—"} · {job.min_experience_yrs ?? "?"}–
        {job.max_experience_yrs ?? "?"} yrs
        {job.min_salary_lpa && job.max_salary_lpa ? ` · ${job.min_salary_lpa}–${job.max_salary_lpa} LPA` : ""}
        {job.functional_area ? ` · ${job.functional_area}` : ""}
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <div>
          <div className="text-xs font-medium uppercase tracking-wide text-stone-500">Must-have skills</div>
          <div className="mt-1 flex flex-wrap gap-1">
            {must.length ? must.map((k) => <Chip key={k} tone="must">{k}</Chip>) : <span className="text-xs text-stone-500">None listed</span>}
          </div>
        </div>
        <div>
          <div className="text-xs font-medium uppercase tracking-wide text-stone-500">Other skills</div>
          <div className="mt-1 flex flex-wrap gap-1">
            {other.length ? other.map((k) => <Chip key={k}>{k}</Chip>) : <span className="text-xs text-stone-500">None listed</span>}
          </div>
        </div>
      </div>

      <div className="mt-4">
        <div className="text-xs font-medium uppercase tracking-wide text-stone-500">Job description</div>
        <div className="mt-1 whitespace-pre-line text-sm leading-relaxed text-stone-800">{shown || "No description."}</div>
        {desc.length > LIMIT && (
          <button onClick={() => setFull(!full)} className="mt-2 text-xs text-stone-500 underline hover:text-stone-900">
            {full ? "Show less" : "Show full description"}
          </button>
        )}
      </div>
    </section>
  );
}

function Chip({ children, tone }: { children: React.ReactNode; tone?: "must" }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs ${
        tone === "must" ? "bg-emerald-100 text-emerald-800" : "bg-stone-100 text-stone-700"
      }`}
    >
      {children}
    </span>
  );
}

interface InviteResult {
  hiristId: number;
  name: string;
  status: "created" | "already_invited" | "failed";
  inviteUrl?: string;
  error?: string;
}

/** Sends the shortlisted candidates to the AI screening round (simulated invites, no email). */
function InviteToScreening({ jobId, top }: { jobId: number; top: Ranked[] }) {
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<InviteResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function invite() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/recruiter/jobs/${jobId}/invite`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          candidates: top.map((c) => ({ name: c.profile.name ?? `Candidate ${c.candidate_id}`, hiristId: c.candidate_id })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setResults(data.results);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const count = (k: InviteResult["status"]) => results?.filter((x) => x.status === k).length ?? 0;
  return (
    <div className="ml-auto flex flex-col items-end gap-1 text-right">
      <div className="flex gap-2">
        <button
          onClick={invite}
          disabled={busy || top.length === 0}
          className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          {busy ? "Creating screening rounds…" : `Invite top ${top.length} to AI screening →`}
        </button>
        <a href={`/recruiter/jobs/${jobId}`} className="rounded-md border border-stone-300 px-3 py-2 text-sm hover:bg-stone-50">
          Screening shortlist
        </a>
      </div>
      {busy && <span className="text-xs text-stone-500">The first invite designs the round from the JD; this can take a minute.</span>}
      {error && <span className="text-xs text-red-700">{error}</span>}
      {results && (
        <span className="text-xs text-stone-600">
          {count("created")} invited
          {count("already_invited") ? ` · ${count("already_invited")} already invited` : ""}
          {count("failed") ? ` · ${count("failed")} failed` : ""}. Invites appear in each candidate&apos;s Screening tab.
        </span>
      )}
    </div>
  );
}
