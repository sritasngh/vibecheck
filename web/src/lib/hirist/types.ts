// Shapes returned by the Hirist MCP tools (observed 2026-12-19).

export interface CandidateSummary {
  id: number;
  name: string;
  headline: string;
  total_experience_yrs: number | null;
  current_company: string | null;
  current_city: string | null;
  current_ctc_lpa: number | null;
  expected_ctc_lpa: number | null;
  notice_period: string | null;
  highest_degree: string | null;
  last_active_on: string | null;
  skills: string | null; // comma-separated
}

export interface WorkHistoryItem {
  designation: string | null;
  company_id: number | null;
  company: string | null;
  start_year: number | null;
  end_year: number | null;
  is_current: number;
}

export interface EducationItem {
  institute: string | null;
  institute_kind: string | null;
  institute_tier: string | null;
  degree: string | null;
  specialization: string | null;
  course_type: string | null;
  start_year: number | null;
  end_year: number | null;
}

export interface CandidateProfile {
  id: number;
  name: string;
  gender: string | null;
  headline: string;
  total_experience_yrs: number | null;
  current_company: string | null;
  current_city: string | null;
  functional_area: string | null;
  functional_area_id: number | null;
  industry: string | null;
  current_ctc_lpa: number | null;
  expected_ctc_lpa: number | null;
  notice_period: string | null;
  highest_degree: string | null;
  graduation_year: number | null;
  open_to_relocate: number | null;
  career_break: number | null;
  last_active_on: string | null;
  skills: string[];
  preferred_cities: string[];
  work_history: WorkHistoryItem[];
  education: EducationItem[];
  applications_total?: number;
  recent_applications?: CandidateApplication[];
}

export interface CandidateApplication {
  job_id: number;
  title: string;
  company: string;
  status: string;
  applied_on: string;
}

/** One row from match_jobs_to_candidate. */
export interface HiristJobMatch {
  id: number;
  title: string;
  company: string;
  min_experience_yrs: number | null;
  max_experience_yrs: number | null;
  min_salary_lpa: number | null;
  max_salary_lpa: number | null;
  work_mode: string | null;
  posted_on: string;
  matched_skills: string[];
  cities: string;
  score: number;
  reasons: string[];
}

/** One row from search_jobs. */
export interface HiristJobSearchHit {
  id: number;
  title: string;
  company_id: number;
  company: string;
  min_experience_yrs: number | null;
  max_experience_yrs: number | null;
  min_salary_lpa: number | null;
  max_salary_lpa: number | null;
  work_mode: string | null;
  status: string;
  posted_on: string;
  applications_count: number;
  cities: string;
  skills: string;
}

export interface Paged<T> {
  results: T[];
  offset: number;
  has_more: boolean;
}

export interface SqlResult<T> {
  row_count: number;
  truncated: boolean;
  rows: T[];
}
