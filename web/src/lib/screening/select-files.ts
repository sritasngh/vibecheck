import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ExtractedFile } from "./types";

export const SELECT_LIMITS = { maxFiles: 25, maxBytes: 120 * 1024, maxPerFile: 16 * 1024 };

const MANIFESTS = new Set([
  "package.json", "requirements.txt", "pyproject.toml", "go.mod", "Cargo.toml", "pom.xml", "build.gradle",
  "Gemfile", "composer.json", "docker-compose.yml", "Dockerfile",
]);
const ENTRY_RE = /(^|\/)(main|index|app|server|page|route|layout|api|handler|cli)\.[a-z]+$/i;
const LOGIC_DIR_RE = /(^|\/)(src|app|lib|api|server|backend|frontend|pages|components|services|routes|core)\//;
const LOW_VALUE_RE =
  /(^|\/)(test|tests|__tests__|spec|e2e|fixtures|mocks?|migrations|public|assets|static)\/|\.(test|spec)\.|\.d\.ts$|(^|\/)[^/]*config\.[a-z]+$|\.(json|ya?ml|toml|lock|txt|csv|svg|xml)$/i;

function score(f: ExtractedFile): number {
  const base = f.path.split("/").pop()!;
  if (/^readme(\.|$)/i.test(base)) return 1000 - f.path.split("/").length;
  if (MANIFESTS.has(base)) return 900 - f.path.split("/").length * 5;
  let s = 0;
  if (ENTRY_RE.test(f.path)) s += 300;
  if (LOGIC_DIR_RE.test(f.path)) s += 100;
  if (LOW_VALUE_RE.test(f.path)) s -= 400;
  if (f.lang === "Markdown" || f.lang === "Other") s -= 200;
  // Logic density proxy: bigger files carry more decisions, with diminishing returns.
  s += Math.min(200, Math.sqrt(f.loc) * 10);
  return s;
}

export interface SelectedFile {
  path: string;
  content: string; // with line numbers
  truncated: boolean;
}

export async function selectFiles(
  dir: string,
  files: ExtractedFile[],
): Promise<{ selected: SelectedFile[]; partialView: boolean }> {
  const ranked = [...files].sort((a, b) => score(b) - score(a));
  const selected: SelectedFile[] = [];
  let total = 0;
  for (const f of ranked) {
    if (selected.length >= SELECT_LIMITS.maxFiles || total >= SELECT_LIMITS.maxBytes) break;
    if (score(f) < -100) continue;
    let text = await readSafe(dir, f.path);
    if (text == null) continue;
    let truncated = false;
    const budget = Math.min(SELECT_LIMITS.maxPerFile, SELECT_LIMITS.maxBytes - total);
    if (text.length > budget) {
      text = text.slice(0, budget);
      truncated = true;
    }
    total += text.length;
    selected.push({ path: f.path, content: numberLines(text), truncated });
  }
  const partialView = selected.length < files.length || selected.some((s) => s.truncated);
  return { selected, partialView };
}

export function numberLines(text: string, start = 1): string {
  return text
    .split("\n")
    .map((l, i) => `${String(i + start).padStart(4)}| ${l}`)
    .join("\n");
}

/** Read a file inside `dir`, refusing anything that escapes it. */
export async function readSafe(dir: string, rel: string): Promise<string | null> {
  const root = path.resolve(dir);
  const target = path.resolve(root, rel);
  if (!target.startsWith(root + path.sep)) return null;
  try {
    return await readFile(target, "utf8");
  } catch {
    return null;
  }
}

/** Parse "L10-L42" / "10-42" / "L7" into a 1-based inclusive range. */
export function parseLines(lines: string): { start: number; end: number } | null {
  const m = /^L?(\d+)(?:\s*-\s*L?(\d+))?$/i.exec(lines.trim());
  if (!m) return null;
  const start = Number(m[1]);
  const end = m[2] ? Number(m[2]) : start;
  if (start < 1 || end < start) return null;
  return { start, end };
}

/** Snippet for a code reference (with some context), or null if the ref is invalid. */
export async function snippet(
  dir: string,
  ref: { path: string; lines: string },
  context = 3,
  maxLines = 60,
): Promise<{ path: string; start: number; end: number; code: string } | null> {
  const r = parseLines(ref.lines);
  const text = await readSafe(dir, ref.path);
  if (!r || text == null) return null;
  const all = text.split("\n");
  if (r.start > all.length) return null;
  const start = Math.max(1, r.start - context);
  const end = Math.min(all.length, r.end + context, start + maxLines - 1);
  return { path: ref.path, start, end, code: all.slice(start - 1, end).join("\n") };
}
