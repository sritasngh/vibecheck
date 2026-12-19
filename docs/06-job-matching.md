# 06: Candidate job matching (how it works)

The candidate uploads a resume, adds the roles and interests they want, and gets their **top 15 jobs** from Hirist. This page explains how jobs are found and how they are scored.

Status: built and tested on `feat/resume-job-match`. Tailored resumes and approve-to-apply are also built (see 05-build-plan.md), but this page does not cover them.

## What's built (candidate side)

- **Resume upload** (PDF, DOCX or TXT, up to 5 MB). Divyam turns it into a profile. Emails, phone numbers and links are removed first.
  - Code: `web/src/lib/profile/*`, `POST /api/resume`.
- **Review screen.** The candidate edits target roles (up to 5), interests (up to 10), city, preferred cities, CTC, experience, notice period, remote/relocate and skills. Skills are matched to Hirist's own skill names.
- **Top 15 jobs.** Each job shows a verdict, a 1–5 score and flags. A "Why?" panel shows the requirements table, dimension scores, gaps, red flags and what to highlight on the resume.
  - Code: `web/src/lib/matching/*`, `POST /api/match`.
  - Results stream as NDJSON, with progress lines first and then the result.
- **CLI:** `npm run match -- --resume path [--roles "A,B"] [--interests "x,y"] [--no-llm]`, or pass a Hirist candidate ID instead of a resume.

## Pipeline

```
resume → profile → 1. Find jobs (~80–100) → enrich (JD, skills, funnel)
       → 2. Pre-score (0–100, no AI) → freshness gate → 3. AI evaluation (top 18) → top 15
```

## 1. Finding jobs (`recall.ts`)

Three sources are merged and duplicates removed. Jobs the candidate already applied to are left out.

| Source | How | Filters | Max |
|---|---|---|---|
| Skill match | SQL `run_sql` over `job_skills` joined to `jobs`, ranked by number of matching skills, then by newest | active; posted in the last 365 days; experience ±1 year | 60 |
| Role search | Hirist `search_jobs`, one call per target role (seniority words removed) | up to 3 roles; posted in the last 90 days; experience band | 20–30 per role |
| Hirist matcher | `match_jobs_to_candidate` | only when starting from a Hirist candidate ID | 50 |

**Enrichment** (`enrich.ts`) uses 2 SQL calls:
- the JD (first 6,000 characters), company, functional area, skills (with must-haves marked) and cities;
- the applicant funnel per job: total, reviewed, shortlisted and rejected.

## 2. Pre-score: 0–100, no AI (`prescore.ts`)

`score = Σ weight × component`. Each component is a number from 0 to 1.

| Factor | Weight | How it's measured |
|---|---|---|
| Must-have skills | 20 | share of the job's must-have skills the candidate has (if none are marked, the skill score is used) |
| Skill overlap | 20 | 0.5 × (matched ÷ job's skills) + 0.5 × min(1, matched ÷ 6). This stops short, generic skill lists from winning. |
| Experience | 13 | 1 if within the job's range; 0.5 if within ±1 year; otherwise 0 |
| Role relevance | 12 | overlap between the job title and the target roles; the current role gets 0.6× credit |
| Location | 10 | 1 for the same city or metro, or for remote; 0.4 if open to relocating; 0 otherwise; 0.5 if no city is known |
| Salary | 10 | 1 if the job's max ≥ expected CTC; 0.6 if ≥ 85% of it; 0.1 otherwise; 0.5 if unknown |
| Freshness | 7 | ≤14 days: 1 · ≤30: 0.8 · ≤60: 0.5 · ≤120: 0.25 · older: 0.1 |
| Recruiter responsiveness | 4 | share of applicants reviewed ÷ 0.30 (the 2026 baseline is about 15%), capped at 1 |
| Interests | 4 | share of the candidate's interests found in the title, JD or skills |

Notes:
- Ages are measured from the dataset's last day, 2026-12-15.
- A metro counts as one place: Delhi NCR (with Noida and Gurugram), Mumbai (with Navi Mumbai and Thane), and Bengaluru/Bangalore.

**Flags shown on cards:**
- All must-have skills / Missing must-have
- Remote, or not in your cities
- Pays up to X LPA
- Posted this week, or posted N months ago
- Recruiter reviews X% of applicants, or X shortlisted so far
- **0 of N reviewed: possible ghost job** (15 or more applicants, nobody reviewed, posted more than 30 days ago)
- Crowded (more than 300 applicants)
- Matches your interest

**Freshness gate** (`pipeline.ts`):
- Jobs posted in the last **120 days** with a **pre-score of 60 or more** go to the AI first.
- Older or weaker jobs only fill the remaining slots.
- This keeps stale postings and fresh-but-unrelated ones from taking AI slots.

## 3. AI evaluation: Divyam, top 18 (`evaluate.ts`)

The rubric is borrowed from career-ops.

1. **Requirements from the JD first** (up to 6), each with an importance: critical / high / meaningful / preferred.
2. **Evidence from the resume next**, for each requirement: stated / structural / inferred. Inferred evidence can never count as critical or high (enforced in code).
3. **Six dimensions:**
   - requirements match
   - experience fit
   - compensation
   - logistics
   - career growth
   - **goal alignment**: does the job fit the candidate's target roles and interests?
4. The model returns a **global score from 1 to 5**, a headline, up to 3 gaps, red flags and resume focus points.

**Verdict**, set in code from the score:

| Score | Verdict |
|---|---|
| 4.5 or more | strong apply |
| 4.0 to 4.4 | apply |
| 3.5 to 3.9 | maybe |
| below 3.5 | skip |

**Final ranking:** sorted by AI score, with the pre-score as the tie-breaker. The top 15 are shown.

**Safety and privacy:**
- The JD text is treated as untrusted input.
- The candidate's name, employers and institutes are not sent to the AI.
- Results are cached per profile and job, so a re-run costs nothing.

## Defaults

| Setting | Default |
|---|---|
| topN | 15 |
| evaluateK (jobs sent to the AI) | 18 |
| maxAgeDays (freshness gate) | 120 |
| minFreshFit (pre-score needed for the gate) | 60 |
| AI concurrency | 4 |

## Compared with Hirist's own matcher

| | Hirist `match_jobs_to_candidate` | vibecheck |
|---|---|---|
| Weights | skills 45, experience 20, location 15, salary 12, functional area 8 | see the pre-score table, then the AI evaluation |
| Must-have skills | ignored | 20 points, plus AI requirement check |
| JD text | ignored | read by the AI |
| Posting freshness / ghost jobs | ignored | gate, score and flag |
| Candidate's goals (roles, interests) | ignored | role, interests and goal alignment |
| Explanation | short reasons | requirements table, gaps, verdict |

## Measured runs

| Input | Jobs found | AI evals | Tokens (in + out) | Time | Top result |
|---|---|---|---|---|---|
| Sample resume (wants AI Engineer) | 97 | 18 | 95.6k + 27.6k | 55 s | job 125180, 4.5 strong apply |
| Hirist candidate 46292 (Backend AI) | 80 | 12 | 54k + 21k | 39 s | job 122152, 4.4 (not in Hirist's top 50) |
| Without AI (`useLLM: false`) | 80–97 | 0 | 0 | about 1 s | ranked by pre-score |
