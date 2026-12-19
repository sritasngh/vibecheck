import { answeredTurns, hasIntro, type ScreeningSkill } from "./skill";

export const communication: ScreeningSkill = {
  key: "communication",
  label: "Communication",
  desc: "Clear, structured, concise; adapts explanation to the listener",
  weight: { interview: 10 },
  probes: [],
  evidence: ["voice", "intro"],
  anchors: {
    strong: "Answers the question asked first, then supports it; structured and concise.",
    adequate: "Gets there, but rambles or needs the question repeated.",
    weak: "Hard to follow, or doesn't answer the question that was asked.",
  },
  // Transcripts come from speech-to-text: never mark down accent, grammar or recognition errors.
  redFlags: [],
  assessed: (s) => answeredTurns(s).length > 0 || hasIntro(s),
};
