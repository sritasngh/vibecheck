"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ScreeningSession } from "@/lib/screening/types";
import { MODE_LABEL } from "@/lib/screening/types";

const REC_STYLE = {
  shortlist: "bg-emerald-600 text-white",
  maybe: "bg-amber-100 text-amber-900",
  reject: "bg-stone-200 text-stone-700",
} as const;

const mins = (a: string | null, b: string | null) =>
  a && b ? `${Math.round((Date.parse(b) - Date.parse(a)) / 60_000)} min` : "–";

function Card({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-6">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="font-semibold">{title}</h2>
        {right}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function ReviewApp({ reviewId }: { reviewId: string }) {
  const [s, setS] = useState<ScreeningSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [evaluating, setEvaluating] = useState(false);

  useEffect(() => {
    fetch(`/api/screening/review/${reviewId}`)
      .then(async (r) => (r.ok ? setS(await r.json()) : setError("Session not found")))
      .catch(() => setError("Failed to load"));
  }, [reviewId]);

  async function evaluate() {
    setEvaluating(true);
    setError(null);
    try {
      const r = await fetch(`/api/screening/review/${reviewId}/evaluate`, { method: "POST" });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error ?? "Evaluation failed");
      setS(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Evaluation failed");
    } finally {
      setEvaluating(false);
    }
  }

  if (!s) return <main className="mx-auto max-w-4xl px-6 py-24 text-center text-stone-500">{error ?? "Loading…"}</main>;

  const { plan, evaluation: ev } = s;
  const helpCats = s.help.reduce<Record<string, number>>((a, h) => ((a[h.category] = (a[h.category] ?? 0) + 1), a), {});

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-6 py-10">
      <div>
        <Link href="/screening" className="text-sm text-stone-500 hover:underline">
          ← All sessions
        </Link>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">{s.candidate.name}</h1>
        <p className="mt-1 text-stone-600">
          {plan.job.title} · {plan.job.company ?? "?"} · <b>{MODE_LABEL[plan.mode]}</b> · status <b>{s.status}</b>
        </p>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-stone-100 px-3 py-1">Session time: {mins(s.startedAt, s.completedAt ?? s.submission?.at ?? null)}</span>
          {plan.mode !== "interview" && (
            <span className="rounded-full bg-stone-100 px-3 py-1">Work time: {mins(s.workStartedAt, s.submission?.at ?? null)} / {plan.durationMin} min</span>
          )}
          <span className="rounded-full bg-stone-100 px-3 py-1">
            Help requests: {s.help.length}
            {s.help.length ? ` (${Object.entries(helpCats).map(([k, v]) => `${k} ${v}`).join(", ")})` : ""}
          </span>
          {s.submission?.late && <span className="rounded-full bg-red-100 px-3 py-1 text-red-800">Submitted late</span>}
          {s.submission?.autoSubmitted && <span className="rounded-full bg-amber-100 px-3 py-1 text-amber-900">Auto-submitted at timeout</span>}
        </div>
      </div>

      <Card
        title="AI evaluation"
        right={
          <button
            type="button"
            onClick={evaluate}
            disabled={evaluating}
            className="rounded-full bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {evaluating ? "Evaluating… (~45s)" : ev ? "Re-evaluate" : "Evaluate"}
          </button>
        }
      >
        {error && <p className="mb-3 text-sm text-red-700">{error}</p>}
        {!ev ? (
          <p className="text-sm text-stone-500">Not evaluated yet. Run it once the candidate has finished.</p>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-4xl font-semibold">{ev.overall}</span>
              <span className="text-stone-400">/ 100</span>
              <span className={`rounded-full px-3 py-1 text-sm font-semibold ${REC_STYLE[ev.recommendation]}`}>{ev.recommendation}</span>
              {ev.confidence && <span className="rounded-full bg-stone-100 px-3 py-1 text-sm">confidence: {ev.confidence}</span>}
              <span className="rounded-full bg-stone-100 px-3 py-1 text-sm">help dependence: {ev.help_dependence}</span>
            </div>
            {ev.recommendationReason && <p className="text-sm text-stone-500">Why: {ev.recommendationReason}</p>}
            {ev.blend && (
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-full bg-indigo-50 px-3 py-1 text-indigo-900">
                  Thinking rubric {ev.blend.rubric.score} × {ev.blend.rubric.weight}%
                </span>
                {ev.blend.code && (
                  <span className="rounded-full bg-indigo-50 px-3 py-1 text-indigo-900">
                    Code {ev.blend.code.score} × {ev.blend.code.weight}%
                  </span>
                )}
                {ev.blend.followups && (
                  <span className="rounded-full bg-indigo-50 px-3 py-1 text-indigo-900">
                    Follow-up answers {ev.blend.followups.score} × {ev.blend.followups.weight}%
                  </span>
                )}
              </div>
            )}
            <p className="text-stone-800">{ev.headline}</p>
            {ev.red_flags && ev.red_flags.length > 0 && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">
                <b>Red flags:</b>
                <ul className="mt-1 list-disc pl-5">
                  {ev.red_flags.map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              </div>
            )}
            {ev.signals && (
              <div className="flex flex-wrap gap-2 text-xs text-stone-600">
                <span className="rounded-full bg-stone-100 px-2.5 py-1">answers {ev.signals.answers - ev.signals.noAnswers}/{ev.signals.answers}</span>
                <span className={`rounded-full px-2.5 py-1 ${ev.signals.noAnswers ? "bg-amber-100 text-amber-900" : "bg-stone-100"}`}>
                  silent / skipped: {ev.signals.noAnswers}
                </span>
                <span className="rounded-full bg-stone-100 px-2.5 py-1">median start: {ev.signals.medianLatencySec ?? "–"}s</span>
                <span className={`rounded-full px-2.5 py-1 ${ev.signals.slowStarts >= 2 ? "bg-amber-100 text-amber-900" : "bg-stone-100"}`}>
                  slow starts (&gt;8s): {ev.signals.slowStarts}
                </span>
                <span className="rounded-full bg-stone-100 px-2.5 py-1">typed: {ev.signals.typedAnswers}</span>
                <span className="rounded-full bg-stone-100 px-2.5 py-1">
                  help: {ev.signals.helpTotal} ({ev.signals.helpSolutionRequests} asked for the solution)
                </span>
              </div>
            )}
            <table className="w-full text-sm">
              <tbody>
                {ev.rubric.map((r, i) =>
                  r.assessed === false ? (
                    <tr key={i} className="border-t border-stone-100 align-top text-stone-400">
                      <td className="py-2 pr-3 font-medium">
                        {r.criterion} <span className="font-normal line-through">{r.weight}%</span>
                      </td>
                      <td className="w-16 py-2 pr-3 text-xs">not assessed</td>
                      <td className="py-2 italic">{r.evidence}</td>
                    </tr>
                  ) : (
                    <tr key={i} className="border-t border-stone-100 align-top">
                      <td className="py-2 pr-3 font-medium">
                        {r.criterion} <span className="font-normal text-stone-400">{r.weight}%</span>
                      </td>
                      <td className="w-16 py-2 pr-3 font-semibold">{r.score}/10</td>
                      <td className="py-2 text-stone-600">{r.evidence}</td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
            {ev.code && (
              <div>
                <h3 className="text-sm font-semibold">
                  Code review: {ev.code.overall}/100{" "}
                  <span className="font-normal text-stone-400">
                    ({ev.code.source === "archive" ? "read from the uploaded files" : "from the public repo digest only"})
                  </span>
                </h3>
                <p className="mt-1 text-sm text-stone-600">{ev.code.summary}</p>
                <table className="mt-2 w-full text-sm">
                  <tbody>
                    {ev.code.params.map((p) => (
                      <tr key={p.key} className="border-t border-stone-100 align-top">
                        <td className="py-2 pr-3 font-medium">
                          {p.label} <span className="font-normal text-stone-400">{p.weight}%</span>
                        </td>
                        <td className="w-16 py-2 pr-3 font-semibold">{p.score}/10</td>
                        <td className="py-2 text-stone-600">{p.evidence}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {ev.followups && (
              <div>
                <h3 className="text-sm font-semibold">Follow-up answers: {ev.followups.overall}/100</h3>
                <ol className="mt-2 space-y-3 text-sm">
                  {ev.followups.turns.map((t, i) => (
                    <li key={i} className="rounded-xl border border-stone-100 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <p className="font-medium">
                          Q{i + 1}
                          {t.kind ? <span className="font-normal text-stone-400"> · {t.kind}</span> : null}: {t.question}
                        </p>
                        <span className="shrink-0 font-semibold">{t.score}/10</span>
                      </div>
                      <p className="mt-1 text-stone-600">{t.noAnswer ? <i>No answer</i> : t.answer}</p>
                      <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                        {t.scores.map((x) => (
                          <span key={x.key} className="rounded-full bg-stone-100 px-2 py-0.5">
                            {x.label} {x.score}
                          </span>
                        ))}
                      </div>
                      <p className="mt-1 text-xs text-stone-500">{t.verdict}</p>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <h3 className="text-sm font-semibold text-emerald-800">Strengths</h3>
                <ul className="mt-1 list-disc pl-5 text-sm text-stone-700">{ev.strengths.map((x, i) => <li key={i}>{x}</li>)}</ul>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-red-800">Concerns</h3>
                <ul className="mt-1 list-disc pl-5 text-sm text-stone-700">{ev.concerns.map((x, i) => <li key={i}>{x}</li>)}</ul>
              </div>
            </div>
            <p className="text-sm">
              <b>AI collaboration:</b> {ev.ai_collaboration}
            </p>
            <p className="text-sm">
              <b>Ownership check (voice):</b> {ev.ownership_check}
            </p>
          </div>
        )}
      </Card>

      <Card title="Voice introduction">
        <p className="whitespace-pre-line text-sm text-stone-700">{s.intro?.transcript ?? "Not recorded yet."}</p>
        {s.intro && <p className="mt-2 text-xs text-stone-400">{s.intro.inputMode === "voice" ? `spoken · ${s.intro.sec ?? "?"}s` : "typed"}</p>}
      </Card>

      {plan.challenge && (
        <Card title={`Challenge: ${plan.challenge.title}`}>
          <p className="whitespace-pre-line text-sm text-stone-600">{plan.challenge.scenario}</p>
          <ol className="mt-3 list-decimal pl-5 text-sm text-stone-600">
            {plan.challenge.tasks.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ol>
        </Card>
      )}

      {plan.challenge && (
        <Card title="Submission">
          {!s.submission ? (
            <p className="text-sm text-stone-500">Nothing submitted yet.</p>
          ) : (
            <dl className="space-y-3 text-sm">
              {plan.challenge.deliverables.map((d) => {
                const v = s.submission!.fields[d.key];
                return (
                  <div key={d.key}>
                    <dt className="font-medium">{d.label}</dt>
                    <dd className="mt-0.5 whitespace-pre-line break-words text-stone-700">
                      {!v ? (
                        <span className="text-stone-400">–</span>
                      ) : /^https?:\/\//.test(v.trim()) ? (
                        <a href={v.trim()} target="_blank" rel="noreferrer noopener" className="text-indigo-700 underline">
                          {v.trim()}
                        </a>
                      ) : (
                        v
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          )}
        </Card>
      )}

      {plan.mode !== "interview" && (
        <Card title={`Help assistant log (${s.help.length})`}>
          {s.help.length === 0 ? (
            <p className="text-sm text-stone-500">No help requested.</p>
          ) : (
            <ol className="space-y-3 text-sm">
              {s.help.map((h, i) => (
                <li key={i} className="rounded-xl bg-stone-50 p-3">
                  <div className="text-xs text-stone-400">
                    {new Date(h.at).toLocaleTimeString()} · {h.category}
                    {h.refused ? " · refused" : ""}
                  </div>
                  <div className="mt-1 font-medium">{h.question}</div>
                  <div className="mt-1 text-stone-600">{h.reply}</div>
                </li>
              ))}
            </ol>
          )}
        </Card>
      )}

      <Card title={plan.mode === "interview" ? "Voice interview" : "Voice follow-up"}>
        {s.followup.length === 0 ? (
          <p className="text-sm text-stone-500">Not started.</p>
        ) : (
          <ol className="space-y-4 text-sm">
            {s.followup.map((t, i) => (
              <li key={i}>
                <div className="font-medium">
                  Q{i + 1}.{" "}
                  {t.kind && (
                    <span
                      className={`mr-1 rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                        t.kind === "counter" || t.kind === "constraint_change" ? "bg-violet-100 text-violet-800" : "bg-stone-100 text-stone-600"
                      }`}
                    >
                      {t.kind.replace("_", " ")}
                    </span>
                  )}
                  {t.question}
                </div>
                <div className="mt-1 whitespace-pre-line text-stone-700">{t.answer ?? <span className="text-stone-400">awaiting answer</span>}</div>
                {t.answer && (
                  <div className={`mt-0.5 text-xs ${t.noAnswer ? "font-medium text-amber-700" : "text-stone-400"}`}>
                    {t.noAnswer
                      ? `silent for ${t.latencySec ?? "?"}s: moved on`
                      : `${t.inputMode === "voice" ? `spoken · ${t.answerSec ?? "?"}s` : "typed"}${t.latencySec != null ? ` · started after ${t.latencySec}s` : ""}`}
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </Card>

      <Card title="How this round was designed">
        <p className="text-sm text-stone-600">
          <b>Why {MODE_LABEL[plan.mode].toLowerCase()}:</b> {plan.mode_reason}
        </p>
        <h3 className="mt-4 text-sm font-semibold">Rubric (fixed weights, hidden from candidate)</h3>
        <ul className="mt-1 space-y-1 text-sm text-stone-600">
          {plan.rubric.map((r, i) => (
            <li key={i}>
              <b>
                {r.criterion} ({r.weight}%)
              </b>
              : {r.look_for}
            </li>
          ))}
        </ul>
      </Card>
    </main>
  );
}
