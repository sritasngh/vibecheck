"use client";

import { useEffect, useState } from "react";
import type { RankedJob } from "@/lib/matching/types";
import type { CandidateInput } from "@/lib/profile/types";
import { pdfFileName, resumePdf, type Contact } from "@/lib/tailor/pdf";
import type { TailorResult } from "@/lib/tailor/types";

const CONTACT_KEY = "vibecheck.contact";
const APPS_KEY = "vibecheck.applications";

export interface Application {
  jobId: number;
  title: string;
  company: string | null;
  appliedAt: string;
  score: number | null;
}

export function loadApplications(): Application[] {
  try {
    return JSON.parse(localStorage.getItem(APPS_KEY) ?? "[]");
  } catch {
    return [];
  }
}

/** Record a job as applied (stored in this browser only) and return the updated list. */
export function recordApplication(r: RankedJob): Application[] {
  const apps = loadApplications().filter((a) => a.jobId !== r.job.id);
  apps.unshift({
    jobId: r.job.id,
    title: r.job.title,
    company: r.job.company,
    appliedAt: new Date().toISOString(),
    score: r.evaluation?.global_score ?? null,
  });
  localStorage.setItem(APPS_KEY, JSON.stringify(apps));
  return apps;
}

type State = { status: "idle" | "loading" | "done" | "error"; result?: TailorResult; error?: string };

