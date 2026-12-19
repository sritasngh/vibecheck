import type { CriterionKey, ScreenMode, ScreeningSession } from "../types";
import { ai } from "./ai";
import { approach } from "./approach";
import { communication } from "./communication";
import { counter } from "./counter";
import { decisions } from "./decisions";
import { depth } from "./depth";
import { execution } from "./execution";
import { experience } from "./experience";
import { askedTurns, type ScreeningSkill } from "./skill";

export type { EvidenceSource, ScreeningSkill } from "./skill";

/**
 * Every check the screening round makes, one file each.
 * To change how something is weighed, probed or scored, edit its skill file.
 */
export const SKILLS: Record<CriterionKey, ScreeningSkill> = {
  approach,
  decisions,
  counter,
  depth,
  ai,
  execution,
  experience,
  communication,
};

export const SKILL_LIST: ScreeningSkill[] = Object.values(SKILLS);

/** Skills scored in this mode, in rubric order. */
export function skillsFor(mode: ScreenMode): ScreeningSkill[] {
  return SKILL_LIST.filter((k) => (k.weight[mode] ?? 0) > 0);
}

export function weightOf(skill: ScreeningSkill, mode: ScreenMode): number {
  return skill.weight[mode] ?? 0;
}

/** Skills the interviewer should still probe: they have question kinds and none has been asked yet. */
export function untestedSkills(s: ScreeningSession): ScreeningSkill[] {
  return skillsFor(s.plan.mode).filter((k) => k.probes.length > 0 && askedTurns(s, k.probes).length === 0);
}

/** The block the evaluator reads for one skill. */
export function skillBrief(skill: ScreeningSkill, jobFocus?: string): string {
  return `### ${skill.key}: ${skill.label}
Measures: ${skill.desc}${jobFocus ? `\nFor this job: ${jobFocus}` : ""}
Evidence from: ${skill.evidence.join(", ")}
Strong (7-10): ${skill.anchors.strong}
Adequate (5-6): ${skill.anchors.adequate}
Weak (0-4): ${skill.anchors.weak}${skill.redFlags.length ? `\nRed flags: ${skill.redFlags.join("; ")}` : ""}`;
}
