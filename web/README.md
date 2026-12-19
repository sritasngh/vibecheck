# vibecheck · web

Next.js app for both sides of vibecheck. The product overview is in the [root README](../README.md); planning notes are in [docs/](../docs).

## Setup
```bash
cd web
cp .env.example .env.local   # fill in HIRIST_MCP_KEY, DIVYAM_API_KEY, ELEVENLABS_API_KEY
npm install
npm run dev                  # http://localhost:3000
```
Real keys go only in `.env.local` (gitignored). `.env.example` is committed: never put keys in it.

## Scripts
| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run match -- --resume samples/resume-priya-fullstack.pdf --roles "AI Engineer" --interests fintech` | CLI: top 15 jobs for a resume |
| `npm run match -- 46292` | CLI: same for a Hirist sample candidate (`--no-llm`, `--top N`, `--k N`, `--json`) |
| `npm run typecheck` | TypeScript check |

## Code map
```
src/lib/hirist/      Hirist MCP client + typed wrappers (read-only)
src/lib/llm/         Divyam AI client (OpenAI-compatible, JSON-schema output)
src/lib/profile/     Resume → text → structured profile (contacts redacted); Hirist adapter
src/lib/matching/    Candidate → top jobs pipeline
  recall.ts          SQL skill overlap + search per target role (+ Hirist matcher for samples)
  enrich.ts          Full JD, must-haves, cities, recruiter funnel: 2 SQL calls for all jobs
  prescore.ts        Deterministic 0–100 score + flags (no LLM)
  evaluate.ts        LLM rubric per job (career-ops style), cached in .cache/
  pipeline.ts        Glues the stages; "still open?" gate
src/app/api/resume      POST multipart resume → profile
src/app/api/match       POST { profile } or { candidateId }, streams NDJSON progress + result
src/app/api/candidates  GET, candidate picker
src/app/candidate       Candidate copilot UI
src/lib/screening/   AI screening round (full doc: docs/07-screening.md); skills/ = one file per AI check (docs/08)
  plan.ts            JD → mode (build/design/case/interview), challenge, fixed rubric; cached per job
  session.ts         invited → intro → work → followup → completed; silence rule; auto-evaluate
  interviewer.ts     help assistant + counter-question voice interviewer
  evaluate.ts        signals + anchored scores → weighted overall → rule-based verdict
src/lib/voice/       ElevenLabs TTS (cached) + Scribe STT
src/app/candidate/screening  Candidate: Screening tab (shortlisted rounds)
src/app/screen/[id]     Candidate: the round (conversation.tsx = hands-free voice, orb-shader.ts = WebGL orb)
src/app/screening       Recruiter: shortlist + invite, ranked list, review
src/app/api/screening   Screening API
```

Screening sessions are stored as JSON in `web/.data/screening/` (gitignored).

## Sample candidate IDs
| ID | Profile |
|---|---|
| 46292 | Backend AI Engineer, 4.8 yrs, Delhi |
| 35997 | Frontend Developer (React), 2.5 yrs |
| 40386 | DevOps, 4.3 yrs, Bengaluru |
| 55916 | Lead Java Developer, 8.4 yrs, Bengaluru |
| 33202 | Android Developer, 4.4 yrs, Bengaluru |
| 16844 | Product Manager, 4.5 yrs, Noida |
