import { normSkill } from "@/lib/matching/skills";
import type { CandidateInput } from "@/lib/profile/types";
import type { FactCheck, TailoredResume } from "./types";

/**
 * No-fabrication check (idea from career-ops' verify-cv-facts): the tailored resume
 * may reorder and reword, but every skill, employer and number must trace back to
 * the candidate's own profile. Violations are removed (skills, roles) or flagged (bullets).
 */
export function verifyResume(profile: CandidateInput, resume: TailoredResume): { resume: TailoredResume; factCheck: FactCheck } {
  const sourceText = JSON.stringify({
    skills: profile.skills,
    work: profile.work_history,
    projects: profile.projects,
    certifications: profile.certifications,
    education: profile.education,
    headline: profile.headline,
  }).toLowerCase();

  // Skills: must be in the profile's skill list, or at least mentioned somewhere in the source.
  const known = new Set(profile.skills.map(normSkill));
  const removedSkills: string[] = [];
  const skills = resume.skills.filter((s) => {
    const ok = known.has(normSkill(s)) || sourceText.includes(s.toLowerCase());
    if (!ok) removedSkills.push(s);
    return ok;
  });

  // Roles: company must exist in the work history.
  const companies = profile.work_history.map((w) => (w.company ?? "").toLowerCase()).filter(Boolean);
  const removedRoles: string[] = [];
  const experience = resume.experience.filter((e) => {
    const c = e.company.toLowerCase();
    const ok = companies.length === 0 || companies.some((k) => k && (k.includes(c) || c.includes(k)));
    if (!ok) removedRoles.push(`${e.designation} @ ${e.company}`);
    return ok;
  });

  // Bullets: every number (12,000 / 30% / 220 ms / 18) must appear in the source.
  const sourceNumbers = new Set((sourceText.match(/\d[\d,.]*/g) ?? []).map((n) => n.replace(/[,.]+$/, "").replace(/,/g, "")));
  const flaggedBullets: FactCheck["flaggedBullets"] = [];
  for (const role of experience) {
    role.bullets = role.bullets.filter((b) => {
      const nums = (b.match(/\d[\d,.]*/g) ?? []).map((n) => n.replace(/[,.]+$/, "").replace(/,/g, ""));
      const unknown = nums.filter((n) => !sourceNumbers.has(n) && !/^(19|20)\d\d$/.test(n));
      if (unknown.length) {
        flaggedBullets.push({ bullet: b, reason: `number not in your resume: ${unknown.join(", ")}` });
        return false;
      }
      return true;
    });
  }

  return {
    resume: { ...resume, skills: skills.slice(0, 18), experience },
    factCheck: { removedSkills, flaggedBullets, removedRoles },
  };
}
