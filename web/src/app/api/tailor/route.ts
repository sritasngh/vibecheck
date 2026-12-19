import { z } from "zod";
import { CandidateInputSchema } from "@/lib/profile/types";
import { tailorResume } from "@/lib/tailor/tailor";

export const maxDuration = 120;

const Body = z.object({
  profile: CandidateInputSchema,
  jobId: z.number().int().positive(),
  resumeFocus: z.array(z.string().max(300)).max(10).optional(),
  gaps: z.array(z.string().max(300)).max(10).optional(),
});

/** POST /api/tailor { profile, jobId, resumeFocus?, gaps? } → TailorResult */
export async function POST(request: Request) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = Body.safeParse(json);
  if (!parsed.success) return Response.json({ error: "Invalid request", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  const { profile, jobId, resumeFocus, gaps } = parsed.data;
  try {
    return Response.json(await tailorResume(profile, jobId, { resumeFocus, gaps }));
  } catch (err) {
    console.error("tailor failed:", err);
    return Response.json({ error: err instanceof Error ? err.message : "Tailoring failed" }, { status: 500 });
  }
}
