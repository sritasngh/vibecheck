import Link from "next/link";
import { HeroOrb } from "./hero-orb";

const PATHS = [
  {
    n: "01",
    who: "For candidates",
    title: "Find the jobs that fit",
    body: "Upload a resume. Get your 15 best-fit Hirist jobs with honest verdicts and gaps, and a tailored resume for each.",
    href: "/candidate",
  },
  {
    n: "02",
    who: "For recruiters",
    title: "Shortlist in minutes",
    body: "Rank the last 24 hours of applicants on an explainable rubric and send the best to the screening round.",
    href: "/recruiter",
  },
  {
    n: "03",
    who: "The round",
    title: "Hear how they think",
    body: "A challenge built from the JD, then a voice interviewer that pushes back on their own decisions and scores with evidence.",
    href: "/screening",
  },
];

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6">
      <section className="grid items-center gap-6 pb-12 pt-14 md:grid-cols-[1.15fr_1fr] md:pt-20">
        <div>
          <p className="rise font-mono text-xs uppercase tracking-[0.18em] text-stone-500">An AI hiring layer for Hirist</p>
          <h1 className="rise rise-2 mt-5 text-5xl text-ink sm:text-6xl md:text-7xl">
            Hire for how people <em className="text-coral">think</em>.
          </h1>
          <p className="rise rise-3 mt-6 max-w-lg text-lg leading-relaxed text-stone-600">
            Anyone can build a prototype with AI now. vibecheck asks candidates about their own decisions, out loud, and
            scores the answers with evidence.
          </p>
          <div className="rise rise-3 mt-9 flex flex-wrap items-center gap-3">
            <Link href="/candidate" className="rounded-full bg-ink px-6 py-3 text-sm font-medium text-white transition hover:bg-stone-800">
              Find jobs →
            </Link>
            <Link
              href="/screening"
              className="rounded-full border border-stone-300 px-6 py-3 text-sm font-medium text-ink transition hover:border-ink"
            >
              Run a screening round
            </Link>
          </div>
        </div>
        <div className="rise rise-2 flex justify-center">
          <HeroOrb />
        </div>
      </section>

      <section className="grid border-t border-stone-200 md:grid-cols-3">
        {PATHS.map((p, i) => (
          <Link
            key={p.href}
            href={p.href}
            className={`group py-8 md:px-8 ${i === 0 ? "md:pl-0" : "md:border-l md:border-stone-200"} ${i === 2 ? "md:pr-0" : ""}`}
          >
            <div className="flex items-baseline justify-between">
              <span className="font-mono text-xs text-stone-400">
                {p.n} · {p.who}
              </span>
              <span className="text-stone-300 transition group-hover:translate-x-0.5 group-hover:text-ink">→</span>
            </div>
            <h2 className="mt-3 text-lg font-medium tracking-tight">{p.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-stone-500">{p.body}</p>
          </Link>
        ))}
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 py-6 text-xs text-stone-400">
        <span>Built on Hirist MCP · Divyam AI · ElevenLabs</span>
        <span className="font-mono">hirist techground 2026</span>
      </footer>
    </main>
  );
}
