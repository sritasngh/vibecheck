"use client";

import { useState } from "react";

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

function Table({ rows, head }: { rows: [string, string][]; head: [string, string] }) {
  return (
    <table className="mt-2 w-full text-sm">
      <thead>
        <tr className="text-left text-stone-500">
          <th className="w-1/3 pb-1 pr-3 font-medium">{head[0]}</th>
          <th className="pb-1 font-medium">{head[1]}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([a, b]) => (
          <tr key={a} className="border-t border-stone-100 align-top">
            <td className="py-1.5 pr-3 font-medium">{a}</td>
            <td className="py-1.5 text-stone-700">{b}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** "About" button and panel: the follow-up counter-question matrix. Recruiter-facing only. */
export function AboutMatrix() {
  const [open, setOpen] = useState(false);
  return (
    <div className="contents">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="rounded-full border border-stone-300 px-3 py-1 text-sm text-stone-700 hover:border-stone-500"
      >
        {open ? "Close" : "About"}
      </button>
      {open && (
        <section className="mt-4 w-full basis-full rounded-2xl border border-stone-200 bg-white p-6">
          <div className="rounded-xl border border-amber-300 bg-amber-100 px-4 py-3 text-sm font-medium text-amber-900">
            Visible to recruiters only. Do not share this matrix with candidates.
          </div>
          <h2 className="mt-5 text-lg font-semibold">Follow-up counter-question matrix</h2>

          <h3 className="mt-4 text-sm font-semibold">1. What to challenge</h3>
          <p className="text-sm text-stone-500">Pick from the candidate&apos;s submission.</p>
          <Table rows={CHALLENGE_AREAS} head={["Area", "What to probe"]} />

          <h3 className="mt-5 text-sm font-semibold">2. How to score each answer (0–10 each)</h3>
          <Table rows={SCORING} head={["Parameter", "What a good answer shows"]} />

          <h3 className="mt-5 text-sm font-semibold">3. Checks across the whole round</h3>
          <Table rows={CHECKS} head={["Check", "What to look for"]} />
        </section>
      )}
    </div>
  );
}
