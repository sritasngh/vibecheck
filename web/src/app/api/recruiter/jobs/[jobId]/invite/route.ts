import { z } from "zod";
import { isRecruiter } from "@/lib/screening/auth";
import { errorResponse } from "@/lib/screening/http";
import { createSession } from "@/lib/screening/session";
import { listSessionsByJob } from "@/lib/screening/store";

export const maxDuration = 300;

const Body = z.object({
  candidates: z
    .array(z.object({ name: z.string().trim().min(1).max(80), hiristId: z.number().int().positive() }))
    .min(1)
    .max(25),
});

/**
 * POST /api/recruiter/jobs/:jobId/invite { candidates: [{ name, hiristId }] }
 * Bridges the 24h ranking to the AI screening round: one session per candidate.
 * Candidates already invited to this job are skipped. Invites are simulated: they
 * appear in the candidate's Screening tab; nothing is emailed.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/recruiter/jobs/[jobId]/invite">) {
  const jobId = Number((await ctx.params).jobId);
  if (!Number.isInteger(jobId) || jobId <= 0) return Response.json({ error: "Invalid job id" }, { status: 400 });
  if (!(await isRecruiter(request, jobId))) return Response.json({ error: "Unauthorized" }, { status: 401 });
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = Body.safeParse(json);
  if (!parsed.success) return Response.json({ error: "Invalid request", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });

  const origin = new URL(request.url).origin;
  const existing = new Map(
    (await listSessionsByJob(jobId)).filter((s) => s.candidate.hiristId).map((s) => [s.candidate.hiristId!, s]),
  );
  const results: { hiristId: number; name: string; status: "created" | "already_invited" | "failed"; inviteUrl?: string; reviewUrl?: string; error?: string }[] = [];
  // Sequential on purpose: the first call generates the job's plan (one LLM call), the rest reuse the cached plan.
  for (const c of parsed.data.candidates) {
    const prev = existing.get(c.hiristId);
    if (prev) {
      results.push({ hiristId: c.hiristId, name: c.name, status: "already_invited", inviteUrl: `${origin}/screen/${prev.id}`, reviewUrl: `${origin}/screening/${prev.reviewId}` });
      continue;
    }
    try {
      const s = await createSession({ jobId, candidateName: c.name, hiristCandidateId: c.hiristId });
      existing.set(c.hiristId, s);
      results.push({ hiristId: c.hiristId, name: c.name, status: "created", inviteUrl: `${origin}/screen/${s.id}`, reviewUrl: `${origin}/screening/${s.reviewId}` });
    } catch (err) {
      if (results.length === 0) return errorResponse(err, "invite failed"); // plan generation failed: nothing will work
      results.push({ hiristId: c.hiristId, name: c.name, status: "failed", error: err instanceof Error ? err.message : String(err) });
    }
  }
  return Response.json({ jobId, shortlistUrl: `${origin}/recruiter/jobs/${jobId}`, results });
}
