import { matchJobs, matchJobsForHiristCandidate, type MatchOptions } from "@/lib/matching/pipeline";
import { CandidateInputSchema } from "@/lib/profile/types";

export const maxDuration = 300;

/**
 * POST /api/match
 *   { profile: CandidateInput, useLLM?: boolean }   ← from an uploaded resume (edited by the user)
 *   { candidateId: number, useLLM?: boolean }       ← Hirist sample profile
 * Streams NDJSON: {"type":"progress",...} lines, then {"type":"result","run":...} or {"type":"error",...}.
 */
/** Job IDs the candidate already applied to (sent by the browser). Bad values are dropped; capped at 500. */
function parseExclude(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is number => Number.isInteger(x) && x > 0).slice(0, 500);
}

export async function POST(request: Request) {
  let body: { candidateId?: unknown; profile?: unknown; useLLM?: unknown; excludeJobIds?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const useLLM = body.useLLM !== false;
  const excludeJobIds = parseExclude(body.excludeJobIds);

  let start: (opts: MatchOptions) => ReturnType<typeof matchJobs>;
  if (body.profile !== undefined) {
    const parsed = CandidateInputSchema.safeParse(body.profile);
    if (!parsed.success) {
      return Response.json({ error: "Invalid profile", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
    }
    start = (opts) => matchJobs(parsed.data, { ...opts, excludeJobIds });
  } else {
    const candidateId = Number(body.candidateId);
    if (!Number.isInteger(candidateId) || candidateId <= 0) {
      return Response.json({ error: "Send a profile or a positive integer candidateId" }, { status: 400 });
    }
    start = (opts) => matchJobsForHiristCandidate(candidateId, { ...opts, excludeJobIds });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      try {
        const run = await start({
          useLLM,
          onProgress: (stage: string, detail?: string) => send({ type: "progress", stage, detail }),
        });
        send({ type: "result", run });
      } catch (err) {
        send({ type: "error", message: err instanceof Error ? err.message : String(err) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
