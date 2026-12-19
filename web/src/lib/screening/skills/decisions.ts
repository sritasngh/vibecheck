import { askedTurns, type ScreeningSkill } from "./skill";

export const decisions: ScreeningSkill = {
  key: "decisions",
  label: "Decisions & trade-offs",
  desc: "Made explicit choices, knows the alternatives and why they rejected them, honest about costs",
  weight: { build: 25, design: 25, case: 25, interview: 25 },
  probes: ["decision", "counter"],
  evidence: ["voice", "submission", "repo"],
  anchors: {
    strong: "Names a specific choice, at least one real alternative, why it lost, and what the choice costs them.",
    adequate: "Names the choice and a reason, but the alternative is a straw man or the cost is missing.",
    weak: "\"I just used X\" / \"it's best practice\"; no alternatives, or can't explain a choice in their own work.",
  },
  redFlags: ["Can't explain a choice that is visible in their own submission", "Every choice justified only as 'best practice'"],
  assessed: (s) => askedTurns(s, ["decision", "counter", "constraint_change", "experience"]).length > 0,
};
