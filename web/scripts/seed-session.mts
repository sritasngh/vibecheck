/**
 * DEMO SEED (synthetic data, never real candidates). Creates completed screening sessions with
 * made-up evaluations so the shortlist, CSV and share link can be tested without voice.
 *   npm run seed-session -- [--job 124126] [--count 4]
 * Names are prefixed "SEED" so they are easy to spot and delete from web/.data/screening.
 */
import { config } from "dotenv";
config({ path: ".env.local" });

const { createSession } = await import("../src/lib/screening/session");
const { updateSession } = await import("../src/lib/screening/store");
const { CRITERIA, MODE_WEIGHTS } = await import("../src/lib/screening/types");

const args = process.argv.slice(2);
const opt = (n: string) => {
  const i = args.indexOf(n);
  return i >= 0 ? args[i + 1] : undefined;
};
const jobId = Number(opt("--job") ?? 124126);
const count = Math.min(Number(opt("--count") ?? 4), 10);

// Spread of synthetic outcomes so the ranking has something to show.
const PROFILES = [
  { overall: 84, rec: "shortlist", conf: "high", score: 8.5, flags: [] as string[], critical: false, help: "low" },
  { overall: 71, rec: "shortlist", conf: "medium", score: 7, flags: ["Could not explain the caching choice"], critical: false, help: "medium" },
  { overall: 52, rec: "maybe", conf: "medium", score: 5, flags: ["Heavy reliance on assistant for design"], critical: false, help: "high" },
  { overall: 28, rec: "reject", conf: "low", score: 3, flags: ["Submitted repo is a copy of another submission"], critical: true, help: "high" },
] as const;

for (let i = 0; i < count; i++) {
  const p = PROFILES[i % PROFILES.length];
  const s = await createSession({ jobId, candidateName: `SEED Candidate ${i + 1}`, mode: "build" });
  const weights = MODE_WEIGHTS[s.plan.mode];
  const keys = Object.keys(weights) as (keyof typeof CRITERIA)[];
  const now = new Date();
  await updateSession(s.id, (x) => {
    x.status = "completed";
    x.workStartedAt = new Date(now.getTime() - 60 * 60_000).toISOString();
    x.submission = {
      fields: Object.fromEntries(x.plan.challenge!.deliverables.map((d) => [d.key, "https://example.com/seed-demo"])),
      at: now.toISOString(),
      late: false,
      autoSubmitted: false,
    };
    x.completedAt = now.toISOString();
    x.evaluation = {
      overall: p.overall,
      recommendation: p.rec,
      recommendationReason: "SEED demo data, not a real evaluation.",
      confidence: p.conf,
      headline: "SEED demo evaluation",
      rubric: keys.map((k) => ({
        key: k,
        criterion: CRITERIA[k].label,
        weight: weights[k] ?? 0,
        score: p.score,
        evidence: "SEED demo evidence.",
      })),
      red_flags: [...p.flags],
      critical_red_flag: p.critical,
      strengths: ["SEED strength"],
      concerns: ["SEED concern"],
      ai_collaboration: "SEED",
      help_dependence: p.help,
      ownership_check: "SEED",
      evaluatedAt: now.toISOString(),
    };
    return null;
  });
  console.log(`seeded ${s.candidate.name} (${s.id.slice(0, 8)}) review=${s.reviewId.slice(0, 8)}…`);
}
