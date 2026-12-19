# 05: Build Plan (2-person team)

_Last updated: 2026-12-19_

## Split
Two tracks that share one foundation. Each person owns their folders to avoid merge conflicts.

| | Owner | Folders |
|---|---|---|
| Shared foundation | both (change with care) | `web/src/lib/hirist`, `web/src/lib/llm`, `web/src/lib/cache.ts` |
| **Candidate track** | Vandan | `web/src/lib/matching`, `web/src/app/candidate`, `web/src/app/api/match`, `web/src/app/api/candidates` |
| **Recruiter track** | teammate | `web/src/lib/screening` (new), `web/src/app/recruiter`, `web/src/app/api/recruiter` |

## Parts

### P0: Foundation ✅
- Next.js app in `web/`, Hirist MCP client, Divyam client (JSON-schema output), disk cache for LLM results.

### Candidate track
| # | Part | Status | Notes |
|---|---|---|---|
| P1 | **Resume → top 15 jobs** | ✅ done | Upload a resume, set target roles and interests. See "P1 design" below |
| P2 | **Resume tailoring** | ✅ done | Built from the structured profile plus P1's `resume_focus`. HTML resume printed to PDF. A **no-fabrication check** (idea from career-ops): every skill and title on the resume must exist in the profile. |
| P3 | **Approval-first apply** | ✅ done (simulated, browser-local tracker) | The Hirist MCP is read-only, so applications are simulated and stored in our DB, with a small tracker. |
| P4 | Skill-gap insights | stretch | `skill_market_insights`: "learn Redux, unlock N more jobs at X LPA". |

### Recruiter track
| # | Part | Notes |
|---|---|---|
| R1 | **Top candidates for a job** | `match_candidates_to_job` (`only_applicants` true or false). Make the "last 24h" window relative to the data cut-off (2026-12-15). Can reuse P1's pattern: recall → enrich → deterministic score → LLM rubric. |
| R2 | **Scenario generator** | One scenario per job (LLM, cached), templated by functional-area family. Everyone applying to a job gets the same scenario. |
| R3 | **Screening session** ✅ built (Vandan, `feat/screening`, see [07](07-screening.md)): round type adapts to the role (build / design / case / interview). | Invite link, 2-hour timer, build brief. Submission: repo link, deployed URL, AI-session transcript. Screening-assistant chat (Divyam) that logs every help request. |
| R4 | **Voice** ✅ built: turn-based (ElevenLabs TTS + Scribe STT, Divyam picks questions). Live agent is a later upgrade. | ElevenLabs: TTS intro generated once per job; live follow-up agent, ideally using Divyam as a custom LLM. Creator plan has about 275 min/month, so cap the follow-up at 10–15 minutes. |
| R5 | **Evaluation and HR shortlist** ✅ per-session evaluation built; ranked HR list across candidates is still open. | Score prototype + chat log + help log + voice transcript. **Benchmark against real recruiter outcomes** from `list_applications`. |

### Shared, later
- **DB** for invites, sessions, applications and scores. Undecided: SQLite/Turso vs Neon Postgres.
- **Deploy** to Vercel. The disk cache becomes per-instance `/tmp` there.
- **Demo script and pitch.**

---

## P1 design: resume → top 15 jobs

**Flow:** upload resume (PDF/DOCX/TXT) → review "what you want" (target roles, interests, city, CTC, remote/relocate, skills) → top 15 jobs.
Hirist sample profiles still work as a fallback (`{ candidateId }`).

| Stage | What | Cost |
|---|---|---|
| 0. Parse | `unpdf`/`mammoth` → text. **Emails, phones and links are redacted** before the LLM. The LLM extracts a structured profile, including target roles and interests from the summary. Skills are mapped to Hirist's exact skill names with 1 SQL call. Cached by resume hash. | 1 Divyam call |
| 1. Recall | **SQL skill overlap** over `job_skills` (an uploaded resume has no Hirist id, so `match_jobs_to_candidate` can't be used), plus **`search_jobs` per target role** (last 90 days), plus Hirist's matcher for sample profiles. About 90–100 jobs. | 2–4 MCP calls |
| 2. Enrich | Full JD, must-haves, cities, **recruiter funnel** | 2 `run_sql` calls |
| 3. Pre-score | Deterministic 0–100: must-haves 20, skills 20, **role vs target roles** 12, experience 13, location 10, salary 10, freshness 7, recruiter responsiveness 4, **interests** 4. Plus flags. | free |
| 4. Evaluate | LLM rubric on the best 18, ranked by global score, top 15 returned | ~18 Divyam calls, cached |

**"Still open?" gate:** fresh postings (≤120 days) with fit ≥60 get the LLM slots first.

**LLM rubric** (adapted from career-ops, MIT):
- **Pass 1, from the JD only:** up to 6 requirements, each with an importance band and an evidence tier. An inferred requirement can never be critical or high.
- **Pass 2, from the profile:** strong / partial / missing. Resume highlights and projects count as evidence.
- **Six dimensions (1–5):** requirements match, experience fit, compensation, logistics, career growth, and **goal alignment** (target roles and interests; weighed heavily).
- **Global score 1–5:** 4.5+ strong apply, 4.0+ apply, 3.5+ maybe, below 3.5 skip.
- Also returns gaps with mitigation, red flags, and `resume_focus` (feeds P2).
- Name, employers and institute names are withheld from the evaluation.
- The cache key is a hash of the profile, so editing preferences re-evaluates.

**Results so far:**
- **Sample resume** (`web/samples/`, fictional full-stack engineer who wants AI roles): the AI/LLM roles in Bengaluru that pay enough rank top. Generic full-stack roles drop to "skip" with goal 2/5.
- **Hirist #46292:** our #1 isn't in Hirist's own top 50.
- **Cost per new resume:** about 95k input + 28k output tokens, about 55s. Cached re-runs: about 2s, no tokens.

**Known gaps / next tweaks:**
- When everything is "skip", tell the candidate what would change that: relocation, remote, or the skills to learn (P4).
- Scanned (image) PDFs aren't supported. We ask for a text PDF.
- `resume_focus` and gaps are ready to feed P2.

## P2/P3 design: tailored resume → approve & apply

- `POST /api/tailor { profile, jobId, resumeFocus, gaps }`: one Divyam call (~8s, cached). It rewrites the resume for the job using **only** the profile's facts, and lists the JD keywords the candidate honestly lacks instead of adding them.
- **Fact check** (`lib/tailor/verify.ts`, idea from career-ops): skills not in the profile are removed, roles at unknown employers are removed, and bullets with numbers not in the resume are dropped. The UI shows "✓ Every fact traced to your resume" or what was removed.
- **PDF** is generated in the browser (`jsPDF`): one page, single column, ATS-friendly. Email, phone and link are typed on the page and **stay in the browser**: they never reach our server or the AI.
- **Approve & apply** is recorded locally ("My applications"), because the Hirist MCP is read-only.
