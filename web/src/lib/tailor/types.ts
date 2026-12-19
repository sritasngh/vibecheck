import { z } from "zod";

/** A resume tailored to one job. Built only from the candidate's own facts. */
export const TailoredResumeSchema = z.object({
  headline: z.string().describe("Role title to show under the name, close to the target job title but true to their experience"),
  summary: z.string().describe("2-3 sentences, under 60 words, aimed at this job, only facts from the profile"),
  skills: z.array(z.string()).describe("Up to 18 skills FROM THE PROFILE, most relevant to this job first"),
  experience: z.array(
    z.object({
      designation: z.string(),
      company: z.string(),
      period: z.string().describe("e.g. '2024 – Present'"),
      bullets: z
        .array(z.string())
        .describe("Up to 4 bullets reworded from the profile's highlights for this job. Never add numbers, tools or claims that aren't in the source."),
    }),
  ),
  projects: z.array(z.object({ name: z.string(), line: z.string().describe("One line, under 25 words") })),
  education: z.array(z.string()).describe("e.g. 'B.Tech, Computer Science, 2022'"),
  keywords_covered: z.array(z.string()).describe("JD keywords this resume now covers honestly"),
  keywords_missing: z.array(z.string()).describe("Important JD keywords the candidate genuinely lacks (not added to the resume)"),
});

export type TailoredResume = z.infer<typeof TailoredResumeSchema>;

export interface FactCheck {
  removedSkills: string[];
  flaggedBullets: { bullet: string; reason: string }[];
  removedRoles: string[];
}

export interface TailorResult {
  jobId: number;
  jobTitle: string;
  company: string | null;
  resume: TailoredResume;
  factCheck: FactCheck;
}
