import { Suspense } from "react";
import Link from "next/link";
import { isRecruiter } from "@/lib/screening/auth";
import { getSession } from "@/lib/screening/store";

export const metadata = { title: "Candidate code · Vibecheck" };

export default function Page(props: PageProps<"/recruiter/sessions/[id]">) {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-stone-500">Loading…</p>}>
      <Body params={props.params} />
    </Suspense>
  );
}

async function Body({ params }: { params: PageProps<"/recruiter/sessions/[id]">["params"] }) {
  const { id } = await params;
  const s = await getSession(id);
  if (!s) return <p className="p-8">Session not found.</p>;
  if (!(await isRecruiter(null, s.plan.job.id))) {
    return <p className="p-8">Recruiter login required. Open /api/recruiter/login?token=… first.</p>;
  }
  const a = s.submission?.archive;
  if (!a?.files) return <p className="p-8">No code uploaded for this candidate.</p>;

  const base = `/api/recruiter/sessions/${id}`;
  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{s.candidate.name}: submitted code</h1>
          <p className="text-sm text-stone-500">
            {s.plan.job.title}
            {s.plan.job.company ? ` · ${s.plan.job.company}` : ""}
          </p>
        </div>
        <div className="flex gap-3 text-sm">
          <a className="rounded-full border px-3 py-1.5 hover:bg-stone-50" href={`${base}/code`}>Download .zip</a>
          <Link className="rounded-full border px-3 py-1.5 hover:bg-stone-50" href={`/screening/${s.reviewId}`}>Review</Link>
        </div>
      </header>

      {(a.flags?.length ?? 0) > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-sm text-amber-800">
          {a.flags!.map((f) => <li key={f}>{f}</li>)}
        </ul>
      )}

      <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
        <nav className="max-h-[70vh] overflow-auto rounded-xl border border-stone-200 bg-white p-3 text-sm">
          <ul className="space-y-0.5 font-mono text-xs">
            {a.files.map((f) => (
              <li key={f.path}>
                <a className="block truncate rounded px-2 py-1 hover:bg-stone-100" href={`${base}/files?path=${encodeURIComponent(f.path)}`} target="_blank" rel="noreferrer">
                  {f.path}
                </a>
              </li>
            ))}
          </ul>
          {(a.skipped?.length ?? 0) > 0 && (
            <p className="mt-3 text-xs text-stone-500">{a.skipped!.length} files skipped (binary, too large, or unsafe).</p>
          )}
        </nav>
        <section className="rounded-xl border border-stone-200 bg-white p-4 text-sm">
          <h2 className="font-semibold">Prototype digest</h2>
          {s.digest ? (
            <pre className="mt-2 whitespace-pre-wrap text-xs text-stone-700">{JSON.stringify(s.digest, null, 2)}</pre>
          ) : (
            <p className="mt-2 text-stone-500">Digest not ready yet.</p>
          )}
        </section>
      </div>
    </main>
  );
}
