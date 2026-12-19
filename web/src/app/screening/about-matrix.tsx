"use client";

import { useEffect, useState } from "react";

const CHALLENGE_AREAS: [string, string][] = [
  ["Problem framing", "How they scoped it, what they left out, and why"],
  ["Key decisions", "One concrete choice and the alternatives they rejected"],
  ["Correctness and edge cases", "Inputs, states or timing that would break the solution"],
  ["Failure handling", "What happens when a dependency, network call or input fails"],
  ["Scale and performance", "What breaks first at 10x or 100x the load or data"],
  ["Security and trust", "Who can do what, and which inputs are trusted"],
  ["Testing", "What the tests cover and which failure they would miss"],
  ["Constraint change", "How the design changes with less time, budget or a new rule"],
  ["AI usage", "What they delegated, where the AI was wrong, how they verified it"],
  ["Reflection", "What they're least sure about, what they'd redo"],
];

const SCORING: [string, string][] = [
  ["Relevance", "Answers what was asked rather than restating or drifting"],
  ["Accuracy", "Technically correct"],
  ["Depth", "Specific reasons, trade-offs and examples, not generic phrases"],
  ["Ownership", "Consistent with their own work, at a level only the author would know"],
  ["Handling pushback", "Good: defends the choice with reasons, or changes their mind and says why. Bad: bluffs, ignores the challenge, or gives in without a reason"],
];

const CHECKS: [string, string][] = [
  ["Consistency", "No contradictions with the submission or earlier answers"],
  ["Coverage", "Every rubric area probed at least once"],
  ["Counter count", "At least two counter-questions in the round, no more than two on the same point"],
  ["Premise check", "Reward a candidate who corrects a wrong assumption in a question"],
  ["Silence pattern", "Repeated silences or slow starts on factual questions are a signal"],
  ["Calibration", "An honest \u201cI don't know\u201d beats a confident wrong answer"],
  ["Fairness", "Judge substance only; ignore accent, grammar, name and background"],
];

const SECTIONS = [
  { n: "01", title: "What to challenge", note: "Picked from the candidate's own submission", rows: CHALLENGE_AREAS },
  { n: "02", title: "How each answer is scored", note: "0–10 on each parameter", rows: SCORING },
  { n: "03", title: "Checks across the whole round", note: "Applied to the round as a whole", rows: CHECKS },
];

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="mt-4 divide-y divide-stone-200 border-y border-stone-200">
      {rows.map(([a, b]) => (
        <div key={a} className="grid gap-1 py-3 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4">
          <dt className="text-sm font-medium text-ink">{a}</dt>
          <dd className="text-sm leading-relaxed text-stone-600">{b}</dd>
        </div>
      ))}
    </dl>
  );
}

/** "About" button and side panel: the follow-up counter-question matrix. Recruiter-facing only. */
export function AboutMatrix() {
  const [open, setOpen] = useState(false);

  // Esc closes; the page behind doesn't scroll while the panel is open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={open}
        aria-controls="about-matrix"
        className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 px-3 py-1 text-sm text-stone-600 transition hover:border-ink hover:text-ink"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5M12 8h.01" />
        </svg>
        About
      </button>

      {/* Backdrop + panel stay mounted so they can animate in and out. */}
      <div
        onClick={() => setOpen(false)}
        aria-hidden
        className={`fixed inset-0 z-40 bg-black/30 backdrop-blur-[2px] transition-opacity duration-300 ${open ? "opacity-100" : "pointer-events-none opacity-0"}`}
      />
      <aside
        id="about-matrix"
        role="dialog"
        aria-modal="true"
        aria-label="Follow-up counter-question matrix"
        inert={!open}
        className={`fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col border-l border-stone-200 bg-paper shadow-2xl transition-transform duration-300 ease-[cubic-bezier(0.2,0.7,0.2,1)] ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <header className="flex items-start justify-between gap-4 border-b border-stone-200 px-7 pb-5 pt-6">
          <div>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.16em] text-amber-700">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              Recruiters only · don&apos;t share with candidates
            </span>
            <h2 className="mt-3 font-display text-3xl leading-tight text-ink">How the interviewer challenges and scores</h2>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close"
            className="-mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-stone-500 transition hover:bg-stone-100 hover:text-ink"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        <div className="flex-1 space-y-10 overflow-y-auto px-7 py-7">
          {SECTIONS.map((s) => (
            <section key={s.n}>
              <div className="flex items-baseline gap-3">
                <span className="font-mono text-xs text-stone-400">{s.n}</span>
                <h3 className="text-base font-medium tracking-tight text-ink">{s.title}</h3>
              </div>
              <p className="mt-1 pl-8 text-xs text-stone-500">{s.note}</p>
              <Rows rows={s.rows} />
            </section>
          ))}
        </div>

        <footer className="border-t border-stone-200 px-7 py-4 text-xs text-stone-400">Press Esc or click outside to close</footer>
      </aside>
    </>
  );
}
