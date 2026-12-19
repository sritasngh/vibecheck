import { askedTurns, hasIntro, type ScreeningSkill } from "./skill";

export const experience: ScreeningSkill = {
  key: "experience",
  label: "Relevant experience & impact",
  desc: "Concrete, owned examples with outcomes and numbers, not team-level generalities",
  weight: { interview: 25 },
  probes: ["experience"],
  evidence: ["voice", "intro"],
  anchors: {
    strong: "A specific situation they personally owned, what they did (\"I\", not \"we\"), and a measurable outcome.",
    adequate: "Relevant example but team-level, or no outcome/numbers.",
    weak: "Hypothetical answers (\"I would…\") to \"tell me about a time\", or nothing relevant to this role.",
  },
  redFlags: ["Claims in the intro that fall apart when asked for specifics"],
  assessed: (s) => askedTurns(s, ["experience"]).length > 0 || hasIntro(s),
};
