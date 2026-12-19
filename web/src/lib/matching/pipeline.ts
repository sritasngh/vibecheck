import "server-only";
import { DATA_AS_OF, getCandidate } from "@/lib/hirist/api";
import { llmEnabled } from "@/lib/llm/divyam";
import { appliedJobIds, fromHirist } from "@/lib/profile/from-hirist";
import type { CandidateInput } from "@/lib/profile/types";
import { enrichJobs } from "./enrich";
import { evaluateJob, verdictFor } from "./evaluate";
import { preScore } from "./prescore";
import { recallJobs } from "./recall";
import type { MatchRun, RankedJob } from "./types";

export interface MatchOptions {
  /** How many jobs to return. */
  topN?: number;
  /** How many pre-scored jobs get the (paid) LLM evaluation. */
  evaluateK?: number;
  /** Postings older than this (days before the data cut-off) are treated as probably closed. */
  maxAgeDays?: number;
  /** Fresh postings below this pre-score don't get priority over older ones. */
  minFreshFit?: number;
  /** Turn the LLM stage off (deterministic ranking only). */
  useLLM?: boolean;
  concurrency?: number;
  onProgress?: (stage: string, detail?: string) => void;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

/** Sample-profile mode: load a Hirist candidate and match. */
export async function matchJobsForHiristCandidate(
  candidateId: number,
  opts: MatchOptions & { excludeJobIds?: number[] } = {},
): Promise<MatchRun> {
  opts.onProgress?.("profile");
  const c = await getCandidate(candidateId, 100);
  // Hirist's own applications plus any the browser recorded.
  const excludeJobIds = [...new Set([...appliedJobIds(c), ...(opts.excludeJobIds ?? [])])];
  return matchJobs(fromHirist(c), { ...opts, excludeJobIds });
}

/**
 * Profile (from a resume or Hirist) → top N jobs.
 *   1. Recall   SQL skill overlap + full-text search per target role (+ Hirist matcher for sample profiles)
 *   2. Enrich   full JD, must-have skills, cities, recruiter funnel (2 SQL calls)
 *   3. Score    deterministic pre-score, "still open?" gate, keep the best K
 *   4. Evaluate LLM rubric per job (cached), rank by global score
 */
export async function matchJobs(
  candidate: CandidateInput,
  opts: MatchOptions & { excludeJobIds?: number[] } = {},
): Promise<MatchRun> {
  const started = Date.now();
  const topN = opts.topN ?? 15;
  const evaluateK = opts.evaluateK ?? 18;
  const useLLM = (opts.useLLM ?? true) && llmEnabled();
  const progress = opts.onProgress ?? (() => {});

  progress("recall");
  const hits = await recallJobs(candidate, opts.excludeJobIds);

  progress("enrich", `${hits.length} jobs`);
  const jobs = await enrichJobs(hits.map((h) => h.id));

  progress("score");
  const scored: RankedJob[] = hits
    .filter((h) => jobs.has(h.id))
    .map((h) => {
      const job = jobs.get(h.id)!;
      return {
        rank: 0,
        job,
        sources: h.sources,
        hirist: h.hirist,
        pre: preScore(candidate, job, DATA_AS_OF, h.hirist?.reasons),
        evaluation: null,
      };
    })
    .sort((a, b) => b.pre.score - a.pre.score);

  // "Still open?" gate (from career-ops): Hirist keeps very old postings "active".
  // Prefer fresh postings; fall back to older ones only if there aren't enough.
  const maxAge = opts.maxAgeDays ?? 120;
  // Freshness only wins when the job is still a decent fit (pre-score floor); a fresh
  // but irrelevant posting must not push out an older relevant one.
  const minFit = opts.minFreshFit ?? 60;
  const fresh = scored.filter((r) => r.pre.daysSincePosted <= maxAge && r.pre.score >= minFit);
  const rest = scored.filter((r) => !fresh.includes(r));
  const stale = scored.filter((r) => r.pre.daysSincePosted > maxAge);
  const want = useLLM ? Math.max(evaluateK, topN) : topN;
  const shortlist = [...fresh, ...rest].slice(0, want);

  let promptTokens = 0;
  let completionTokens = 0;
  let evalCacheHits = 0;
  let evalFailures = 0;

  if (useLLM) {
    let done = 0;
    progress("evaluate", `0/${shortlist.length}`);
    await mapLimit(shortlist, opts.concurrency ?? 4, async (r) => {
      try {
        const { evaluation, usage, cached } = await evaluateJob(candidate, r.job, r.pre);
        r.evaluation = { ...evaluation, verdict: verdictFor(evaluation.global_score) };
        promptTokens += usage.prompt_tokens;
        completionTokens += usage.completion_tokens;
        if (cached) evalCacheHits++;
      } catch (err) {
        evalFailures++;
        console.error(`evaluate job ${r.job.id} failed:`, err instanceof Error ? err.message : err);
      }
      progress("evaluate", `${++done}/${shortlist.length}`);
    });
    // Evaluated jobs first, by global score; pre-score breaks ties and orders failures.
    shortlist.sort((a, b) => {
      const ga = a.evaluation?.global_score ?? -1;
      const gb = b.evaluation?.global_score ?? -1;
      return gb - ga || b.pre.score - a.pre.score;
    });
  }

  const results = shortlist.slice(0, topN).map((r, i) => ({ ...r, rank: i + 1 }));

  return {
    candidate,
    results,
    stats: {
      recalled: hits.length,
      fromHiristMatch: hits.filter((h) => h.sources.includes("hirist_match")).length,
      fromSkills: hits.filter((h) => h.sources.includes("skills")).length,
      fromSearch: hits.filter((h) => h.sources.includes("search")).length,
      evaluated: useLLM ? shortlist.length - evalFailures : 0,
      evalCacheHits,
      evalFailures,
      staleSkipped: stale.filter((r) => !shortlist.includes(r)).length,
      promptTokens,
      completionTokens,
      ms: Date.now() - started,
      llm: useLLM,
      dataAsOf: DATA_AS_OF,
    },
  };
}
