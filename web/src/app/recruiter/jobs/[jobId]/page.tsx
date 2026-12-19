import Link from "next/link";
import { Suspense } from "react";
import { isRecruiter } from "@/lib/screening/auth";
import { getShortlist } from "@/lib/screening/shortlist";
import ShareButton from "./share-button";

export const metadata = { title: "Screening shortlist · vibecheck" };

const REC_STYLE: Record<string, string> = {
  shortlist: "bg-emerald-600 text-white",
  maybe: "bg-amber-100 text-amber-800",
  reject: "bg-stone-200 text-stone-700",
};

const STATUS_LABEL: Record<string, string> = {
  invited: "Invited, not started",
  intro: "In intro",
  work: "Working",
  followup: "In follow-up interview",
  completed: "Completed",
};

export default function JobShortlistPage(props: PageProps<"/recruiter/jobs/[jobId]">) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-6xl px-6 py-24 text-center text-stone-500">Loading shortlist…</main>}>
      <Shortlist params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Shortlist({
  params,
  searchParams,
}: {
  params: PageProps<"/recruiter/jobs/[jobId]">["params"];
  searchParams: PageProps<"/recruiter/jobs/[jobId]">["searchParams"];
}) {
  const jobId = Number((await params).jobId);
  const sp = await searchParams;
  const qs = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string"));
  if (!Number.isInteger(jobId) || jobId <= 0 || !(await isRecruiter(null, jobId, qs))) {
    return <main className="p-10 text-center text-sm text-stone-600">Unauthorized. Ask the recruiter for a share link.</main>;
  }
  const shared = qs.has("sig");
  const auth = qs.toString() ? `?${qs}` : "";
  const sep = auth ? "&" : "?";
  const { job, ranked, pending } = await getShortlist(jobId, { anonymous: shared });

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Screening shortlist</h1>
        <div className="ml-auto flex gap-2">
          <a href={`/api/recruiter/jobs/${jobId}/shortlist${auth}${sep}format=csv`} className="rounded-md border border-stone-300 px-3 py-1.5 text-sm">
            Export CSV
          </a>
          {!shared && <ShareButton jobId={jobId} />}
        </div>
      </div>
      <p className="mt-1 text-stone-600">
        {job ? `${job.title} · ${job.company ?? ""} · job ${jobId}` : `Job ${jobId}`}
      </p>
      <p className="mt-1 text-sm text-stone-500">
        {ranked.length} evaluated · {pending.length} in progress. Ranked by the screening round&apos;s fixed rubric.
        {shared ? " Names are hidden in shared links." : ""}
      </p>
      {!shared && ranked.length === 0 && pending.length === 0 && (
        <p className="mt-6 rounded-lg border border-stone-200 bg-white p-4 text-sm text-stone-600">
          No screening sessions for this job yet. Run the{" "}
          <Link href="/recruiter" className="underline">
            24-hour shortlist
          </Link>{" "}
          and invite the top 10.
        </p>
      )}

      <div className="mt-6 space-y-3">
        {ranked.map((r) => (
          <details key={r.sessionId} className="rounded-xl border border-stone-200 bg-white">
            <summary className="flex cursor-pointer flex-wrap items-center gap-4 p-4">
              <span className="w-8 text-lg font-semibold text-stone-400">#{r.rank}</span>
              <span className="min-w-40 font-medium">{r.candidate}</span>
              <span className="text-xl font-semibold">
                {r.overall}
                <span className="text-sm text-stone-400">/100</span>
              </span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${REC_STYLE[r.recommendation]}`}>{r.recommendation}</span>
              <span className="text-xs text-stone-500">{r.confidence} confidence</span>
              <span className="text-xs text-stone-500">{r.helpTotal} help req.</span>
              {r.flags.length > 0 && (
                <span className="rounded bg-red-100 px-2 py-0.5 text-xs text-red-700">
                  ⚠ {r.flags.length} flag{r.flags.length > 1 ? "s" : ""}
                </span>
              )}
              {!shared && (
                <Link href={`/screening/${r.reviewId}`} className="ml-auto text-sm text-indigo-700 underline">
                  Full review
                </Link>
              )}
            </summary>
            <div className="grid gap-6 border-t border-stone-100 p-4 text-sm md:grid-cols-2">
              <section>
                <p className="text-stone-800">{r.headline}</p>
                <h3 className="mt-4 font-semibold">Strengths</h3>
                <ul className="mt-1 list-disc pl-5">{r.strengths.map((x, i) => <li key={i}>{x}</li>)}</ul>
                <h3 className="mt-4 font-semibold">Concerns</h3>
                <ul className="mt-1 list-disc pl-5">{r.concerns.map((x, i) => <li key={i}>{x}</li>)}</ul>
                {r.flags.length > 0 && (
                  <>
                    <h3 className="mt-4 font-semibold text-red-700">Flags</h3>
                    <ul className="mt-1 list-disc pl-5 text-red-800">{r.flags.map((x, i) => <li key={i}>{x}</li>)}</ul>
                  </>
                )}
                {r.links.length > 0 && (
                  <>
                    <h3 className="mt-4 font-semibold">Submitted links</h3>
                    <ul className="mt-1 space-y-1">
                      {r.links.map((l) => (
                        <li key={l.url}>
                          {l.label}:{" "}
                          <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-emerald-700 underline">
                            {l.url}
                          </a>
                          {l.reachable === false && <span className="ml-1 text-xs text-red-700">(unreachable)</span>}
                          {l.reachable === true && <span className="ml-1 text-xs text-emerald-700">(reachable)</span>}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </section>
              <section>
                <h3 className="font-semibold">Rubric</h3>
                <table className="mt-1 w-full text-xs">
                  <tbody>
                    {r.rubric.map((c) => (
                      <tr key={c.criterion} className="border-t border-stone-100 align-top">
                        <td className="py-1 pr-2 font-medium">{c.criterion}</td>
                        <td className="py-1 pr-2 text-stone-500">{c.weight}%</td>
                        <td className="py-1 pr-2 tabular-nums">{c.score}/10</td>
                        <td className="py-1 text-stone-600">{c.evidence}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </div>
          </details>
        ))}
      </div>

      {pending.length > 0 && (
        <section className="mt-8 rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="font-semibold">In progress ({pending.length})</h2>
          <ul className="mt-2 divide-y divide-stone-100 text-sm">
            {pending.map((p) => (
              <li key={p.sessionId} className="flex gap-3 py-1.5">
                <span className="font-medium">{p.candidate}</span>
                <span className="text-stone-500">{p.note ?? STATUS_LABEL[p.status] ?? p.status}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
