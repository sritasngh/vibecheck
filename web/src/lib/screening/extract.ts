import "server-only";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import yauzl from "yauzl";
import type { Archive, ExtractedFile, SkipReason } from "./types";

/**
 * Safe zip extraction for untrusted candidate uploads.
 * - streaming (yauzl), never shells out
 * - zip-slip, absolute path and symlink rejection
 * - zip-bomb limits (entries, per-file, total, compression ratio)
 * - ignores deps/build output/binaries; never stores .env contents
 */
export const LIMITS = {
  maxZipBytes: 25 * 1024 * 1024,
  maxEntries: 5000,
  maxFileBytes: 1024 * 1024,
  maxTotalDeclared: 200 * 1024 * 1024,
  maxTotalWritten: 60 * 1024 * 1024,
  maxRatio: 100,
  ratioMinBytes: 64 * 1024,
};

const IGNORED_DIRS = new Set([
  "node_modules", ".git", ".hg", ".svn", "dist", "build", "out", ".next", ".nuxt", ".turbo", ".vercel",
  ".cache", "coverage", "venv", ".venv", "env", "__pycache__", ".pytest_cache", ".mypy_cache", "target",
  "vendor", ".idea", ".vscode", "__MACOSX", ".gradle", "Pods", ".expo",
]);
const IGNORED_FILES = new Set([
  ".DS_Store", "Thumbs.db", "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lockb", "poetry.lock",
  "Pipfile.lock", "Cargo.lock", "composer.lock", "Gemfile.lock", "go.sum",
]);
const BINARY_EXT = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "ico", "bmp", "tiff", "psd", "svgz", "mp3", "mp4", "mov", "avi", "webm",
  "wav", "ogg", "flac", "woff", "woff2", "ttf", "otf", "eot", "pdf", "zip", "gz", "tgz", "tar", "rar", "7z",
  "jar", "war", "class", "exe", "dll", "so", "dylib", "o", "a", "bin", "pyc", "wasm", "sqlite", "db", "map",
]);

const LANG_BY_EXT: Record<string, string> = {
  ts: "TypeScript", tsx: "TypeScript", js: "JavaScript", jsx: "JavaScript", mjs: "JavaScript", cjs: "JavaScript",
  mts: "TypeScript", py: "Python", go: "Go", rs: "Rust", java: "Java", kt: "Kotlin", rb: "Ruby", php: "PHP",
  cs: "C#", cpp: "C++", cc: "C++", c: "C", h: "C", swift: "Swift", dart: "Dart", scala: "Scala",
  vue: "Vue", svelte: "Svelte", html: "HTML", css: "CSS", scss: "CSS", sql: "SQL", sh: "Shell",
  md: "Markdown", json: "JSON", yaml: "YAML", yml: "YAML", toml: "TOML", prisma: "Prisma", graphql: "GraphQL",
};

export class ExtractError extends Error {}

export function langOf(p: string): string {
  const ext = p.split(".").pop()?.toLowerCase() ?? "";
  return LANG_BY_EXT[ext] ?? "Other";
}

export function isZipMagic(buf: Uint8Array): boolean {
  return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
}

/** Normalise an entry name; returns null when unsafe. */
export function safeRelPath(name: string): string | null {
  if (name.includes("\0")) return null;
  const n = name.replace(/\\/g, "/");
  if (n.startsWith("/") || /^[A-Za-z]:/.test(n)) return null;
  const parts = n.split("/").filter((p) => p && p !== ".");
  if (parts.some((p) => p === "..")) return null;
  return parts.join("/");
}

function classify(rel: string): SkipReason | null {
  const parts = rel.split("/");
  const base = parts[parts.length - 1];
  if (parts.slice(0, -1).some((d) => IGNORED_DIRS.has(d))) return "ignored_dir";
  if (IGNORED_FILES.has(base) || base.startsWith("._")) return "ignored_file";
  if (/^\.env(\..*)?$/.test(base) && !/\.(example|sample|template)$/.test(base)) return "secret";
  const ext = base.includes(".") ? base.split(".").pop()!.toLowerCase() : "";
  if (BINARY_EXT.has(ext) || /\.min\.(js|css)$/.test(base)) return "binary";
  return null;
}

function openZip(file: string): Promise<yauzl.ZipFile> {
  return new Promise((res, rej) =>
    yauzl.open(file, { lazyEntries: true, autoClose: false, strictFileNames: false, validateEntrySizes: true }, (e, z) =>
      e || !z ? rej(new ExtractError(`Not a valid zip: ${e?.message ?? "unknown"}`)) : res(z),
    ),
  );
}

function readAllEntries(z: yauzl.ZipFile): Promise<yauzl.Entry[]> {
  return new Promise((res, rej) => {
    const out: yauzl.Entry[] = [];
    z.on("entry", (e: yauzl.Entry) => {
      out.push(e);
      if (out.length > LIMITS.maxEntries) {
        rej(new ExtractError(`Zip has more than ${LIMITS.maxEntries} entries. Remove node_modules/build output and re-zip.`));
        return;
      }
      z.readEntry();
    });
    z.on("end", () => res(out));
    z.on("error", (e) =>
      rej(
        new ExtractError(
          /invalid (relative path|characters|absolute path)/i.test(e.message)
            ? `Zip contains an unsafe file path and was rejected (${e.message}). Re-zip your project folder normally.`
            : `Corrupt zip: ${e.message}`,
        ),
      ),
    );
    z.readEntry();
  });
}

