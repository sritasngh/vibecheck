# 04: Open Questions and Decisions

_Last updated: 2026-12-19_

## Open questions

### Context
- [x] **Is this for a hackathon?** Yes: hirist Techground 2026.
- [ ] **Deadline, judges, judging criteria?** The `hiristTechground` endpoint, the semi-fictional dataset and the hackathon ElevenLabs account all suggest it is. If so: what's the **deadline**, who are the **judges**, and what are the **judging criteria**?
- [ ] Is this **for Hirist** (internal), a **pitch to Hirist**, or a **separate product**?

### Scope
- [ ] Which side is the **MVP**: candidate copilot, recruiter screening, or a thin slice of both?
- [ ] Which **roles or personas** first? Coding roles only, or also PM, design, data?
- [ ] "Top 50 candidates": **applicants** to the job (`list_applications`) or **sourced** from the candidate pool (`match_candidates_to_job`)?

### Screening round design
- [ ] Where do candidates build: **our sandbox** (full visibility) or **their own machine** (they upload git history and AI transcripts)?
- [ ] **Session length**: keep 2 hours, or cut to 60–90 minutes?
- [ ] How do we **score help-seeking** (quality of questions, not just how many)?
- [ ] What does the **candidate get** in return (feedback report, badge, fast track)?

### Tech
- [x] Divyam AI: OpenAI-compatible? ✅ Yes, 100+ models at 50% of frontier price. See [03](03-resources-and-budget.md).
- [ ] Divyam console: is the credit in INR or USD? Per-model rates and context windows?
- [ ] Can ElevenLabs agents use Divyam as a custom LLM? Divyam is OpenAI-compatible, so it should. Confirm in the ElevenLabs dashboard.
- [x] Latest date in the Hirist data: **2026-12-15**. Time windows are relative to this date.

### Business
- [ ] Who pays: the company (per screen or per hire) or the candidate (premium copilot)?

## Decisions log

| Date | Decision | Why |
|---|---|---|
| 2026-12-19 | Use **Divyam AI** for all LLM work | ₹5,500 credits already received |
| 2026-12-19 | Use **ElevenLabs Creator** for voice | Account already available from the hackathon |
| 2026-12-19 | Use the **Hirist MCP** as the data source | Official access to jobs, candidates, matching and real recruiter outcomes |
| 2026-12-19 | Store applications, invites, sessions and scores in **our own DB** | The Hirist MCP is read-only |
| 2026-12-19 | Team repo: **github.com/sritasngh/vibecheck**. App is **Next.js + TypeScript** in `web/` | One codebase for both sides, easy Vercel deploy |
| 2026-12-19 | Borrow ideas from **career-ops** (MIT): evaluation rubric, 4.0 apply line, "still open?" gate, no-fabrication check | Proven candidate-side design |
| 2026-12-19 | Work split: Vandan on the candidate track, teammate on the recruiter track | See [05](05-build-plan.md) |
| 2026-12-19 | **P1 job matcher built** | See [05](05-build-plan.md#p1-design-job-matcher) |

## Proposals (not yet decided)
- **Screening first**, candidate copilot second. See [01](01-pitch-and-critique.md#initial-recommendation).
- **TTS intro once per job + live voice follow-up only.** See [03](03-resources-and-budget.md#voice-budget-math).
- **Measure our AI shortlist against real recruiter outcomes** from `list_applications`, as the headline result. See [02](02-hirist-mcp.md#6-real-recruiter-outcomes-let-us-measure-our-shortlist).
- **One scenario template per functional-area family**, filled in from the JD, with everyone applying to a job getting the same scenario.
