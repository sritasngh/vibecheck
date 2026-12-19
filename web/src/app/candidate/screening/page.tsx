"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { InboxItem } from "@/lib/screening/types";
import { MODE_LABEL } from "@/lib/screening/types";

const STATUS: Record<InboxItem["status"], { label: string; cls: string; cta: string }> = {
  invited: { label: "New", cls: "bg-indigo-600 text-white", cta: "Start screening round" },
  intro: { label: "In progress", cls: "bg-amber-100 text-amber-900", cta: "Continue round" },
  work: { label: "In progress", cls: "bg-amber-100 text-amber-900", cta: "Continue round" },
  followup: { label: "In progress", cls: "bg-amber-100 text-amber-900", cta: "Continue round" },
  completed: { label: "Submitted", cls: "bg-emerald-100 text-emerald-800", cta: "View" },
};

const WHAT_YOU_DO: Record<InboxItem["mode"], string> = {
  build: "build a small, working prototype from a real problem in this role. Use any AI tools you like (Claude Code, Codex, Cursor…)",
  design: "work through a design challenge from this role: flows and a clickable prototype. Any AI tools are welcome",
  case: "work through a short written case from this role: framing, priorities and a plan. Any AI tools are welcome",
  interview: "have a short voice conversation with our AI interviewer about your experience",
};

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default function CandidateScreening() {
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await fetch("/api/screening/inbox");
      const data = await r.json();
      if (!r.ok) throw new Error(data.error ?? "Failed to load");
      setItems(data);
      setOpen((cur) => cur ?? data[0]?.id ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  const selected = items?.find((i) => i.id === open) ?? null;

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
      <h1 className="text-3xl font-semibold tracking-tight">Screening</h1>
      <div className="flex items-baseline justify-between gap-4">
        <p className="mt-1 text-stone-600">Companies that shortlisted you. Each one has a screening round waiting.</p>
        <button type="button" onClick={() => void load()} className="text-sm text-stone-500 hover:underline">
          Refresh
        </button>
      </div>

      {error && <p className="mt-3 text-sm text-red-700">{error}</p>}

      {!items && !error && <p className="mt-8 text-stone-400">Loading…</p>}

      {items && items.length === 0 && (
        <div className="mt-8 rounded-2xl border border-dashed border-stone-300 p-10 text-center text-stone-500">
          No screening rounds yet. Once a company shortlists you, it shows up here.
        </div>
      )}

      {items && items.length > 0 && (
        <div className="mt-8 grid overflow-hidden rounded-2xl border border-stone-200 bg-white md:grid-cols-[320px_1fr]">
          <ul className="max-h-[70vh] overflow-y-auto border-b border-stone-200 md:border-b-0 md:border-r">
            {items.map((i) => (
              <li key={i.id}>
                <button
                  type="button"
                  onClick={() => setOpen(i.id)}
                  className={`w-full px-4 py-3 text-left transition ${open === i.id ? "bg-stone-100" : "hover:bg-stone-50"}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`truncate text-sm ${i.status === "invited" ? "font-semibold" : "font-medium text-stone-700"}`}>
                      {i.job.company ?? "Hiring team"}
                    </span>
                    <span className="shrink-0 text-xs text-stone-400">{when(i.createdAt)}</span>
                  </div>
                  <div className="mt-0.5 truncate text-sm text-stone-800">You&apos;re shortlisted: {i.job.title}</div>
                  <span className={`mt-1.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS[i.status].cls}`}>
                    {STATUS[i.status].label}
                  </span>
                </button>
              </li>
            ))}
          </ul>

          {selected && (
            <article className="p-8">
              <div className="text-xs text-stone-400">
                From: <b className="font-medium text-stone-600">{selected.job.company ?? "Hiring"} talent team via vibecheck</b> ·{" "}
                {when(selected.createdAt)}
              </div>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight">
                🎉 You&apos;re shortlisted for {selected.job.title}
              </h2>

              <div className="mt-6 max-w-2xl space-y-4 text-[15px] leading-relaxed text-stone-700">
                <p>Hi {selected.candidateName.split(" ")[0]},</p>
                <p>
                  Good news: the {selected.job.company ?? "hiring"} team reviewed your application and you&apos;re through to the next
                  step. Instead of a resume screen, we&apos;d like to see how you actually work.
                </p>
                <div className="rounded-xl bg-stone-50 p-5">
                  <div className="text-sm font-semibold text-stone-900">
                    {MODE_LABEL[selected.mode]} · {selected.durationMin} minutes
                  </div>
                  <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm">
                    <li>Say hello to our AI interviewer (voice, about a minute)</li>
                    <li>You&apos;ll {WHAT_YOU_DO[selected.mode]}</li>
                    {selected.mode !== "interview" && <li>Talk us through your choices in a short voice follow-up</li>}
                  </ol>
                  <p className="mt-3 text-sm text-stone-500">
                    Find a quiet spot, use Chrome, and allow your microphone. The timer starts when you press Start.
                  </p>
                </div>
                <p className="text-sm text-stone-500">About the role: {selected.roleSummary}</p>
              </div>

              <div className="mt-8">
                {selected.status === "completed" ? (
                  <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-5 py-2.5 text-sm font-medium text-emerald-800">
                    ✓ Submitted. The team will get back to you.
                  </span>
                ) : (
                  <Link
                    href={`/screen/${selected.id}`}
                    className="inline-flex items-center gap-2 rounded-full bg-stone-900 px-6 py-3 font-semibold text-white shadow hover:bg-stone-700"
                  >
                    {STATUS[selected.status].cta} →
                  </Link>
                )}
              </div>
            </article>
          )}
        </div>
      )}
    </main>
  );
}
