/**
 * Get the app stage-ready in one command.
 *   npm run demo:seed                     live candidate named "Vandan"
 *   npm run demo:seed -- --name "Sarita"  another name for the live round
 *
 * 1. Moves existing screening sessions into .data/screening-archive/<time>/ (nothing is deleted).
 * 2. Loads the scored sample candidates from demo/fixtures/ (run `npm run demo:fixtures` first),
 *    with their times moved to today.
 * 3. Creates a fresh short live round (10 min, 3 follow-ups, repo pre-filled from DEMO_REPO_URL)
 *    at a fixed, easy link: /screen/demo-live-round-6564
 * 4. Pre-generates the interviewer's fixed voice lines so the first sound plays instantly.
 */
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { config } from "dotenv";
import type { ScreeningSession } from "../src/lib/screening/types";

config({ path: ".env.local" });

const { createSession, spokenText } = await import("../src/lib/screening/session");
const { getScreeningPlan } = await import("../src/lib/screening/plan");
const { textToSpeech, voiceEnabled } = await import("../src/lib/voice/elevenlabs");

const JOB_ID = 6564;
const LIVE = { id: `demo-live-round-${JOB_ID}`, reviewId: `demo-live-review-${JOB_ID}` };
const DIR = process.env.SCREENING_DIR ?? path.join(process.cwd(), ".data", "screening");
const FIXTURES = path.join(process.cwd(), "demo", "fixtures");
const BASE = process.env.DEMO_BASE_URL ?? "http://localhost:3000";

const nameArg = process.argv.indexOf("--name");
const liveName = nameArg > -1 ? process.argv[nameArg + 1] : "Vandan";

// 1. archive
await mkdir(DIR, { recursive: true });
const existing = (await readdir(DIR)).filter((n) => n.endsWith(".json"));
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
  files = (await readdir(FIXTURES)).filter((n) => n.endsWith(".json"));
} catch {
  // no fixtures yet
}
if (!files.length) console.log("No sample candidates found: run `npm run demo:fixtures` first.");
for (const [i, n] of files.entries()) {
  const s = JSON.parse(await readFile(path.join(FIXTURES, n), "utf8")) as ScreeningSession;
  const offset = Date.now() - (3 + i) * 3600_000 - Date.parse(s.completedAt ?? s.createdAt);
  const moved = shift(s, offset);
  await writeFile(path.join(DIR, `${moved.id}.json`), JSON.stringify(moved, null, 2));
  console.log(`Sample: ${moved.candidate.name.padEnd(12)} ${moved.evaluation?.overall ?? "–"} ${moved.evaluation?.recommendation ?? ""}`);
}

// 3. live round
await getScreeningPlan(JOB_ID); // cached after the first run
const live = await createSession({ jobId: JOB_ID, candidateName: liveName, demo: true, ids: LIVE });
if (!live.demo?.prefill) console.log("Note: DEMO_REPO_URL is not set in web/.env.local, so the repo field starts empty.");

// 4. voice warm-up (cached on disk by text)
if (voiceEnabled()) {
  for (const cue of ["intro", "closing"]) {
    const text = spokenText(live, cue);
    if (text) await textToSpeech(text);
  }
  console.log("Voice lines ready.");
} else {
  console.log("ElevenLabs key missing: the round will run with captions only.");
}

console.log(`
Live round (candidate):  ${BASE}/screen/${LIVE.id}
Live round (review):     ${BASE}/screening/${LIVE.reviewId}
Recruiter list:          ${BASE}/screening
Candidate Screening tab: ${BASE}/candidate/screening
`);
