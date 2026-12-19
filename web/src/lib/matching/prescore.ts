import type { CandidateInput } from "@/lib/profile/types";
import { normSkill, skillSet } from "./skills";
import type { EnrichedJob, Flag, PreScore } from "./types";

/**
 * Stage 3: deterministic pre-score (0–100). Free, explainable, reproducible.
 * Unlike Hirist's matcher it weighs must-have skills, posting freshness and
 * whether recruiters on this job actually review applications.
 */
export const WEIGHTS = {
  mustHaves: 20,
  skills: 20,
  role: 12,
  experience: 13,
  location: 10,
  salary: 10,
  freshness: 7,
  responsiveness: 4,
  interests: 4,
} as const;

// Words that say nothing about the kind of role.
const GENERIC = new Set(
  "engineer engineers developer developers senior sr junior jr lead principal staff associate software sde ii iii iv i l1 l2 l3 specialist consultant professional yrs years the and of with for to in at a an or".split(" "),
);

function roleTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/\(.*?yrs?\)/g, " ")
    .replace(/[^a-z0-9+#. ]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !GENERIC.has(t));
}

/** Overlap of a role phrase with the job title (0–1). */
function phraseRelevance(phrase: string, theirs: Set<string>): number {
  const mine = new Set(roleTokens(phrase));
  if (mine.size === 0) return 0;
  let hit = 0;
  for (const t of mine) if (theirs.has(t)) hit++;
  return hit / mine.size;
}

/**
 * How close the job's title is to the roles the candidate WANTS (target roles),
 * with a smaller credit for what they do now (headline, recent designations).
 */
function roleRelevance(candidate: CandidateInput, job: EnrichedJob): number {
  const theirs = new Set(roleTokens(`${job.title} ${job.designation ?? ""}`));
  const target = Math.max(0, ...candidate.target_roles.map((r) => phraseRelevance(r, theirs)));
  const recent = [candidate.headline, ...candidate.work_history.slice(0, 2).map((w) => w.designation ?? "")];
  const current = Math.max(0, ...recent.map((r) => phraseRelevance(r ?? "", theirs)));
  if (candidate.target_roles.length === 0) return current || 0.3;
  return Math.max(target, 0.6 * current);
}

/** Share of the candidate's interests mentioned in the job (title, description, skills). */
function interestMatch(candidate: CandidateInput, job: EnrichedJob): { score: number; hits: string[] } {
  if (candidate.interests.length === 0) return { score: 0.5, hits: [] };
  const hay = `${job.title} ${job.designation ?? ""} ${job.functional_area ?? ""} ${job.skills.map((s) => s.name).join(" ")} ${job.description}`.toLowerCase();
  const hits = candidate.interests.filter((i) => {
    const words = i.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
    return words.length > 0 && words.every((w) => hay.includes(w));
  });
  return { score: Math.min(1, hits.length / Math.min(2, candidate.interests.length)), hits };
}

/** Baseline share of 2026 applications a recruiter acted on (Hirist data: ~15%). */
const BASELINE_REVIEW_RATE = 0.15;

const ANYWHERE = /anywhere|any location|metros|multiple locations/i;

// Metro regions, mirroring Hirist's city expansion for the common cases.
const METROS: string[][] = [
  ["delhi", "new delhi", "noida", "greater noida", "gurgaon", "gurugram", "faridabad", "ghaziabad", "delhi ncr"],
  ["mumbai", "navi mumbai", "thane"],
  ["bengaluru", "bangalore"],
  ["chennai", "madras"],
  ["kolkata", "calcutta"],
];

function cityTokens(city: string): string[] {
  return city
    .toLowerCase()
    .split("/")
    .map((c) => c.trim())
    .filter(Boolean);
}

function expand(city: string): Set<string> {
  const out = new Set<string>();
  for (const t of cityTokens(city)) {
    out.add(t);
    for (const metro of METROS) if (metro.includes(t)) metro.forEach((m) => out.add(m));
  }
  return out;
}

function daysBetween(fromIso: string, toIso: string): number {
  const ms = new Date(`${toIso}T00:00:00Z`).getTime() - new Date(`${fromIso}T00:00:00Z`).getTime();
  return Math.max(0, Math.round(ms / 86_400_000));
}

export function preScore(
  candidate: CandidateInput,
  job: EnrichedJob,
  dataAsOf: string,
  hiristReasons: string[] = [],
): PreScore {
  const flags: Flag[] = [];
  const have = skillSet(candidate.skills);

  // Skills and must-haves.
  const matchedSkills = job.skills.filter((s) => have.has(normSkill(s.name))).map((s) => s.name);
  const missingSkills = job.skills.filter((s) => !have.has(normSkill(s.name))).map((s) => s.name);
  const mustHaves = job.skills.filter((s) => s.mustHave);
  const missingMustHaves = mustHaves.filter((s) => !have.has(normSkill(s.name))).map((s) => s.name);
  // Half "share of the job's skills you have", half "how many of your skills it uses":
  // stops 3-skill generic postings from beating specialised ones.
  const skills = job.skills.length
    ? 0.5 * (matchedSkills.length / job.skills.length) + 0.5 * Math.min(1, matchedSkills.length / 6)
    : 0.5;
  const role = roleRelevance(candidate, job);
  const interest = interestMatch(candidate, job);
  if (interest.hits.length) flags.push({ kind: "good", label: `Matches your interest: ${interest.hits.slice(0, 2).join(", ")}` });
  const mustHaveScore = mustHaves.length ? (mustHaves.length - missingMustHaves.length) / mustHaves.length : skills;
  if (mustHaves.length && missingMustHaves.length === 0) flags.push({ kind: "good", label: "All must-have skills" });
  if (missingMustHaves.length) flags.push({ kind: "warn", label: `Missing must-have: ${missingMustHaves.slice(0, 3).join(", ")}` });

  // Experience.
  const exp = candidate.total_experience_yrs;
  const lo = job.min_experience_yrs;
  const hi = job.max_experience_yrs;
  let experience = 0.5;
  if (exp !== null && exp !== undefined) {
    const inRange = (lo === null || exp >= lo) && (hi === null || exp <= hi);
    const near = (lo === null || exp >= lo - 1) && (hi === null || exp <= hi + 1);
    experience = inRange ? 1 : near ? 0.5 : 0;
    if (!inRange && lo !== null && exp < lo) flags.push({ kind: "warn", label: `Asks ${lo}+ yrs, you have ${exp}` });
    if (!inRange && hi !== null && exp > hi) flags.push({ kind: "warn", label: `Possibly junior for you (max ${hi} yrs)` });
  }

  // Location.
  const wanted = new Set<string>();
  for (const c of [candidate.current_city ?? "", ...(candidate.preferred_cities ?? [])]) {
    if (c) expand(c).forEach((t) => wanted.add(t));
  }
  const remote =
    candidate.open_to_remote &&
    ((job.work_mode ?? "").toLowerCase() === "remote" || job.cities.some((c) => ANYWHERE.test(c)));
  const cityHit = job.cities.some((c) => [...expand(c)].some((t) => wanted.has(t)));
  const hiristSaysCity = hiristReasons.some((r) => /preferred\/current city|remote|anywhere/i.test(r));
  let location = remote || cityHit || hiristSaysCity ? 1 : candidate.open_to_relocate ? 0.4 : 0;
  if (job.cities.length === 0 && !remote) location = 0.5;
  // No city given (common for resumes): don't punish or reward location.
  if (wanted.size === 0 && !remote) location = 0.5;
  if (remote) flags.push({ kind: "good", label: "Remote / any location" });
  else if (location < 1 && job.cities.length && wanted.size > 0) flags.push({ kind: "warn", label: `Not in your cities (${job.cities.slice(0, 2).join(", ")})` });

  // Salary.
  const expected = candidate.expected_ctc_lpa;
  const current = candidate.current_ctc_lpa;
  let salary = 0.5;
  if (job.max_salary_lpa && expected) {
    salary = job.max_salary_lpa >= expected ? 1 : job.max_salary_lpa >= 0.85 * expected ? 0.6 : 0.1;
    if (salary === 1) flags.push({ kind: "good", label: `Pays up to ${job.max_salary_lpa} LPA (you want ${expected})` });
    if (current && job.max_salary_lpa < current) flags.push({ kind: "bad", label: `Max ${job.max_salary_lpa} LPA is below your current ${current}` });
  }

  // Freshness, relative to the dataset's last day.
  const daysSincePosted = daysBetween(job.posted_on, dataAsOf);
  const freshness =
    daysSincePosted <= 14 ? 1 : daysSincePosted <= 30 ? 0.8 : daysSincePosted <= 60 ? 0.5 : daysSincePosted <= 120 ? 0.25 : 0.1;
  if (daysSincePosted <= 7) flags.push({ kind: "good", label: "Posted this week" });
  if (daysSincePosted > 120) flags.push({ kind: "warn", label: `Posted ${Math.round(daysSincePosted / 30)} months ago` });

  // Recruiter responsiveness: do applications on this job get looked at?
  const f = job.funnel;
  const reviewRate = f.total >= 5 ? f.reviewed / f.total : null;
  let responsiveness = 0.5;
  if (reviewRate !== null) {
    responsiveness = Math.min(1, reviewRate / (2 * BASELINE_REVIEW_RATE));
    if (reviewRate >= 0.3) flags.push({ kind: "good", label: `Recruiter reviews ${Math.round(reviewRate * 100)}% of applicants` });
    if (f.shortlisted > 0) flags.push({ kind: "good", label: `${f.shortlisted} shortlisted so far` });
    if (f.reviewed === 0 && f.total >= 15 && daysSincePosted > 30)
      flags.push({ kind: "bad", label: `0 of ${f.total} applicants reviewed — possible ghost job` });
  }
  if (f.total > 300) flags.push({ kind: "warn", label: `Crowded: ${f.total} applicants` });

  const components = {
    mustHaves: mustHaveScore,
    skills,
    role,
    experience,
    location,
    salary,
    freshness,
    responsiveness,
    interests: interest.score,
  };
  const score = Math.round(
    (Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]).reduce((sum, k) => sum + WEIGHTS[k] * components[k], 0),
  );

  return {
    score,
    components,
    matchedSkills,
    missingMustHaves,
    missingSkills,
    daysSincePosted,
    reviewRate,
    flags,
  };
}
