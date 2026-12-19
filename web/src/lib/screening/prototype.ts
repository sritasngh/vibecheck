import "server-only";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildDigest, formatPrototype } from "./digest";
import { extractZip, isZipMagic, LIMITS } from "./extract";
import { formatDigest, repoForSession } from "./repo";
import { getSession, submissionDir, updateSession } from "./store";
import type { ScreeningSession } from "./types";

/**
 * Zipped prototype path (build/design modes), alongside the GitHub-link path in repo.ts.
 *   upload (sync: validate + unzip, so a bad zip is reported at once)
 *   → digest (background: LLM summary, hotspots, integrity flags)
 * The digest then feeds the voice follow-up interviewer and the evaluator.
 */

export class ArchiveError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/** Store and unpack a candidate's zip. Only allowed while the work is open. */
export async function attachArchive(id: string, buf: Buffer): Promise<ScreeningSession> {
  const s = await getSession(id);
  if (!s) throw new ArchiveError("Session not found", 404);
  if (s.status !== "work") throw new ArchiveError(`Uploads are only accepted while you are working (status: ${s.status})`, 409);
  if (!s.plan.challenge) throw new ArchiveError("This round has no build challenge");
  if (buf.length > LIMITS.maxZipBytes) throw new ArchiveError("Zip must be 25 MB or smaller. Remove node_modules and build output.", 413);
  if (!isZipMagic(buf)) throw new ArchiveError("File is not a valid .zip");

  const dir = submissionDir(id);
  await mkdir(dir, { recursive: true });
  const zipPath = path.join(dir, "code.zip");
  await writeFile(zipPath, buf, { mode: 0o600 });
  const archive = { path: zipPath, sha256: createHash("sha256").update(buf).digest("hex"), sizeBytes: buf.length };

  const extractedDir = path.join(dir, "src");
  let extracted;
  try {
    extracted = await extractZip(zipPath, extractedDir);
  } catch (e) {
    throw new ArchiveError(e instanceof Error ? e.message : "Could not read that zip", 400);
  }

  await updateSession(id, (cur) => {
    cur.submission = {
      fields: cur.submission?.fields ?? {},
      at: cur.submission?.at ?? new Date().toISOString(),
      late: false,
      autoSubmitted: false,
      ...cur.submission,
      archive: { ...archive, extractedDir, ...extracted },
    };
    cur.digest = null;
  });
  void digestArchive(id);
  return (await getSession(id))!;
}

/** Background: build the prototype digest. Failures are recorded on the archive, never block the candidate. */
export async function digestArchive(id: string) {
  try {
    const s = await getSession(id);
    if (!s?.submission?.archive?.extractedDir) return;
    const digest = await buildDigest(s);
    await updateSession(id, (cur) => {
      cur.digest = digest;
    });
  } catch (err) {
    console.error(`[screening ${id}] digest failed:`, err);
    await updateSession(id, (cur) => {
      if (cur.submission?.archive) cur.submission.archive.flags = [...(cur.submission.archive.flags ?? []), "Digest failed; the interviewer works from the brief only"];
    });
  }
}

/** Everything the interviewer and evaluator know about the code: GitHub repo (if any) and the zipped prototype. */
export async function submissionContext(s: ScreeningSession): Promise<string> {
  if (!s.submission) return "(no submission)";
  // Sample (demo) candidates carry a fixed repo digest; everyone else is read from GitHub.
  const repo = await repoForSession(s);
  return [`GitHub link: ${formatDigest(repo)}`, `Zipped prototype: ${formatPrototype(s.digest)}`].join("\n\n");
}
