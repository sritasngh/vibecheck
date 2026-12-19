import "server-only";
import { listSessions } from "./store";
import type { Evaluation, ScreeningSession } from "./types";

/**
 * Per-job ranked shortlist of completed screening rounds.
 * Ranking: overall score (fixed rubric) → fewer help requests → earlier completion.
 * Flags are factual and computed here, not by the LLM.
 */

const REC_ORDER: Record<Evaluation["recommendation"], number> = { shortlist: 0, maybe: 1, reject: 2 };

export interface ShortlistRow {
  rank: number;
  sessionId: string;
  reviewId: string;
  candidate: string; // real name, or anonymised for shared views
  hiristId: number | null;
  overall: number;
  recommendation: Evaluation["recommendation"];
  confidence: Evaluation["confidence"];
  headline: string;
  rubric: Evaluation["rubric"];
  strengths: string[];
  concerns: string[];
  helpTotal: number;
  flags: string[];
  links: { label: string; url: string; reachable: boolean | null }[];
  completedAt: string | null;
}

export interface PendingRow {
  sessionId: string;
  candidate: string;
  status: ScreeningSession["status"];
  note: string | null;
}

export function anonymise(s: ScreeningSession): string {
  return `Candidate ${s.id.slice(0, 6).toUpperCase()}`;
}

/** Normalise a submitted URL so the same repo submitted twice is caught (case, trailing slash, .git). */
function repoKey(url: string): string | null {
  const m = url.trim().match(/^https?:\/\/(?:www\.)?github\.com\/([^/\s]+)\/([^/\s#?]+)/i);
  return m ? `${m[1]}/${m[2].replace(/\.git$/, "")}`.toLowerCase() : null;
}

function submittedRepos(s: ScreeningSession): string[] {
  return Object.values(s.submission?.fields ?? {})
    .map(repoKey)
    .filter((k): k is string => k !== null);
}

export async function getShortlist(jobId: number, opts: { anonymous?: boolean } = {}) {
  const everyone = await listSessions();
  const forJob = everyone.filter((s) => s.plan.job.id === jobId);

  // Same repo submitted by another candidate (any job): a strong integrity signal.
  const repoOwners = new Map<string, Set<string>>();
  for (const s of everyone) for (const r of submittedRepos(s)) repoOwners.set(r, (repoOwners.get(r) ?? new Set()).add(s.id));

  const name = (s: ScreeningSession) => (opts.anonymous ? anonymise(s) : s.candidate.name);

  const ranked = forJob
    .filter((s): s is ScreeningSession & { evaluation: Evaluation } => s.evaluation !== null)
    .sort(
      (a, b) =>
        b.evaluation.overall - a.evaluation.overall ||
        REC_ORDER[a.evaluation.recommendation] - REC_ORDER[b.evaluation.recommendation] ||
        a.help.length - b.help.length ||
        (a.completedAt ?? "").localeCompare(b.completedAt ?? ""),
    )
    .map<ShortlistRow>((s, i) => {
      const e = s.evaluation;
      const deliverables = s.plan.challenge?.deliverables ?? [];
      const flags: string[] = [];
      if (e.critical_red_flag) flags.push("Critical red flag");
      for (const f of e.red_flags ?? []) flags.push(f);
      if (s.submission?.late) flags.push("Submitted late");
      if (s.submission?.autoSubmitted) flags.push("Auto-submitted at timeout");
      for (const r of submittedRepos(s)) {
        const others = (repoOwners.get(r)?.size ?? 1) - 1;
        if (others > 0) flags.push(`Same repo (${r}) submitted in ${others} other session${others > 1 ? "s" : ""}`);
      }
      const links = deliverables
        .filter((d) => d.kind === "url" && s.submission?.fields[d.key])
        .map((d) => {
          const check = s.submission?.linkChecks?.[d.key];
          if (check && !check.reachable) flags.push(`${d.label} was unreachable when checked`);
          return { label: d.label, url: s.submission!.fields[d.key], reachable: check ? check.reachable : null };
        });
      return {
        rank: i + 1,
        sessionId: s.id,
        reviewId: opts.anonymous ? "" : s.reviewId,
        candidate: name(s),
        hiristId: opts.anonymous ? null : s.candidate.hiristId,
        overall: e.overall,
        recommendation: e.recommendation,
        confidence: e.confidence,
        headline: e.headline,
        rubric: e.rubric,
        strengths: e.strengths,
        concerns: e.concerns,
        helpTotal: s.help.length,
        flags,
        links,
        completedAt: s.completedAt,
      };
    });

  const pending: PendingRow[] = forJob
    .filter((s) => s.evaluation === null)
    .map((s) => ({
      sessionId: s.id,
      candidate: name(s),
      status: s.status,
      note: s.status === "completed" ? "Completed; evaluation pending" : null,
    }));

  const job = forJob[0]?.plan.job ?? null;
  return { job, ranked, pending };
}

export function toCsv(rows: ShortlistRow[]): string {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`;
  const criteria = [...new Set(rows.flatMap((r) => r.rubric.map((c) => c.criterion)))];
  const header = ["rank", "candidate", "overall", "recommendation", "confidence", ...criteria, "help_requests", "links", "flags", "headline"];
  const lines = rows.map((r) => {
    const byCrit = new Map(r.rubric.map((c) => [c.criterion, c.score]));
    return [
      r.rank,
      r.candidate,
      r.overall,
      r.recommendation,
      r.confidence,
      ...criteria.map((c) => byCrit.get(c) ?? ""),
      r.helpTotal,
      r.links.map((l) => l.url).join(" "),
      r.flags.join("; "),
      r.headline,
    ]
      .map(esc)
      .join(",");
  });
  return [header.map(esc).join(","), ...lines].join("\n");
}
