import { askedTurns, type ScreeningSkill } from "./skill";

export const counter: ScreeningSkill = {
  key: "counter",
  label: "Handling counter-questions",
  desc: "Under pushback: defends with reasons, adapts when the challenge is right, admits gaps without bluffing",
  weight: { build: 20, design: 20, case: 20, interview: 20 },
  probes: ["counter", "constraint_change"],
  evidence: ["voice"],
  anchors: {
    strong:
      "Engages the exact challenge: either defends with a concrete reason or updates the choice and says why the new constraint changes it. Says \"I don't know\" when true.",
    adequate: "Responds to the challenge but stays generic, or concedes without explaining what changes.",
    weak: "Ignores the challenge, repeats the earlier answer, bluffs, or folds instantly without reasons.",
  },
  redFlags: ["Bluffs: confident claims that contradict the submission or basic facts", "Silent on 2+ challenges in a row"],
  // Silence on a counter still counts: they were challenged and didn't respond.
  assessed: (s) => askedTurns(s, ["counter", "constraint_change"]).length > 0,
};
