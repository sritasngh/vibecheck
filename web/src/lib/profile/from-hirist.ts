import type { CandidateProfile } from "@/lib/hirist/types";
import type { CandidateInput } from "./types";

/** Sample-profile mode: turn a Hirist candidate into the matcher's input. */
export function fromHirist(c: CandidateProfile): CandidateInput {
  return {
    source: "hirist",
    key: `hirist:${c.id}`,
    hiristId: c.id,
    name: c.name,
    headline: c.headline ?? "",
    target_roles: c.headline ? [c.headline] : [],
    interests: [],
    total_experience_yrs: c.total_experience_yrs,
    functional_area: c.functional_area,
    current_city: c.current_city,
    preferred_cities: c.preferred_cities ?? [],
    open_to_relocate: Boolean(c.open_to_relocate),
    open_to_remote: true,
    current_ctc_lpa: c.current_ctc_lpa,
    expected_ctc_lpa: c.expected_ctc_lpa,
    notice_period: c.notice_period,
    skills: c.skills ?? [],
    work_history: (c.work_history ?? []).map((w) => ({
      designation: w.designation,
      company: w.company,
      start_year: w.start_year,
      end_year: w.end_year,
      is_current: Boolean(w.is_current),
      highlights: [],
    })),
    education: (c.education ?? []).map((e) => ({
      degree: e.degree,
      specialization: e.specialization,
      institute: e.institute,
      end_year: e.end_year,
    })),
    projects: [],
    certifications: [],
  };
}

/** Job ids this Hirist candidate already applied to (excluded from results). */
export function appliedJobIds(c: CandidateProfile): number[] {
  return (c.recent_applications ?? []).map((a) => a.job_id);
}
