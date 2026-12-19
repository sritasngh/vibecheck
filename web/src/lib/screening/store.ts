import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ScreeningSession } from "./types";

/**
 * Hackathon store: one JSON file per session. Swap for a DB later (see docs/05).
 * On Vercel only /tmp is writable, so sessions live per-instance there.
 */
const DIR =
  process.env.SCREENING_DIR ??
  (process.env.VERCEL ? "/tmp/vibecheck-screening" : path.join(process.cwd(), ".data", "screening"));

const ID_RE = /^[A-Za-z0-9_-]{16,64}$/;

export function newToken(): string {
  return randomBytes(16).toString("base64url");
}

function fileFor(id: string) {
  if (!ID_RE.test(id)) throw new Error("bad session id");
  return path.join(DIR, `${id}.json`);
}

/** Where a candidate's uploaded zip and its extracted source live. Not under the public tree. */
export function submissionDir(id: string): string {
  if (!ID_RE.test(id)) throw new Error("bad session id");
  return path.join(path.dirname(DIR), "submissions", id);
}

export async function saveSession(s: ScreeningSession): Promise<void> {
  await mkdir(DIR, { recursive: true });
  const file = fileFor(s.id);
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(s, null, 2));
  await rename(tmp, file);
}

export async function getSession(id: string): Promise<ScreeningSession | null> {
  if (!ID_RE.test(id)) return null;
  try {
    return JSON.parse(await readFile(fileFor(id), "utf8")) as ScreeningSession;
  } catch {
    return null;
  }
}

export async function listSessions(): Promise<ScreeningSession[]> {
  let names: string[] = [];
  try {
    names = (await readdir(DIR)).filter((n) => n.endsWith(".json"));
  } catch {
    return [];
  }
  const all = await Promise.all(names.map((n) => getSession(n.replace(/\.json$/, ""))));
  return all
    .filter((s): s is ScreeningSession => s !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listSessionsByJob(jobId: number): Promise<ScreeningSession[]> {
  return (await listSessions()).filter((s) => s.plan.job.id === jobId);
}

export async function getSessionByReviewId(reviewId: string): Promise<ScreeningSession | null> {
  if (!ID_RE.test(reviewId)) return null;
  return (await listSessions()).find((s) => s.reviewId === reviewId) ?? null;
}

/**
 * Serialise read-modify-write per session inside this process so two quick
 * requests (e.g. assistant chat + autosave) don't clobber each other.
 */
const locks = new Map<string, Promise<unknown>>();

export async function updateSession<T>(
  id: string,
  fn: (s: ScreeningSession) => Promise<T> | T,
): Promise<{ session: ScreeningSession; result: T } | null> {
  const prev = locks.get(id) ?? Promise.resolve();
  let release!: () => void;
  const mine = new Promise<void>((r) => (release = r));
  const chain = prev.then(() => mine);
  locks.set(id, chain);
  await prev;
  try {
    const s = await getSession(id);
    if (!s) return null;
    const result = await fn(s);
    await saveSession(s);
    return { session: s, result };
  } finally {
    release();
    if (locks.get(id) === chain) locks.delete(id);
  }
}
