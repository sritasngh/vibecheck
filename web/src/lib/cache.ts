import "server-only";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Tiny disk cache so repeated demo runs don't re-spend LLM credits.
 * On Vercel only /tmp is writable, so the cache is per-instance there.
 */
const CACHE_DIR =
  process.env.CACHE_DIR ?? (process.env.VERCEL ? "/tmp/hirist-cache" : path.join(process.cwd(), ".cache"));

function fileFor(namespace: string, key: string) {
  const hash = createHash("sha256").update(key).digest("hex").slice(0, 32);
  return path.join(CACHE_DIR, namespace, `${hash}.json`);
}

export async function cacheGet<T>(namespace: string, key: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(fileFor(namespace, key), "utf8")) as T;
  } catch {
    return null;
  }
}

export async function cacheSet<T>(namespace: string, key: string, value: T): Promise<void> {
  const file = fileFor(namespace, key);
  try {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(value));
  } catch {
    // Cache is best-effort.
  }
}
