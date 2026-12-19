import { z } from "zod";

/**
 * The candidate as the matcher sees it. Built either from an uploaded resume
 * (parse-resume.ts) or from a Hirist candidate (from-hirist.ts).
 * Contact details are never part of it.
 */
export const CandidateInputSchema = z.object({
  source: z.enum(["resume", "hirist"]),
  /** Stable id for caching: resume text hash, or "hirist:<id>". */
  key: z.string().min(1).max(100),
  hiristId: z.number().int().positive().nullable(),
  name: z.string().max(120),
  headline: z.string().max(200),
  /** Roles the candidate wants next, e.g. ["AI Engineer", "Backend Engineer"]. Drives recall and goal alignment. */
  target_roles: z.array(z.string().max(80)).max(5),
  /** Domains, themes or tech they care about, e.g. ["fintech", "LLMs", "developer tools"]. */
  interests: z.array(z.string().max(60)).max(10),
  total_experience_yrs: z.number().min(0).max(60).nullable(),
  functional_area: z.string().max(120).nullable(),
  current_city: z.string().max(120).nullable(),
  preferred_cities: z.array(z.string().max(120)).max(15),
  open_to_relocate: z.boolean(),
  open_to_remote: z.boolean(),
  current_ctc_lpa: z.number().min(0).max(1000).nullable(),
  expected_ctc_lpa: z.number().min(0).max(1000).nullable(),
  notice_period: z.string().max(60).nullable(),
  skills: z.array(z.string().max(80)).max(80),
  work_history: z
    .array(
      z.object({
        designation: z.string().max(200).nullable(),
        company: z.string().max(200).nullable(),
        start_year: z.number().int().nullable(),
        end_year: z.number().int().nullable(),
        is_current: z.boolean(),
        highlights: z.array(z.string().max(300)).max(8),
      }),
    )
    .max(25),
  education: z
    .array(
      z.object({
        degree: z.string().max(200).nullable(),
        specialization: z.string().max(200).nullable(),
        institute: z.string().max(200).nullable(),
        end_year: z.number().int().nullable(),
      }),
    )
    .max(10),
  projects: z
    .array(z.object({ name: z.string().max(200), summary: z.string().max(400), tech: z.array(z.string().max(80)).max(15) }))
    .max(10),
  certifications: z.array(z.string().max(200)).max(15),
});

export type CandidateInput = z.infer<typeof CandidateInputSchema>;