export function TailorPanel({
  profile,
  jobs,
  onClose,
  onApplied,
}: {
  profile: CandidateInput;
  jobs: RankedJob[];
  onClose: () => void;
  onApplied: (apps: Application[]) => void;
}) {
  const [contact, setContact] = useState<Contact>({ email: "", phone: "", link: "", city: profile.current_city ?? "" });
  const [states, setStates] = useState<Record<number, State>>({});
  const [applied, setApplied] = useState<Set<number>>(new Set());

  // Contact details live only in this browser; they are never sent to the server or the AI.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(CONTACT_KEY) ?? "null");
      if (saved) setContact((c) => ({ ...c, ...saved }));
    } catch {}
    setApplied(new Set(loadApplications().map((a) => a.jobId)));
  }, []);
  useEffect(() => {
    localStorage.setItem(CONTACT_KEY, JSON.stringify(contact));
  }, [contact]);

  // Tailor every selected job, two at a time.
  useEffect(() => {
    let cancelled = false;
    const queue = jobs.map((j) => j);
    async function worker() {
      while (queue.length && !cancelled) {
        const r = queue.shift()!;
        setStates((s) => ({ ...s, [r.job.id]: { status: "loading" } }));
        try {
          const res = await fetch("/api/tailor", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              profile,
              jobId: r.job.id,
              resumeFocus: r.evaluation?.resume_focus,
              gaps: r.evaluation?.gaps.map((g) => g.gap),
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error ?? "Tailoring failed");
          if (!cancelled) setStates((s) => ({ ...s, [r.job.id]: { status: "done", result: data } }));
        } catch (e) {
          if (!cancelled)
            setStates((s) => ({ ...s, [r.job.id]: { status: "error", error: e instanceof Error ? e.message : String(e) } }));
        }
      }
    }
    worker();
    worker();
    return () => {
      cancelled = true;
    };
  }, [jobs, profile]);

  function download(result: TailorResult) {
    resumePdf(profile.name, contact, result.resume).save(pdfFileName(profile.name, result.jobTitle));
  }

  function apply(r: RankedJob) {
    const apps = recordApplication(r);
    setApplied(new Set(apps.map((a) => a.jobId)));
    onApplied(apps);
  }

  const input = "rounded-md border border-stone-300 px-2 py-1 text-sm";
  return (
    <section className="mt-6 rounded-xl border border-emerald-300 bg-white p-5">
      <div className="flex items-center">
        <h2 className="text-lg font-semibold">Tailored resumes · {jobs.length} job{jobs.length === 1 ? "" : "s"}</h2>
        <button onClick={onClose} className="ml-auto text-sm text-stone-500 hover:text-stone-900">
          Close
        </button>
      </div>
      <p className="mt-1 text-sm text-stone-600">
        Rewritten from your own resume for each job. A fact check removes any skill, employer or number that isn&apos;t in your
        original. Nothing is submitted until you approve.
      </p>

      <div className="mt-4 grid gap-2 sm:grid-cols-4">
        <input className={input} placeholder="Email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} />
        <input className={input} placeholder="Phone" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} />
        <input className={input} placeholder="LinkedIn / GitHub" value={contact.link} onChange={(e) => setContact({ ...contact, link: e.target.value })} />
        <input className={input} placeholder="City" value={contact.city} onChange={(e) => setContact({ ...contact, city: e.target.value })} />
      </div>
      <p className="mt-1 text-xs text-stone-500">Contact details stay in your browser. They go on the PDF, never to our server or the AI.</p>

      <div className="mt-4 space-y-4">
        {jobs.map((r) => {
          const st = states[r.job.id] ?? { status: "idle" };
          const res = st.result;
          const fc = res?.factCheck;
          const fixes = fc ? fc.removedSkills.length + fc.flaggedBullets.length + fc.removedRoles.length : 0;
          return (
            <article key={r.job.id} className="rounded-lg border border-stone-200 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">{r.job.title}</h3>
                <span className="text-sm text-stone-500">{r.job.company}</span>
                {st.status === "loading" && <span className="text-xs text-stone-500">Tailoring…</span>}
                {st.status === "error" && <span className="text-xs text-red-700">{st.error}</span>}
                {res && (
                  <span className={`rounded px-1.5 py-0.5 text-xs ${fixes ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"}`}>
                    {fixes ? `Fact check removed ${fixes} unsupported item${fixes === 1 ? "" : "s"}` : "✓ Every fact traced to your resume"}
                  </span>
                )}
                <div className="ml-auto flex gap-2">
                  <button
                    disabled={!res}
                    onClick={() => res && download(res)}
                    className="rounded-md border border-stone-300 px-3 py-1 text-sm hover:border-stone-500 disabled:opacity-40"
                  >
                    Download PDF
                  </button>
                  <button
                    disabled={!res || applied.has(r.job.id)}
                    onClick={() => apply(r)}
                    className="rounded-md bg-emerald-600 px-3 py-1 text-sm font-medium text-white disabled:opacity-50"
                  >
                    {applied.has(r.job.id) ? "Applied ✓" : "Approve & apply"}
                  </button>
                </div>
              </div>
              {res && (
                <div className="mt-3 grid gap-4 text-sm lg:grid-cols-3">
                  <div className="lg:col-span-2">
                    <div className="font-medium">{res.resume.headline}</div>
                    <p className="mt-1 text-stone-700">{res.resume.summary}</p>
                    {res.resume.experience.slice(0, 1).map((e) => (
                      <div key={e.company + e.designation} className="mt-2">
                        <div className="text-xs font-medium text-stone-600">
                          {e.designation} — {e.company} · {e.period}
                        </div>
                        <ul className="mt-1 list-disc pl-5 text-xs text-stone-700">
                          {e.bullets.map((b) => (
                            <li key={b}>{b}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                  <div className="space-y-2 text-xs">
                    <div>
                      <div className="font-medium text-emerald-800">Now covers</div>
                      <div className="text-stone-600">{res.resume.keywords_covered.join(", ") || "—"}</div>
                    </div>
                    <div>
                      <div className="font-medium text-amber-800">Honestly missing (not added)</div>
                      <div className="text-stone-600">{res.resume.keywords_missing.join(", ") || "—"}</div>
                    </div>
                    {fc && fixes > 0 && (
                      <div className="text-amber-800">
                        {fc.removedSkills.length > 0 && <div>Removed skills: {fc.removedSkills.join(", ")}</div>}
                        {fc.removedRoles.length > 0 && <div>Removed roles: {fc.removedRoles.join(", ")}</div>}
                        {fc.flaggedBullets.map((b) => (
                          <div key={b.bullet}>Dropped bullet ({b.reason})</div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
      <p className="mt-4 text-xs text-stone-500">
        Demo note: Hirist&apos;s data API is read-only, so &quot;apply&quot; is recorded here rather than sent to hirist.com.
      </p>
    </section>
  );
}
