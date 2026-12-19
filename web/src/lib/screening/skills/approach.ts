import { askedTurns, type ScreeningSkill } from "./skill";

export const approach: ScreeningSkill = {
  key: "approach",
  label: "Problem framing & approach",
  desc: "Understood the real problem, scoped it, chose a sensible plan before building",
  weight: { build: 20, design: 20, case: 25 },
  probes: ["approach"],
  evidence: ["voice", "submission", "repo"],
  anchors: {
    strong: "Restates the real business problem, names what they deliberately left out and why, and the plan follows from that.",
    adequate: "Has a plan, but it's the obvious one; scope cuts are implicit or not explained.",
    weak: "Jumped straight into building or describes features, not the problem; can't say what they skipped.",
  },
  redFlags: ["Describes a plan that doesn't match what was submitted", "Solved a different problem from the one in the brief"],
  assessed: (s) => askedTurns(s, ["approach", "decision"]).length > 0 || (s.plan.mode === "case" && Boolean(s.submission)),
};
