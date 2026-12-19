import { askedTurns, type ScreeningSkill } from "./skill";

export const ai: ScreeningSkill = {
  key: "ai",
  label: "AI collaboration & verification",
  desc: "Directed AI tools deliberately, verified output, caught where the AI was wrong",
  weight: { build: 10, design: 10, case: 5 },
  probes: ["ai_usage"],
  evidence: ["voice", "help_log", "repo"],
  anchors: {
    strong: "Says what they delegated and what they kept, gives a concrete case where the AI was wrong and how they caught it (test, review, docs).",
    adequate: "Used AI sensibly but verification is vague (\"I checked it\").",
    weak: "Pasted output without checking, can't say what the AI wrote vs what they did, or asked the help desk to solve it.",
  },
  redFlags: ["Repeated solution requests to the help assistant", "Can't tell which parts the AI wrote"],
  // Only scored when actually asked: the help log alone is too thin to judge it.
  assessed: (s) => askedTurns(s, ["ai_usage"]).length > 0,
};