function readEntry(z: yauzl.ZipFile, e: yauzl.Entry, max: number): Promise<Buffer> {
  return new Promise((res, rej) => {
    z.openReadStream(e, (err, stream) => {
      if (err || !stream) return rej(new ExtractError(`Cannot read ${e.fileName}: ${err?.message}`));
      const chunks: Buffer[] = [];
      let n = 0;
      stream.on("data", (c: Buffer) => {
        n += c.length;
        if (n > max) {
          stream.destroy();
          rej(new ExtractError(`Entry ${e.fileName} exceeds declared size`));
          return;
        }
        chunks.push(c);
      });
      stream.on("end", () => res(Buffer.concat(chunks)));
      stream.on("error", (x) => rej(new ExtractError(`Corrupt entry ${e.fileName}: ${x.message}`)));
    });
  });
}

/** Extract `zipPath` into `destDir`. Returns file list + skipped entries. */
export async function extractZip(
  zipPath: string,
  destDir: string,
): Promise<Required<Pick<Archive, "files" | "skipped" | "flags">> & { oldestMtime?: string }> {
  const z = await openZip(zipPath);
  try {
    const entries = await readAllEntries(z);
    const skipped: { path: string; reason: SkipReason }[] = [];
    const flags: string[] = [];

    let declared = 0;
    const candidates: { e: yauzl.Entry; rel: string }[] = [];
    for (const e of entries) {
      if (e.fileName.endsWith("/")) continue; // directory
      const rel = safeRelPath(e.fileName);
      const mode = (e.externalFileAttributes >>> 16) & 0o170000;
      if (!rel || mode === 0o120000) {
        skipped.push({ path: e.fileName.slice(0, 200), reason: "unsafe_path" });
        continue;
      }
      declared += e.uncompressedSize;
      if (declared > LIMITS.maxTotalDeclared) throw new ExtractError("Zip expands beyond 200 MB. Upload source only.");
      if (
        e.uncompressedSize > LIMITS.ratioMinBytes &&
        e.compressedSize > 0 &&
        e.uncompressedSize / e.compressedSize > LIMITS.maxRatio
      ) {
        throw new ExtractError(`Suspicious compression ratio in ${rel}. Upload rejected.`);
      }
      candidates.push({ e, rel });
    }

    // Strip a single shared top-level folder (the usual "my-project/..." layout).
    const tops = new Set(candidates.map((c) => c.rel.split("/")[0]));
    const onlyTop = tops.size === 1 ? [...tops][0] : "";
    const strip =
      onlyTop && !IGNORED_DIRS.has(onlyTop) && candidates.every((c) => c.rel.includes("/")) ? onlyTop + "/" : "";

    await rm(destDir, { recursive: true, force: true });
    await mkdir(destDir, { recursive: true });
    const root = path.resolve(destDir);

    const files: ExtractedFile[] = [];
    let written = 0;
    let oldest: Date | undefined;
    for (const { e, rel: full } of candidates) {
      const rel = strip ? full.slice(strip.length) : full;
      const reason = classify(rel);
      if (reason) {
        if (reason === "secret") flags.push(`Secrets file included in zip (${rel}); contents not stored`);
        skipped.push({ path: rel, reason });
        continue;
      }
      if (e.uncompressedSize > LIMITS.maxFileBytes) {
        skipped.push({ path: rel, reason: "too_large" });
        continue;
      }
      if (written + e.uncompressedSize > LIMITS.maxTotalWritten) {
        skipped.push({ path: rel, reason: "limit" });
        continue;
      }
      const buf = await readEntry(z, e, LIMITS.maxFileBytes);
      if (buf.subarray(0, 8192).includes(0)) {
        skipped.push({ path: rel, reason: "binary" });
        continue;
      }
      const target = path.resolve(root, rel);
      if (!target.startsWith(root + path.sep)) {
        skipped.push({ path: rel, reason: "unsafe_path" });
        continue;
      }
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, buf, { mode: 0o644 });
      written += buf.length;
      const text = buf.toString("utf8");
      files.push({ path: rel, bytes: buf.length, loc: text ? text.split("\n").length : 0, lang: langOf(rel) });
      const m = e.getLastModDate();
      if (!Number.isNaN(m.getTime()) && (!oldest || m < oldest)) oldest = m;
    }

    if (files.length === 0) {
      throw new ExtractError(
        "No source files found in the zip (only dependencies, build output or binaries). Zip your project source and re-upload.",
      );
    }
    if (entries.some((e) => /\.(zip|tar|tgz|gz|rar|7z)$/i.test(e.fileName))) {
      flags.push("Nested archive found and not extracted");
    }
    files.sort((a, b) => a.path.localeCompare(b.path));
    return { files, skipped, flags, oldestMtime: oldest?.toISOString() };
  } finally {
    z.close();
  }
}
