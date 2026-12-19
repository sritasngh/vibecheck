/**
 * Get the app stage-ready in one command.
 *   npm run demo:seed                                   both live rounds: "Vandan" (A) and "Guest" (B)
 *   npm run demo:seed -- --name "Sarita" --name2 "Ravi"  other names for round A / round B
 *   npm run demo:seed -- --only b                       reset ONLY live round B (no archive, samples untouched)
 *
 * 1. Moves existing screening sessions into .data/screening-archive/<time>/ (nothing is deleted).
 * 2. Loads the scored sample candidates from demo/fixtures/ (run `npm run demo:fixtures` first),
 *    with their times moved to today.
 * 3. Creates two fresh short live rounds (10 min, 3 follow-ups, repo pre-filled from DEMO_REPO_URL)
 *    at fixed, easy links: /screen/demo-live-round-6564 (A) and /screen/demo-live-round-6564-b (B).
 *    B is a spare: a second presenter, or a backup if A goes wrong on stage.
 * 4. Pre-generates the interviewer's fixed voice lines so the first sound plays instantly.
 */
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { config } from "dotenv";
import type { ScreeningSession } from "../src/lib/screening/types";

config({ path: ".env.local" });

const { createSession, spokenText } = await import("../src/lib/screening/session");
const { getScreeningPlan } = await import("../src/lib/screening/plan");
const { textToSpeech, voiceEnabled } = await import("../src/lib/voice/elevenlabs");
const { submissionDir } = await import("../src/lib/screening/store");

const JOB_ID = 6564;
const arg = (flag: string) => {
  const i = process.argv.indexOf(flag);
  return i > -1 ? process.argv[i + 1] : undefined;
};
const LIVE = [
  { key: "a", id: `demo-live-round-${JOB_ID}`, reviewId: `demo-live-review-${JOB_ID}`, name: arg("--name") ?? "Vandan" },
  { key: "b", id: `demo-live-round-${JOB_ID}-b`, reviewId: `demo-live-review-${JOB_ID}-b`, name: arg("--name2") ?? "Guest" },
];
const only = arg("--only")?.toLowerCase();
if (only && !LIVE.some((l) => l.key === only)) throw new Error(`--only must be one of: ${LIVE.map((l) => l.key).join(", ")}`);
const DIR = process.env.SCREENING_DIR ?? path.join(process.cwd(), ".data", "screening");
const FIXTURES = path.join(process.cwd(), "demo", "fixtures");
const BASE = process.env.DEMO_BASE_URL ?? "http://localhost:3000";

// 1. archive (skipped when resetting a single live round)
await mkdir(DIR, { recursive: true });
const existing = only ? [] : (await readdir(DIR)).filter((n) => n.endsWith(".json"));
if (existing.length) {
  const archive = path.join(path.dirname(DIR), "screening-archive", new Date().toISOString().replace(/[:.]/g, "-"));
  await mkdir(archive, { recursive: true });
  for (const n of existing) await rename(path.join(DIR, n), path.join(archive, n));
  console.log(`Archived ${existing.length} session(s) → ${path.relative(process.cwd(), archive)}/`);
}

// 2. samples, shifted so they look like they happened earlier today
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
function shift<T>(v: T, ms: number): T {
  if (typeof v === "string") return (ISO.test(v) ? new Date(Date.parse(v) + ms).toISOString() : v) as T;
  if (Array.isArray(v)) return v.map((x) => shift(x, ms)) as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shift(x, ms)])) as T;
  return v;
}

let files: string[] = [];
try {
  if (!only) files = (await readdir(FIXTURES)).filter((n) => n.endsWith(".json"));
} catch {
  // no fixtures yet
}
if (!files.length && !only) console.log("No sample candidates found: run `npm run demo:fixtures` first.");
for (const [i, n] of files.entries()) {
  const s = JSON.parse(await readFile(path.join(FIXTURES, n), "utf8")) as ScreeningSession;
  const offset = Date.now() - (3 + i) * 3600_000 - Date.parse(s.completedAt ?? s.createdAt);
  const moved = shift(s, offset);
  await writeFile(path.join(DIR, `${moved.id}.json`), JSON.stringify(moved, null, 2));
  console.log(`Sample: ${moved.candidate.name.padEnd(12)} ${moved.evaluation?.overall ?? "–"} ${moved.evaluation?.recommendation ?? ""}`);
}

// 3. live rounds (A and B, or just the one given with --only)
await getScreeningPlan(JOB_ID); // cached after the first run
const created = [];
for (const l of LIVE.filter((x) => !only || x.key === only)) {
  await rm(submissionDir(l.id), { recursive: true, force: true }); // leftovers from an earlier run (uploaded zip)
  created.push({ ...l, session: await createSession({ jobId: JOB_ID, candidateName: l.name, demo: true, ids: l }) });
}
if (!created[0].session.demo?.prefill) console.log("Note: DEMO_REPO_URL is not set in web/.env.local, so the repo field starts empty.");

// 4. voice warm-up (cached on disk by text; the closing line includes the name)
if (voiceEnabled()) {
  for (const { session } of created) {
    for (const cue of ["intro", "closing"]) {
      const text = spokenText(session, cue);
      if (text) await textToSpeech(text);
    }
  }
  console.log("Voice lines ready.");
} else {
  console.log("ElevenLabs key missing: the rounds will run with captions only.");
}

console.log("");
for (const l of created) {
  console.log(`Live round ${l.key.toUpperCase()} · ${l.name}`);
  console.log(`  candidate: ${BASE}/screen/${l.id}`);
  console.log(`  review:    ${BASE}/screening/${l.reviewId}`);
}
console.log(`
Recruiter list:          ${BASE}/screening
Candidate Screening tab: ${BASE}/candidate/screening
`);
