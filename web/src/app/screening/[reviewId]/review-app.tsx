"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Evaluation, ScreeningSession } from "@/lib/screening/types";
import { MODE_LABEL } from "@/lib/screening/types";

const VERDICT = {
  shortlist: { label: "Shortlist", pill: "bg-emerald-600 text-white", dot: "bg-emerald-500" },
  maybe: { label: "Maybe", pill: "bg-amber-100 text-amber-900", dot: "bg-amber-500" },
  reject: { label: "Reject", pill: "bg-stone-200 text-stone-700", dot: "bg-red-500" },
} as const;

const mins = (a: string | null, b: string | null) =>
  a && b ? `${Math.round((Date.parse(b) - Date.parse(a)) / 60_000)} min` : "–";

/** Colour by strength: the only colour on the page besides the verdict. */
const tone = (score10: number) => (score10 >= 7 ? "bg-emerald-500" : score10 >= 5 ? "bg-amber-500" : "bg-red-500");

function Bar({ value, max = 10, muted = false }: { value: number; max?: number; muted?: boolean }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="h-1 w-full overflow-hidden rounded-full bg-stone-200">
      <div className={`h-full rounded-full ${muted ? "bg-stone-300" : tone((value / max) * 10)}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Editorial section: small label on the left, content on the right. */
function Section({ label, aside, children }: { label: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="grid gap-4 border-t border-stone-200 py-9 md:grid-cols-[168px_minmax(0,1fr)] md:gap-10">
      <div>
        <h2 className="font-mono text-[11px] uppercase tracking-[0.16em] text-stone-500">{label}</h2>
        {aside && <div className="mt-2 text-xs leading-relaxed text-stone-400">{aside}</div>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

function Stat({ label, value, warn = false }: { label: string; value: React.ReactNode; warn?: boolean }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wide text-stone-400">{label}</div>
      <div className={`mt-1 font-mono text-lg ${warn ? "text-amber-700" : "text-ink"}`}>{value}</div>
    </div>
  );
}

/** One scored line: label + weight, bar + score, evidence underneath. */
function ScoreRow({ label, weight, score, evidence, off = false }: { label: string; weight: number; score: number; evidence: string; off?: boolean }) {
  return (
    <li className={`grid gap-x-6 gap-y-2 py-4 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] ${off ? "opacity-55" : ""}`}>
      <div>
        <div className="flex items-baseline justify-between gap-3">
          <span className="font-medium">{label}</span>
          <span className={`font-mono text-sm ${off ? "text-stone-400" : ""}`}>{off ? "n/a" : `${score}/10`}</span>
        </div>
        <div className="mt-2 flex items-center gap-3">
          <Bar value={off ? 0 : score} muted={off} />
          <span className={`shrink-0 font-mono text-[11px] text-stone-400 ${off ? "line-through" : ""}`}>{weight}%</span>
        </div>
      </div>
      <p className={`text-sm leading-relaxed text-stone-600 ${off ? "italic" : ""}`}>{evidence}</p>
    </li>
  );
}

function Composition({ blend }: { blend: NonNullable<Evaluation["blend"]> }) {
  const parts = [
    { label: "Thinking rubric", ...blend.rubric },
    ...(blend.code ? [{ label: "Code", ...blend.code }] : []),
    ...(blend.followups ? [{ label: "Follow-up answers", ...blend.followups }] : []),
  ].filter((p) => p.weight > 0);
  return (
    <div className="grid gap-5 sm:grid-cols-3">
      {parts.map((p) => (
        <div key={p.label}>
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-stone-600">{p.label}</span>
            <span className="font-mono">{p.score}</span>
          </div>
          <div className="mt-2">
            <Bar value={p.score} max={100} />
          </div>
          <div className="mt-1.5 font-mono text-[11px] text-stone-400">weight {p.weight}%</div>
        </div>
      ))}
    </div>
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
  const v = ev ? VERDICT[ev.recommendation] : null;
  const turnScores = ev?.followups?.turns ?? [];

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 pb-20 pt-10">
      {/* ------------------------------------------------------------ header */}
      <Link href="/screening" className="text-sm text-stone-500 transition hover:text-ink">
        ← All sessions
      </Link>
      <header className="mt-6 grid gap-8 pb-10 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
        <div className="min-w-0">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-stone-500">
            {MODE_LABEL[plan.mode]} · {plan.job.company ?? "Hirist"}
            {s.demo?.kind === "sample" && " · sample candidate"}
          </p>
          <h1 className="mt-3 text-5xl text-ink sm:text-6xl">{s.candidate.name}</h1>
          <p className="mt-3 text-stone-600">{plan.job.title}</p>
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-stone-500">
            <span>
              Status <span className="text-ink">{s.status}</span>
            </span>
            <span>
              Session <span className="text-ink">{mins(s.startedAt, s.completedAt ?? s.submission?.at ?? null)}</span>
            </span>
            {plan.mode !== "interview" && (
              <span>
                Work <span className="text-ink">{mins(s.workStartedAt, s.submission?.at ?? null)}</span> of {plan.durationMin} min
              </span>
            )}
            <span>
              Help <span className="text-ink">{s.help.length}</span>
              {s.help.length ? ` (${Object.entries(helpCats).map(([k, n]) => `${k.replace("_", " ")} ${n}`).join(", ")})` : ""}
            </span>
            {s.submission?.late && <span className="text-red-700">Submitted late</span>}
            {s.submission?.autoSubmitted && <span className="text-amber-700">Auto-submitted at timeout</span>}
          </div>
        </div>

        <div className="md:text-right">
          {ev && v ? (
            <>
              <div className="flex items-baseline gap-2 md:justify-end">
                <span className="font-display text-7xl leading-none text-ink">{ev.overall}</span>
                <span className="text-stone-400">/ 100</span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 md:justify-end">
                <span className={`rounded-full px-3 py-1 text-sm font-medium ${v.pill}`}>{v.label}</span>
                <span className="rounded-full border border-stone-200 px-3 py-1 text-sm text-stone-600">{ev.confidence} confidence</span>
              </div>
            </>
          ) : (
            <p className="text-sm text-stone-500">Not evaluated yet</p>
          )}
          <button
            type="button"
            onClick={evaluate}
            disabled={evaluating}
            className="mt-4 text-sm text-stone-500 underline-offset-4 transition hover:text-ink hover:underline disabled:opacity-50"
          >
            {evaluating ? "Evaluating… (~45s)" : ev ? "Re-evaluate" : "Evaluate now"}
          </button>
          {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
        </div>
      </header>

      {ev && (
        <>
          {/* ------------------------------------------------------------ verdict */}
          <Section label="Verdict" aside={<>help dependence: {ev.help_dependence}</>}>
            <p className="font-display text-2xl leading-snug text-ink sm:text-[28px]">{ev.headline}</p>
            {ev.recommendationReason && (
              <p className="mt-4 flex items-center gap-2 text-sm text-stone-500">
                <span className={`h-1.5 w-1.5 rounded-full ${v!.dot}`} />
                {ev.recommendationReason}
              </p>
            )}
            {ev.red_flags && ev.red_flags.length > 0 && (
              <div className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
                <div className="font-medium">{ev.critical_red_flag ? "Critical red flag" : "Red flags"}</div>
                <ul className="mt-1.5 list-disc space-y-1 pl-5">
                  {ev.red_flags.map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              </div>
            )}
            {ev.blend && (
              <div className="mt-8">
                <Composition blend={ev.blend} />
              </div>
            )}
          </Section>

          {/* ------------------------------------------------------------ signals */}
          {ev.signals && (
            <Section label="Signals" aside="Measured, not judged by the AI">
              <div className="grid grid-cols-3 gap-6 sm:grid-cols-6">
                <Stat label="Answered" value={`${ev.signals.answers - ev.signals.noAnswers}/${ev.signals.answers}`} />
                <Stat label="Silent" value={ev.signals.noAnswers} warn={ev.signals.noAnswers > 0} />
                <Stat label="Median start" value={`${ev.signals.medianLatencySec ?? "–"}s`} />
                <Stat label="Slow starts" value={ev.signals.slowStarts} warn={ev.signals.slowStarts >= 2} />
                <Stat label="Typed" value={ev.signals.typedAnswers} />
                <Stat label="Help" value={`${ev.signals.helpTotal}`} warn={ev.signals.helpSolutionRequests > 0} />
              </div>
              {ev.signals.helpSolutionRequests > 0 && (
                <p className="mt-3 text-xs text-amber-700">{ev.signals.helpSolutionRequests} help request(s) asked for the solution</p>
              )}
            </Section>
          )}

          {/* ------------------------------------------------------------ skills */}
          <Section label="Thinking" aside="Fixed skills and weights; skills never probed are left out">
            <ul className="-my-4 divide-y divide-stone-200">
              {ev.rubric.map((r, i) => (
                <ScoreRow key={i} label={r.criterion} weight={r.weight} score={r.score} evidence={r.evidence} off={r.assessed === false} />
              ))}
            </ul>
          </Section>

          {/* ------------------------------------------------------------ code */}
          {ev.code && (
            <Section
              label="Code"
              aside={
                <>
                  <span className="font-mono text-base text-ink">{ev.code.overall}</span>/100
                  <br />
                  {ev.code.source === "archive" ? "Read from the uploaded files" : "From the public repo digest"}
                </>
              }
            >
              <p className="text-sm leading-relaxed text-stone-700">{ev.code.summary}</p>
              <ul className="mt-2 divide-y divide-stone-200">
                {ev.code.params.map((p) => (
                  <ScoreRow key={p.key} label={p.label} weight={p.weight} score={p.score} evidence={p.evidence} />
                ))}
              </ul>
            </Section>
          )}

          {/* ------------------------------------------------------------ strengths */}
          <Section label="Summary">
            <div className="grid gap-8 sm:grid-cols-2">
              <div>
                <h3 className="text-sm font-medium text-emerald-700">Strengths</h3>
                <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-stone-700">
                  {ev.strengths.map((x, i) => (
                    <li key={i} className="flex gap-2.5">
                      <span className="mt-0.5 text-emerald-600">+</span>
                      {x}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-sm font-medium text-red-700">Concerns</h3>
                <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-stone-700">
                  {ev.concerns.length === 0 && <li className="text-stone-400">None noted</li>}
                  {ev.concerns.map((x, i) => (
                    <li key={i} className="flex gap-2.5">
                      <span className="mt-0.5 text-red-600">−</span>
                      {x}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <dl className="mt-8 grid gap-6 border-t border-stone-200 pt-6 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-stone-400">AI collaboration</dt>
                <dd className="mt-1.5 leading-relaxed text-stone-700">{ev.ai_collaboration}</dd>
              </div>
              <div>
                <dt className="text-stone-400">Ownership check (voice)</dt>
                <dd className="mt-1.5 leading-relaxed text-stone-700">{ev.ownership_check}</dd>
              </div>
            </dl>
          </Section>
        </>
      )}

      {/* ------------------------------------------------------------ conversation */}
      <Section
        label={plan.mode === "interview" ? "Interview" : "Follow-up"}
        aside={ev?.followups ? <>Answers scored <span className="font-mono text-ink">{ev.followups.overall}</span>/100</> : undefined}
      >
        {s.followup.length === 0 ? (
          <p className="text-sm text-stone-500">Not started.</p>
        ) : (
          <ol className="relative space-y-8 border-l border-stone-200 pl-6">
            {s.followup.map((t, i) => {
              const sc = turnScores[i];
              const pushy = t.kind === "counter" || t.kind === "constraint_change";
              return (
                <li key={i} className="relative">
                  <span
                    className={`absolute -left-[29px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-paper ${pushy ? "bg-indigo-500" : "bg-stone-400"}`}
                    aria-hidden
                  />
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono text-stone-400">Q{i + 1}</span>
                    {t.kind && (
                      <span className={`rounded-full px-2 py-0.5 font-medium ${pushy ? "bg-indigo-100 text-indigo-800" : "bg-stone-100 text-stone-600"}`}>
                        {t.kind.replace("_", " ")}
                      </span>
                    )}
                    {sc && <span className="ml-auto font-mono text-sm text-ink">{sc.score}/10</span>}
                  </div>
                  <p className="mt-2 font-medium leading-snug text-ink">{t.question}</p>
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-stone-600">
                    {t.answer === null ? <span className="text-stone-400">Awaiting answer</span> : t.noAnswer ? <i className="text-amber-700">No answer</i> : t.answer}
                  </p>
                  {t.answer !== null && (
                    <p className={`mt-1.5 text-xs ${t.noAnswer ? "text-amber-700" : "text-stone-400"}`}>
                      {t.noAnswer
                        ? `Silent for ${t.latencySec ?? "?"}s, moved on`
                        : `${t.inputMode === "voice" ? `Spoken · ${t.answerSec ?? "?"}s` : "Typed"}${t.latencySec != null ? ` · started after ${t.latencySec}s` : ""}`}
                    </p>
                  )}
                  {sc && (
                    <div className="mt-3 rounded-lg bg-stone-50 px-3 py-2.5">
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-500">
                        {sc.scores.map((x) => (
                          <span key={x.key}>
                            {x.label} <span className="font-mono text-ink">{x.score}</span>
                          </span>
                        ))}
                      </div>
                      {sc.verdict && <p className="mt-1.5 text-xs leading-relaxed text-stone-500">{sc.verdict}</p>}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </Section>

      {/* ------------------------------------------------------------ intro */}
      <Section
        label="Introduction"
        aside={s.intro ? (s.intro.inputMode === "voice" ? `Spoken · ${s.intro.sec ?? "?"}s` : s.intro.inputMode === "none" ? "Stayed silent" : "Typed") : undefined}
      >
        <p className="whitespace-pre-line text-sm leading-relaxed text-stone-700">{s.intro?.transcript ?? "Not recorded yet."}</p>
      </Section>

      {/* ------------------------------------------------------------ work */}
      {plan.challenge && (
        <Section label="Submission" aside={s.submission ? `Submitted ${new Date(s.submission.at).toLocaleTimeString()}` : undefined}>
          {!s.submission ? (
            <p className="text-sm text-stone-500">Nothing submitted yet.</p>
          ) : (
            <dl className="grid gap-5 text-sm sm:grid-cols-2">
              {plan.challenge.deliverables.map((d) => {
                const val = s.submission!.fields[d.key];
                return (
                  <div key={d.key} className="min-w-0">
                    <dt className="text-stone-400">{d.label}</dt>
                    <dd className="mt-1 whitespace-pre-line break-words">
                      {!val ? (
                        <span className="text-stone-400">–</span>
                      ) : /^https?:\/\//.test(val.trim()) ? (
                        <a href={val.trim()} target="_blank" rel="noreferrer noopener" className="text-indigo-700 underline-offset-4 hover:underline">
                          {val.trim().replace(/^https?:\/\//, "")} ↗
                        </a>
                      ) : (
                        <span className="text-stone-700">{val}</span>
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          )}
        </Section>
      )}

      {plan.challenge && (
        <Section label="Challenge">
          <h3 className="text-lg font-medium tracking-tight">{plan.challenge.title}</h3>
          <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-stone-600">{plan.challenge.scenario}</p>
          <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm text-stone-600">
            {plan.challenge.tasks.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ol>
        </Section>
      )}

      {plan.mode !== "interview" && (
        <Section label="Help log" aside={`${s.help.length} request${s.help.length === 1 ? "" : "s"}`}>
          {s.help.length === 0 ? (
            <p className="text-sm text-stone-500">No help requested.</p>
          ) : (
            <ol className="space-y-5 text-sm">
              {s.help.map((h, i) => (
                <li key={i}>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-stone-400">
                    <span className="font-mono">{new Date(h.at).toLocaleTimeString()}</span>
                    <span>· {h.category.replace("_", " ")}</span>
                    {h.refused && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">refused</span>}
                  </div>
                  <p className="mt-1 font-medium text-ink">{h.question}</p>
                  <p className="mt-1 leading-relaxed text-stone-600">{h.reply}</p>
                </li>
              ))}
            </ol>
          )}
        </Section>
      )}

      {/* ------------------------------------------------------------ design */}
      <Section label="Round design" aside="Hidden from the candidate">
        <p className="text-sm leading-relaxed text-stone-600">
          <span className="text-ink">Why {MODE_LABEL[plan.mode].toLowerCase()}:</span> {plan.mode_reason}
        </p>
        <details className="group mt-4 text-sm">
          <summary className="cursor-pointer text-stone-500 transition hover:text-ink">Rubric and what good looks like for this job</summary>
          <ul className="mt-3 space-y-3 text-stone-600">
            {plan.rubric.map((r, i) => (
              <li key={i}>
                <span className="text-ink">{r.criterion}</span> <span className="font-mono text-xs text-stone-400">{r.weight}%</span>
                <p className="mt-0.5 leading-relaxed">{r.look_for}</p>
              </li>
            ))}
          </ul>
        </details>
      </Section>
    </main>
  );
}
