# Vibecheck

**Hire for how people think.**

![Vibecheck: Can you defend what you built?](docs/assets/vibecheck-cover.png)

Vibecheck is an AI hiring layer for [Hirist](https://www.hirist.tech), built on the Hirist MCP server. Anyone can ship a working prototype with AI in an hour now, so the prototype alone proves little. Vibecheck tests what AI can't fake: **how a candidate reasons about, and defends, their own decisions.**

> We don't test whether you can build with AI. We test whether you can defend what you built.

Built at the **Hirist Hackathon, December 2026**.

---

## Contents

- [At a glance](#at-a-glance)
- [How it works](#how-it-works)
- [Candidate side: job matching](#candidate-side-job-matching)
- [Candidate side: resume tailoring](#candidate-side-resume-tailoring)
- [Recruiter side: 24-hour shortlist](#recruiter-side-24-hour-shortlist)
- [The AI screening round](#the-ai-screening-round)
- [Scoring and verdicts](#scoring-and-verdicts)
- [Integrity checks](#integrity-checks)
- [Fairness, privacy and security](#fairness-privacy-and-security)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Project structure](#project-structure)
- [Docs](#docs)
- [Team](#team)

---

## At a glance

**For candidates**
- Upload a resume and get your **15 best-fit jobs** from ~100 live Hirist listings.
- Each job comes with a **1–5 score, a verdict and the reason** it fits.
- **Honest gaps:** missing must-have skills, salary mismatch, stale postings and **ghost jobs** nobody reviews.
- A **tailored resume per job**, with a fact check that removes anything you never wrote.
- **Approve-first apply:** nothing is submitted until you say so.

**For recruiters**
- Enter a job ID and get the **top 10 applicants from the last 24 hours**, ranked on an explainable rubric.
- **One click** shortlists them into the AI screening round.
- A **ranked report** for every candidate: score, verdict, quoted evidence, red flags and transcripts.

**The screening round**
- **Same challenge for every candidate** of a job, generated from the real job description.
- **Any AI tool allowed.** That's the point.
- A **help assistant** that unblocks but never writes the solution; every request is logged.
- A **voice interviewer** that reads the candidate's code and pushes back with counter-questions.
- **Fixed, auditable scoring:** 8 skills, one file each, with verdicts computed by rules in code.

---

## How it works

```mermaid
flowchart TD
    subgraph C["👩‍💻 Candidate"]
        C1["Upload resume"] --> C2["Profile extracted<br/>contacts removed"]
        C2 --> C3["~100 live jobs<br/>via Hirist MCP"]
        C3 --> C4["Top 15 jobs<br/>score + reasons + gaps"]
        C4 --> C5["Tailored resume<br/>fact-checked"]
        C5 --> C6{"Approve?"}
        C6 -- "Yes" --> C7["Apply on Hirist"]
    end

    C7 -. "applications" .-> R1

    subgraph R["🏢 Recruiter"]
        R1["Job ID"] --> R2["Applicants from<br/>the last 24 hours"]
        R2 --> R3["Hard filters<br/>+ weighted rubric"]
        R3 --> R4["Top 10, ranked"]
        R4 --> R5["Shortlist & send invite"]
    end

    R5 --> S1

    subgraph S["🎙️ AI screening round"]
        S1["Voice intro"] --> S2["Challenge from the JD<br/>any AI tool allowed"]
        S2 --> S3["Submit repo / design / case"]
        S3 --> S4["Voice follow-up<br/>with counter-questions"]
    end

    S4 --> E1["AI evaluation<br/>rubric + code + answers"]
    E1 --> E2["Rule-based verdict<br/>shortlist · maybe · reject"]
    E2 --> E3(["Recruiter takes<br/>the next step"])
```

---

## Candidate side: job matching

The candidate uploads a resume (PDF, DOCX or TXT), confirms what they want, and gets their top 15 jobs in about a minute. Results stream live as each stage finishes.

```mermaid
flowchart TD
    A["Resume upload"] --> B["Profile: roles, skills, experience,<br/>city, salary, notice period"]
    B --> C["1 · Recall<br/>skill match + role search<br/>~80–100 jobs"]
    C --> D["2 · Enrich<br/>full JD, must-haves, cities,<br/>recruiter funnel"]
    D --> E["3 · Pre-score 0–100<br/>9 weighted factors, no AI"]
    E --> F["Freshness gate<br/>≤ 120 days and pre-score ≥ 60 go first"]
    F --> G["4 · AI evaluation<br/>top 18 jobs, 6 dimensions"]
    G --> H["Top 15<br/>ranked by AI score,<br/>pre-score breaks ties"]
```

### 1 · Recall
- **Skill match:** jobs ranked by number of overlapping skills (active, last 365 days, experience ±1 year), up to 60.
- **Role search:** one Hirist search per target role (last 90 days), 20–30 each.
- Duplicates and already-applied jobs are removed.

### 2 · Pre-score weights (0–100, no AI)

```mermaid
pie showData title Pre-score weights (total 100)
    "Must-have skills" : 20
    "Skill overlap" : 20
    "Experience fit" : 13
    "Role relevance" : 12
    "Location" : 10
    "Salary" : 10
    "Freshness" : 7
    "Recruiter responsiveness" : 4
    "Interests" : 4
```

| Factor | Weight | How it's measured |
|---|---:|---|
| Must-have skills | 20 | Share of the job's must-haves the candidate has |
| Skill overlap | 20 | 0.5 × (matched ÷ job skills) + 0.5 × min(1, matched ÷ 6) |
| Experience fit | 13 | 1 inside the range · 0.5 within ±1 year · 0 otherwise |
| Role relevance | 12 | Job title vs target roles (current role gets 0.6×) |
| Location | 10 | Same city/metro or remote = 1 · open to relocate = 0.4 |
| Salary | 10 | Max ≥ expected = 1 · ≥ 85% = 0.6 · below = 0.1 |
| Freshness | 7 | ≤ 14 days = 1 · ≤ 30 = 0.8 · ≤ 60 = 0.5 · ≤ 120 = 0.25 |
| Recruiter responsiveness | 4 | Share of applicants reviewed ÷ 30%, capped at 1 |
| Interests | 4 | Candidate's interests found in the title, JD or skills |

### 3 · AI evaluation (top 18 jobs)
- **Requirements first:** up to 6 pulled from the JD, each marked critical, high, meaningful or preferred.
- **Evidence second:** each requirement matched to the resume as stated, structural or inferred. Inferred evidence never counts as critical or high.
- **Six dimensions, 1–5 each:** requirements match · experience fit · compensation · logistics · career growth · goal alignment.
- **Output:** a global score, a one-line headline, up to 3 gaps with how to handle them, red flags, and what to lead with on the resume.

| Global score | Verdict |
|---|---|
| 4.5 – 5.0 | Strong apply |
| 4.0 – 4.4 | Apply |
| 3.5 – 3.9 | Maybe |
| below 3.5 | Skip |

### Flags on every job card
- ✅ All must-have skills · Pays up to X LPA · Posted this week · Recruiter reviews X% of applicants · X shortlisted so far
- ⚠️ Missing must-have · Not in your cities · Experience outside range · Posted N months ago · Crowded (300+ applicants)
- ⛔ Below your current salary · **0 of N applicants reviewed: possible ghost job**

---

## Candidate side: resume tailoring

```mermaid
flowchart TD
    A["Selected job + candidate profile"] --> B["AI rewrites the resume for this job<br/>reorders and rewords only"]
    B --> C{"Fact check"}
    C -- "Skill not in profile" --> D["Removed"]
    C -- "Employer not in work history" --> E["Removed"]
    C -- "Number not in the original" --> F["Bullet dropped"]
    C -- "Traceable" --> G["Kept"]
    D --> H["Tailored resume PDF<br/>+ 'Honestly missing' keywords"]
    E --> H
    F --> H
    G --> H
    H --> I{"Candidate approves?"}
    I -- "Yes" --> J["Apply"]
```

- **No fabrication:** every skill, employer and number must trace back to the candidate's own resume.
- **Honest gaps:** JD keywords the candidate genuinely lacks are listed as "honestly missing", never added.
- **Private:** contact details stay in the browser and go only on the PDF, never to the server or the AI.

---

## Recruiter side: 24-hour shortlist

A ranking service picks the best applicants for a job from the last 24 hours, runs daily on a schedule, and can be triggered on demand.

```mermaid
flowchart TD
    A["Job ID"] --> B["Applications from<br/>the 24 hours before the run"]
    B --> C{"Hard filters"}
    C -- "Fail" --> N["Near-miss list<br/>with the failed filter"]
    C -- "Pass" --> D["Similarity shortlist<br/>JD vs profile (TF-IDF), top 40"]
    D --> E["Weighted rubric<br/>each sub-criterion 0–10 with a reason"]
    E --> F["Top 10, ranked<br/>strengths + concerns"]
    F --> G["Invite to the AI screening round"]
```

**Hard filters**
- **Minimum experience:** at least the job's minimum years.
- **Location:** in one of the job's cities, open to relocate, or a remote/flexible job.
- Skill coverage is **not** a knockout; it is passed to the scorer as facts.

**Rubric weights**

```mermaid
pie showData title Recruiter rubric (total 100)
    "Skills" : 50
    "Experience" : 40
    "Education" : 10
```

| Group | Sub-criterion | Points |
|---|---|---:|
| Skills (50) | Must-have coverage | 30 |
| | Preferred skills | 10 |
| | Depth of use in work history | 10 |
| Experience (40) | Role-title similarity | 12 |
| | Skill recency | 10 |
| | Career progression and stability | 10 |
| | Company / domain fit | 8 |
| Education (10) | Degree level and field | 5 |
| | Institute tier | 5 |

- Scores are **relative** to the job's pool: the top 10 are the best available, with no absolute cutoff.
- Names and gender are **never** sent to the scoring model.

---

## The AI screening round

### The round adapts to the role

The AI reads the job's title, functional area, skills, seniority and full JD, then picks the round type. The recruiter can override it.

| Mode | For | Candidate submits | Timer | Voice questions |
|---|---|---|---:|---:|
| **Build** | Backend, frontend, full-stack, mobile, QA, DevOps, data, ML | Repo link (+ optional demo link or code zip) | 120 min | 6 |
| **Design** | UI/UX, product and visual designers | Figma or prototype link | 120 min | 6 |
| **Case** | PM, business analyst, program manager, pre-sales | Written case: framing, priorities, metrics, plan, risks | 90 min | 6 |
| **Interview** | Marketing, sales, HR, account management | Nothing: the voice interview is the assessment | 30 min | 8 |

**Challenge rules**
- Grounded in the company's domain and the JD's stack. Never a todo app or a puzzle.
- Doable in about 80 minutes with AI tools, and says what to skip.
- Juniors get a well-defined slice; seniors get ambiguity and trade-offs.
- **One plan per job**, cached, so every candidate gets the same round and scores are comparable.

### Candidate journey

```mermaid
flowchart TD
    A["Screening tab<br/>'You're shortlisted'"] --> B["Welcome<br/>allow mic & start"]
    B --> C["🎙️ Voice intro<br/>orb greets · candidate talks · AI replies"]
    C --> D{"Mode"}
    D -- "Build / Design / Case" --> E["🛠️ Timed workspace<br/>brief · submission · help assistant"]
    D -- "Interview" --> F
    E -- "Submit or timer ends" --> F["🎙️ Voice follow-up<br/>6 questions with counter-questions"]
    F --> G["Done<br/>auto-scored for the recruiter"]
```

**Workspace**
- **Server-side timer:** survives closing the tab; amber at 15 min, red at 5, auto-submits at 0:00.
- **Drafts** saved on every keystroke and synced every 30 s.
- **Help assistant:** clarifies scope, explains concepts, fixes setup issues. Refuses to write solution code, choose the architecture or draft the case. Every exchange is logged with a category and a refused flag.

**Voice**
- **Interviewer voice:** ElevenLabs TTS, each line cached so it's paid for once.
- **Candidate voice:** ElevenLabs Scribe speech-to-text in about 1 s; audio is transcribed and discarded.
- **Hands-free turns:** voice-activity detection ends a turn after ~2.5 s of silence; hold-to-talk is available.
- **Silence rule:** no answer within 15 s is recorded as "no answer", and the interviewer moves to a different topic.
- **Captions** light up word by word in sync with the voice; "Type instead" is always available.
- **The orb:** a WebGL sphere with flowing liquid inside; warm while speaking, cool while listening.

### The interviewer

Each question is generated live from the candidate's submission, their repo and their earlier answers.

```mermaid
flowchart TD
    Q1["Approach<br/>how they framed and planned it"] --> Q2["Decision<br/>one choice and the alternatives rejected"]
    Q2 --> Q3["Counter<br/>pushes back on what they just said"]
    Q3 --> Q4["Constraint change<br/>10x scale, half the budget, new rule"]
    Q4 --> Q5["AI usage<br/>what AI did, where it was wrong"]
    Q5 --> Q6["Counter or reflection<br/>what they'd change, least sure about"]
```

- **Vague or dodged answer:** a counter-question on that exact point.
- **Strong answer:** a harder question, a counter or a constraint change.
- **At least 2 counter-questions** per round.
- **Specific, not generic:** questions name concrete details from the candidate's own code.
- **Style:** one question at a time, under 40 words, no praise, no preamble.

---

## Scoring and verdicts

The overall score (0–100) blends three independently scored parts. A part that didn't happen (e.g. no code in interview mode) drops out and the rest are rescaled.

```mermaid
pie showData title Overall score blend
    "Thinking rubric" : 40
    "Code" : 30
    "Follow-up answers" : 30
```

### 1 · Thinking rubric: 8 skills, one file each

Each skill lives in its own file (`web/src/lib/screening/skills/`) with its weight per mode, how it's probed, anchors for strong / adequate / weak, red flags, and when it counts as assessed.

| Skill | Build / Design | Case | Interview |
|---|---:|---:|---:|
| Decisions & trade-offs | **25** | **25** | **25** |
| Handling counter-questions | **20** | **20** | **20** |
| Problem framing & approach | 20 | 25 | – |
| Depth of thinking (edge cases, failure, scale) | 15 | 15 | 20 |
| AI collaboration & verification | 10 | 5 | – |
| Execution (the work exists and matches what they say) | 10 | 10 | – |
| Relevant experience & impact | – | – | 25 |
| Communication | – | – | 10 |

```mermaid
xychart-beta
    title "Build-mode skill weights"
    x-axis ["Decisions", "Counter-Qs", "Framing", "Depth", "AI use", "Execution"]
    y-axis "Weight" 0 --> 30
    bar [25, 20, 20, 15, 10, 10]
```

- Each assessed skill is scored **0–10 with quoted evidence** (Q3, A5, intro, submission).
- Anchors: **9–10** exceptional · **7–8** strong · **5–6** adequate · **3–4** weak · **0–2** none.
- A skill **never probed** in the session is marked "not assessed" and left out; the other weights are rescaled.
- **Counter-questions:** defending with reasons, or updating for a good reason, scores well. Bluffing, ignoring the challenge or folding without reasons scores badly.

### 2 · Code (build mode)

```mermaid
pie showData title Code score parameters
    "Requirements coverage" : 25
    "API design & correctness" : 20
    "Validation & error handling" : 20
    "Code structure & quality" : 15
    "Automated tests" : 10
    "README & run instructions" : 10
```

### 3 · Follow-up answers

Every answer is scored 0–10 on four equally weighted parameters; silences count as 0.
- **Answers the question** · **Technical accuracy** · **Depth & specificity** · **Ownership of the code**

### Measured signals (computed in code, not judged by the AI)
- Answers vs silences · median time to first word · slow starts (> 8 s) · typed answers
- Help requests, including requests for the solution · work minutes · late or auto-submitted

### Verdict rules (computed in code, never by the model)

```mermaid
flowchart TD
    A["Overall score + rubric + signals"] --> B{"Critical red flag?<br/>e.g. the work isn't theirs"}
    B -- "Yes" --> R["❌ Reject"]
    B -- "No" --> C{"Overall ≥ 70?"}
    C -- "Yes" --> D{"Counter-questions tested<br/>and scored ≥ 6/10?"}
    D -- "Yes" --> E{"Confidence<br/>not low?"}
    E -- "Yes" --> S["✅ Shortlist"]
    E -- "No" --> M["🟡 Maybe<br/>suggest a live interview"]
    D -- "No" --> M
    C -- "No" --> F{"Overall < 50?"}
    F -- "Yes" --> R
    F -- "No" --> M
```

- **Confidence** (low / medium / high) depends on how many real answers there were, whether work was submitted, and how much rubric weight was assessed (under 50% → low).
- **Also reported:** red flags, strengths, concerns, AI-collaboration summary, help dependence, and an **ownership check** (do the voice answers show they understand their own work?).

### What the recruiter sees
- **Ranked session list:** best first, with shortlist / maybe / reject badges, status and help count.
- **Review page:** overall score and verdict reason, confidence, signal chips, the score blend, per-skill scores with evidence, per-answer scores, the code score, transcripts with counter-questions highlighted, and the help log.
- **Round design:** why this mode was chosen, and the rubric (hidden from the candidate).

---

## Integrity checks

| Shortcut | How it shows up |
|---|---|
| Submitting someone else's repo | The interviewer reads the repo and asks about it directly; mismatch → critical red flag → reject |
| AI wrote it and they don't understand it | Decision and counter-questions on *their* choices; can't explain → low scores |
| Looking up answers mid-call | Time to first word is recorded; 2+ silences or slow starts become a red flag |
| Pasting typed answers | Typed answers are marked and counted in the signals |
| Asking the assistant to solve it | Refused and logged as a solution request; penalised under AI collaboration |
| Seeing the rubric | Stripped on the server; the candidate API never returns it |
| Late submission | 2-minute grace, then flagged; auto-submit when the timer ends |

---

## Fairness, privacy and security

- **Same round, same rubric** for every candidate of a job; weights are fixed in code.
- **Never scored on** name, gender, age, accent or background; substance over grammar or transcription errors.
- **AI use is expected;** only unexplainable copy-paste is penalised.
- **Humans decide:** the AI ranks and explains, and the recruiter takes the next step.
- **Separate 128-bit tokens** for the candidate link and the review page.
- **Contact details removed** before anything reaches the AI; audio is never stored.
- **The voice endpoint** only speaks lines the server already holds; repo digests only call `api.github.com`.

---

## Tech stack

| Layer | Tools |
|---|---|
| Web app | Next.js 16, React 19, TypeScript, Tailwind CSS 4 |
| Data | Hirist MCP server (jobs, candidates, applications) |
| AI | Divyam AI (OpenAI-compatible): round design, help assistant, interviewer, scoring, job evaluation |
| Voice | ElevenLabs TTS (Flash v2.5) and Scribe speech-to-text |
| Ranking service | Python, FastAPI, APScheduler, scikit-learn (TF-IDF similarity), SQLite |
| Visuals | WebGL shader orb, jsPDF for resumes |

---

## Getting started

**Web app**
```bash
cd web
cp .env.example .env.local   # add HIRIST_MCP_KEY, DIVYAM_API_KEY, ELEVENLABS_API_KEY
npm install
npm run dev                  # http://localhost:3000
```

**Ranking service**
```bash
pip install -r requirements.txt
uvicorn app.main:app --port 8000
```

**Useful scripts**

| Command | What it does |
|---|---|
| `npm run match -- --resume samples/resume-priya-fullstack.pdf --roles "AI Engineer"` | Top 15 jobs for a resume, from the CLI |
| `npm run demo:seed` | Sample candidates + two live demo rounds |
| `npm run typecheck` | TypeScript check |

Full setup and code map: [web/README.md](web/README.md).

---

## Project structure

```
app/                     Python ranking service (filters, similarity, rubric, invites)
web/src/lib/hirist/      Hirist MCP client
web/src/lib/matching/    Resume → top 15 jobs (recall, enrich, pre-score, AI evaluation)
web/src/lib/tailor/      Tailored resume + no-fabrication fact check
web/src/lib/screening/   Round plan, session, interviewer, evaluation
  skills/                One file per scored skill
web/src/lib/voice/       ElevenLabs TTS + speech-to-text
web/src/app/candidate/   Job matching and the candidate's Screening tab
web/src/app/screen/      The live screening round (voice orb, workspace)
web/src/app/recruiter/   24-hour shortlist
web/src/app/screening/   Recruiter rounds, ranked list, review pages
docs/                    Design docs, deep dives, Q&A
```

---

## Docs

| Doc | What's in it |
|---|---|
| [Pitch and critique](docs/01-pitch-and-critique.md) | The idea and how it was stress-tested |
| [Hirist MCP](docs/02-hirist-mcp.md) | Tools, schema, limits |
| [Job matching](docs/06-job-matching.md) | Recall, pre-score weights, AI evaluation |
| [Candidate ranking spec](docs/candidate-ranking-spec.md) | Filters, similarity shortlist, rubric weights |
| [AI screening round](docs/07-screening.md) | Modes, voice, interviewer, scoring |
| [Screening deep dive & Q&A](docs/08-screening-deep-dive.md) | The 8 skill files, scoring math, 32 hard questions answered |
| [Demo runbook](docs/09-demo-runbook.md) | Sample candidates and the 5-minute demo |

---

## Team

Built at the Hirist Hackathon (December 2026) by **Vandan** and **Sarita Singh**.

- **Vandan:** candidate job matching, resume tailoring and the AI screening round.
- **Sarita Singh:** the recruiter 24-hour shortlist, the ranking service, and code and follow-up answer scoring.

Powered by **Hirist MCP**, **Divyam AI** and **ElevenLabs**.
