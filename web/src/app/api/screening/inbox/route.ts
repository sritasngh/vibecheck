import { listSessions } from "@/lib/screening/store";
import type { InboxItem } from "@/lib/screening/types";

/**
 * GET /api/screening/inbox → the candidate's screening rounds (Screening tab).
 * Demo assumption: one signed-in candidate, already shortlisted. Only
 * candidate-safe fields are returned, never the review token or rubric.
 */
export async function GET() {
  const items: InboxItem[] = (await listSessions()).map((s) => ({
    id: s.id,
    createdAt: s.createdAt,
    candidateName: s.candidate.name,
    job: { id: s.plan.job.id, title: s.plan.job.title, company: s.plan.job.company },
    mode: s.plan.mode,
    durationMin: s.plan.durationMin,
    status: s.status,
    roleSummary: s.plan.role_summary,
  }));
  return Response.json(items);
}
