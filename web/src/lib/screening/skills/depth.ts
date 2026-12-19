import { answeredTurns, type ScreeningSkill } from "./skill";

export const depth: ScreeningSkill = {
  key: "depth",
  label: "Depth of thinking",
  desc: "First principles, edge cases, failure modes, scale; reasons beyond the happy path",
  weight: { build: 15, design: 15, case: 15, interview: 20 },
  probes: ["constraint_change", "counter", "decision"],
  evidence: ["voice", "submission", "repo"],
  anchors: {
    strong: "Brings up failure modes, edge cases or scale limits unprompted, and reasons from how the thing actually works.",
    adequate: "Handles the happy path well; edge cases only when pushed.",
    weak: "Surface-level; buzzwords without mechanism; can't go one level deeper when asked \"why\".",
  },
  redFlags: ["Buzzword answers that fall apart at the first 'why'"],
  assessed: (s) => answeredTurns(s).length >= 2 || (s.plan.mode === "case" && Boolean(s.submission)),
};
