import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-16">
      <h1 className="text-4xl font-semibold tracking-tight">vibecheck</h1>
      <p className="mt-3 max-w-2xl text-lg text-stone-600">
        Hiring should test how people build with AI, not how well they write resumes.
      </p>

      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Link
          href="/candidate"
          className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm transition hover:border-stone-400"
        >
          <div className="text-xs font-medium uppercase tracking-wide text-emerald-700">Live</div>
          <h2 className="mt-1 text-xl font-semibold">Candidate copilot</h2>
          <p className="mt-2 text-sm text-stone-600">
            Your 10 best-fit jobs on hirist — scored against your real profile, with honest verdicts, gaps and
            recruiter-activity signals.
          </p>
        </Link>
        <Link
          href="/recruiter"
          className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm transition hover:border-stone-400"
        >
          <div className="text-xs font-medium uppercase tracking-wide text-emerald-700">Live</div>
          <h2 className="mt-1 text-xl font-semibold">Recruiter shortlist</h2>
          <p className="mt-2 text-sm text-stone-600">
            For any job, rank the last 24 hours of applicants on an explainable rubric and send the top 10 to the AI
            screening round.
          </p>
        </Link>
        <Link
          href="/screening"
          className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm transition hover:border-stone-400"
        >
          <div className="text-xs font-medium uppercase tracking-wide text-emerald-700">Live</div>
          <h2 className="mt-1 text-xl font-semibold">AI screening round</h2>
          <p className="mt-2 text-sm text-stone-600">
            A round designed from the JD: build, design, case study or voice interview. Voice intro, timed workspace with a
            logged help assistant, voice follow-up and an explained score.
          </p>
        </Link>
      </div>
    </main>
  );
}
