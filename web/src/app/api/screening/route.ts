import { z } from "zod";
import { isRecruiter } from "@/lib/screening/auth";
import { createSession } from "@/lib/screening/session";
import { errorResponse } from "@/lib/screening/http";
import { listSessions } from "@/lib/screening/store";
import { MODE_LABEL, SCREEN_MODES } from "@/lib/screening/types";

export const maxDuration = 120;

const Body = z.object({
  jobId: z.number().int().positive(),
  candidateName: z.string().trim().min(1).max(80),
  candidateEmail: z.email().max(200).nullable().optional(),
  hiristCandidateId: z.number().int().positive().nullable().optional(),
  mode: z.enum(SCREEN_MODES).optional(),
  /** Short stage-demo round: 10 min, 3 follow-ups, repo pre-filled from DEMO_REPO_URL. */
  demo: z.boolean().optional(),
});

/**
 * POST /api/screening { jobId, candidateName, candidateEmail?, hiristCandidateId?, mode?, demo? }
 * The invite "email" is simulated: it shows up in the candidate's Screening tab (/candidate/screening).
 * Creates an invite. The plan (mode, challenge, rubric) is generated once per
 * job and reused for every candidate of that job.
 * → { id, reviewId, inviteUrl, reviewUrl, mode, challengeTitle }
 */
export async function POST(request: Request) {
  if (!(await isRecruiter(request))) return Response.json({ error: "Recruiter login required" }, { status: 401 });
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = Body.safeParse(json);
  if (!parsed.success) return Response.json({ error: "Invalid request", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  try {
    const s = await createSession(parsed.data);
    const origin = new URL(request.url).origin;
    return Response.json({
      id: s.id,
      reviewId: s.reviewId,
      inviteUrl: `${origin}/screen/${s.id}`,
      reviewUrl: `${origin}/screening/${s.reviewId}`,
      mode: s.plan.mode,
      modeLabel: MODE_LABEL[s.plan.mode],
      challengeTitle: s.plan.challenge?.title ?? null,
      durationMin: s.plan.durationMin,
    });
  } catch (err) {
    return errorResponse(err, "create screening failed");
  }
}

/** GET /api/screening: recruiter list of sessions (exposes review keys, so recruiter-only). */
export async function GET(request: Request) {
  if (!(await isRecruiter(request))) return Response.json({ error: "Recruiter login required" }, { status: 401 });
  const all = await listSessions();
  return Response.json(
    all.map((s) => ({
      id: s.id,
      reviewId: s.reviewId,
      createdAt: s.createdAt,
      candidate: s.candidate,
      job: { id: s.plan.job.id, title: s.plan.job.title, company: s.plan.job.company },
      mode: s.plan.mode,
      status: s.status,
      helpCount: s.help.length,
      overall: s.evaluation?.overall ?? null,
      recommendation: s.evaluation?.recommendation ?? null,
      demo: s.demo?.kind ?? null,
    })),
  );
}
