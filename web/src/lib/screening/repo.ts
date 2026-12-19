import "server-only";
import { cacheGet, cacheSet } from "@/lib/cache";
import type { ScreeningSession } from "./types";

/**
 * If a submitted link is a public GitHub repo, pull a small digest (metadata,
 * top-level files, README) so the follow-up questions and the evaluation can
 * talk about the actual code. Only github.com is fetched: we build the API URL
 * ourselves, so a candidate-supplied URL can't make us request anything else.
 */
export interface RepoDigest {
  url: string;
  description: string | null;
  language: string | null;
  pushedAt: string | null;
  files: string[];
  readme: string;
}

const GH_RE = /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})(?:[/#?].*)?$/;

export function parseGithubRepo(url: string): { owner: string; repo: string } | null {
  const m = url.trim().match(GH_RE);
  if (!m) return null;
  return { owner: m[1], repo: m[2].replace(/\.git$/, "") };
}

async function gh<T>(p: string, accept = "application/vnd.github+json"): Promise<T | null> {
  const headers: Record<string, string> = { accept, "user-agent": "vibecheck-screening" };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  try {
    const res = await fetch(`https://api.github.com${p}`, { headers, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    return (accept.includes("raw") ? await res.text() : await res.json()) as T;
  } catch {
    return null;
  }
}

export async function repoDigest(url: string): Promise<RepoDigest | null> {
  const parsed = parseGithubRepo(url);
  if (!parsed) return null;
  const { owner, repo } = parsed;
  const cacheKey = `${owner}/${repo}`.toLowerCase();
  const hit = await cacheGet<RepoDigest & { cachedAt: number }>("repo-digest", cacheKey);
  if (hit && Date.now() - hit.cachedAt < 10 * 60_000) return hit;

  const meta = await gh<{ description: string | null; language: string | null; pushed_at: string | null }>(
    `/repos/${owner}/${repo}`,
  );
  if (!meta) return null;
  const [contents, readme] = await Promise.all([
    gh<{ name: string; type: string }[]>(`/repos/${owner}/${repo}/contents`),
    gh<string>(`/repos/${owner}/${repo}/readme`, "application/vnd.github.raw"),
  ]);
  const digest: RepoDigest = {
    url: `https://github.com/${owner}/${repo}`,
    description: meta.description,
    language: meta.language,
    pushedAt: meta.pushed_at,
    files: Array.isArray(contents) ? contents.map((c) => (c.type === "dir" ? `${c.name}/` : c.name)).slice(0, 60) : [],
    readme: (readme ?? "").slice(0, 5000),
  };
  await cacheSet("repo-digest", cacheKey, { ...digest, cachedAt: Date.now() });
  return digest;
}

/** Find the first GitHub link among submission fields and digest it. */
export async function digestFromSubmission(fields: Record<string, string>): Promise<RepoDigest | null> {
  for (const v of Object.values(fields)) {
    const m = v.match(/https?:\/\/(?:www\.)?github\.com\/[^\s)]+/);
    if (m) {
      const d = await repoDigest(m[0]);
      if (d) return d;
    }
  }
  return null;
}

/** The repo the interviewer and evaluator read: a fixed digest for sample candidates, GitHub otherwise. */
export async function repoForSession(s: ScreeningSession): Promise<RepoDigest | null> {
  if (s.demo?.repoDigest) return s.demo.repoDigest;
  return s.submission ? digestFromSubmission(s.submission.fields) : null;
}

export function formatDigest(d: RepoDigest | null): string {
  if (!d) return "(no readable public GitHub repo)";
  return `repo: ${d.url}
language: ${d.language ?? "?"} · last push: ${d.pushedAt ?? "?"}
description: ${d.description ?? "-"}
top-level files: ${d.files.join(", ") || "-"}
README (truncated):
${d.readme || "(no README)"}`;
}
