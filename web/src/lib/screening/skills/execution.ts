import type { ScreeningSkill } from "./skill";

export const execution: ScreeningSkill = {
  key: "execution",
  label: "Execution",
  desc: "The submitted work exists, runs or is coherent, and matches what they describe",
  weight: { build: 10, design: 10, case: 10 },
  probes: [],
  evidence: ["submission", "repo", "signals"],
  anchors: {
    strong: "Work exists, covers the core tasks, and the repo/README/prototype matches what they said in the voice round.",
    adequate: "Core works but parts are missing or rough; mostly consistent with what they describe.",
    weak: "Empty or placeholder repo, unrelated project, nothing submitted, or the work contradicts what they claim.",
  },
  redFlags: ["Submission is someone else's project or a well-known library", "Repo is empty or unrelated to the brief"],
  // Judged from the work itself: once they reached the work phase, not submitting is evidence too.
  assessed: (s) => s.plan.mode !== "interview" && Boolean(s.workStartedAt || s.submission),
};
