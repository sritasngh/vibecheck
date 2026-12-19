import type { CriterionKey, QuestionKind, ScreenMode, ScreeningSession, VoiceTurn } from "../types";

/** Where the evaluator looks for evidence of a skill. */
export type EvidenceSource = "intro" | "submission" | "repo" | "help_log" | "voice" | "signals";

/**
 * One thing the screening round checks, defined in one place.
 *
 * The plan generator, the interviewer and the evaluator all read from these
 * skill files, so a skill's weight, how it is probed and how it is scored
 * can't drift apart.
 */
export interface ScreeningSkill {
  key: CriterionKey;
  label: string;
  /** One line: what this skill measures. */
  desc: string;
  /** Fixed weight per mode. Missing = not used in that mode. Each mode sums to 100. */
  weight: Partial<Record<ScreenMode, number>>;
  /** Question kinds the interviewer uses to test it ([] = judged from the work, not asked). */
  probes: QuestionKind[];
  /** Where the evaluator should look for evidence. */
  evidence: EvidenceSource[];
  /** Behavioural anchors for this skill (the 0-10 scale is shared, these say what it means here). */
  anchors: { strong: string; adequate: string; weak: string };
  /** Patterns that should pull this score down, or be raised as red flags. */
  redFlags: string[];
  /**
   * Did this session produce material to score the skill at all?
   * A skill that was never probed is "not assessed" and drops out of the weighted score
   * instead of dragging it down with a default low mark.
   */
  assessed: (s: ScreeningSession) => boolean;
}

/** Turns of the given kinds that got a response (silence counts: they were asked and stayed quiet). */
export function askedTurns(s: ScreeningSession, kinds: QuestionKind[]): VoiceTurn[] {
  return s.followup.filter((t) => t.answer !== null && t.kind && kinds.includes(t.kind));
}

/** Turns the candidate actually answered (spoken or typed, not silent). */
export function answeredTurns(s: ScreeningSession): VoiceTurn[] {
  return s.followup.filter((t) => t.answer !== null && !t.noAnswer);
}

export function hasIntro(s: ScreeningSession): boolean {
  return Boolean(s.intro && s.intro.inputMode !== "none" && s.intro.transcript.trim());
}
