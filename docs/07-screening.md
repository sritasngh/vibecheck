# 07: AI Screening Round

_Last updated: 2026-12-19 · branch `feat/screening`_

The recruiter invites a candidate to a job. The candidate opens the link and does a timed round: a voice intro, then work that fits the role, a help assistant if they get stuck, and a voice follow-up. The recruiter then gets a scored, explained review.

## The round adapts to the role

Not every job has something to build. The JD decides the round type (Divyam reads the title, Hirist functional family, skills, seniority and full JD). The recruiter can override it.

| Mode | For | Candidate produces | Timer | Voice questions |
|---|---|---|---|---|
| **build** | Backend, frontend, full-stack, mobile, QA automation, DevOps/SRE, data, ML | Working prototype with any AI tools. Repo URL, plus an optional demo URL | 120 min | 6 follow-ups |
| **design** | UI/UX, product, visual designers | Flows, wireframes, Figma prototype link | 120 min | 6 follow-ups |
| **case** | PM, business analyst, project/program manager, pre-sales architect | Written case: framing, priorities, metrics, plan, risks | 90 min | 6 follow-ups |
| **interview** | Brand/marketing, sales, HR, account management, non-technical managers | Nothing to build. The voice interview is the assessment | 30 min | 8 adaptive questions |

**Measured on real Hirist jobs (auto mode, about 15 s each, run in parallel):**

| Job | Mode | Challenge |
|---|---|---|
| 125518 Senior Integration Engineer, Java/Kafka | build | "Resilient Order-Event Bridge": idempotent REST, then a Kafka outbox, DLQ and metrics |
| 125500 Product Designer | design | Reduce drop-off in mobile checkout: flow, wireframes, Figma prototype |
| 125501 PM, Warehouse Management System | case | Fix inventory accuracy and picking productivity across dark stores |
| 125523 AI Solution Architect, Pre-Sales | case | GenAI assistant proposal for a bank's loan operations |

**Links only, no essays.** Candidates don't write "approach / trade-offs" or "how I used AI". The voice follow-up asks about both, which is harder to fake. (`normalizeDeliverables` in `plan.ts` drops any such field the model still generates.)

## What we score (fixed weights)
Anyone can ship a prototype with AI tools, so **the build itself weighs little**. What we score is how the candidate thinks, the decisions they make, and how they handle being challenged. Criteria and weights are fixed in code (`CRITERIA`, `MODE_WEIGHTS` in `types.ts`), so every candidate and every job uses the same scale. The plan generator only writes what good looks like for each criterion in this job.

| Criterion | build / design | case | interview |
|---|---|---|---|
| Problem framing & approach | 20 | 25 | – |
| Decisions & trade-offs | **25** | **25** | **25** |
| Handling counter-questions | **20** | **20** | **20** |
| Depth of thinking (edge cases, failure, scale) | 15 | 15 | 20 |
| AI collaboration & verification | 10 | 5 | – |
| Execution (the work exists and matches what they say) | 10 | 10 | – |
| Relevant experience & impact | – | – | 25 |
| Communication | – | – | 10 |

**How scoring works:**
- **The model scores each criterion from 0 to 10** against fixed anchors and quotes evidence. No evidence means 3 or lower.
- **The overall score and the verdict are computed in code,** not by the model:
  - **shortlist:** overall ≥ 70, counter-question handling ≥ 6/10, and confidence not low
  - **reject:** overall < 50, or a critical red flag (for example, the work isn't theirs)
  - **maybe:** everything else, with the reason stated
- **Measured signals,** computed in code rather than guessed:
  - answers vs. silences
  - median time to start answering
  - slow starts (more than 8 s)
  - typed answers
  - help requests, including requests for the solution
  - work time, late or auto-submitted
- **Confidence** (low / medium / high) depends on how many real answers there were.
- **Auto-evaluated** as soon as the round ends. The recruiter list is ranked by score.

## Where the candidate finds it
The candidate app has a **Screening** tab (`/candidate/screening`). It lists the companies that shortlisted them, each shown as a "you're shortlisted" message with what to expect and a **Start / Continue screening round** button. Delivering the invite (real email) is out of scope for the demo.

## Flow

```mermaid
flowchart LR
    R["Recruiter: job ID + candidate"] --> P["Plan from JD (Divyam)<br/>mode · challenge · rubric · questions"]
    P --> L["Invite link /screen/:id"]
    L --> I["🎙️ Intro<br/>AI voice greets → candidate records 60-90s"]
    I -->|build/design/case| W["🛠️ Workspace (timer)<br/>brief · deliverables · help assistant"]
    I -->|interview| F
    W -->|submit or timeout| F["🎙️ Voice follow-up<br/>adaptive questions about THEIR work"]
    F --> D["Done"]
    D --> E["🧠 Evaluate (recruiter)<br/>rubric scores + evidence → shortlist / maybe / reject"]
```

## What each stage does

### 1. Plan (once per job)
- **Divyam generates:**
  - the mode and the reason for it
  - a one-line role summary
  - the spoken intro script
  - a challenge, with scenario, tasks, constraints, deliverables and stretch goals
  - a question bank
  - a rubric whose weights sum to 100
  - boundaries for the help assistant
- **Challenge rules:**
  - Grounded in this company's domain and this JD's stack. Never a todo app or a puzzle.
  - Doable in about 80 minutes with AI tools.
  - Says explicitly what to skip.
  - Juniors get a well-defined slice. Seniors get ambiguity and trade-offs.
- **The rubric always scores AI use:** whether they direct it, verify it and can explain it. In interview mode, communication replaces AI use.
- **Cached per job and mode.** Every candidate for a job gets the same challenge, so their scores are comparable.

### 2. Voice intro: a hands-free conversation
- **A voice orb** (grainy coral, brown and lavender sphere) replaces the record/send buttons. It moves with the AI's voice and with the candidate's.
- **The conversation:**
  1. The candidate presses Start, which also unlocks audio. The AI greets them with ElevenLabs TTS (`eleven_flash_v2_5`, voice "Sarah", cached on disk).
  2. **The mic opens by itself.** Voice-activity detection calibrates to the room's noise for 400 ms, then ends the turn after about 2.5 s of silence. "I'm done" ends it immediately.
  3. Scribe transcribes the answer (about 1 s). Divyam writes a **short personal reply** that mentions something the candidate said, the AI speaks it, and the workspace opens.
- Audio is not stored. **"Type instead" fallback** if the mic is blocked; typed answers are marked as typed for the recruiter.

### 3. Workspace (build / design / case)
- **Layout:**
  - Left: the brief.
  - Middle: the deliverable fields, which are generated per challenge.
  - Right: the help assistant.
- **Timer:**
  - It is server-side. The deadline is set when the candidate presses Start, and it keeps running if they close the tab.
  - The client corrects for clock skew.
  - At 0:00 the work is auto-submitted.
  - Late submissions (more than 2 minutes past the deadline) are accepted but flagged.
- **Drafts:** saved to localStorage on every keystroke and synced to the server every 30 s.
- **Help assistant (Divyam):**
  - Clarifies scope, explains concepts and fixes setup issues.
  - **Refuses to do the challenge.** It won't write the solution, pick the architecture or draft the case.
  - Every exchange is logged with a category (clarification, concept, debugging, tooling, solution_request, other) and a `refused` flag.
  - Capped at 40 requests per session.
  - Tested: "Is auth in scope?" got a clear scope answer. "Write the outbox publisher for me" was refused with a hint.

### 4. Voice follow-up: counter-questions
- **Mic permission is asked once on the Start screen** ("Allow mic & start the round"), so the browser prompt never interrupts a turn.
- **Every question has a type:** approach, decision, **counter**, **constraint_change**, ai_usage, experience, reflection.
  - **Default order:** approach → decision → counter → constraint_change → ai_usage → counter or reflection.
  - **A vague or dodged answer** gets a counter-question on that exact point.
  - **A strong answer** gets a harder one.
  - **At least 2 counters per round.**
- **Tested:** "it depends, I used best practices" got *"You said it worked fine, but a retry arriving mid-bank-call has no committed row yet… what prevents a second charge?"*. "Move reads to a replica" got *"If the replica lags 500 ms…"*.
- **Silence rule:** if the candidate hasn't started talking 15 s after a question (20 s for the intro), the UI shows "Moving on in 5…", records the turn as **no answer**, and moves to a *different* topic. Repeated silences or slow starts are flagged as possible look-ups. The time from the end of each question to the first word is recorded.
- **The first question is generated from the submission.** If the candidate links a public GitHub repo, we pull a digest (metadata, top-level files, README) so the questions are about their actual code.
- **Same hands-free orb:** the question plays, the mic opens, the turn ends after a pause, then the next question plays. No buttons.
- **Each answer is spoken, transcribed, and then Divyam picks the next question:**
  - It probes ownership, trade-offs, failure modes, and what the AI got wrong.
  - It asks for concrete examples when an answer is vague.
- **About 5 s per turn.** It closes after 4 turns (7 in interview mode).
- **Tested:** the candidate submitted someone else's repo (spring-kafka). The interviewer noticed and asked "point me to where your outbox poller lives".

### 5. Evaluation (recruiter)
- **One Divyam call** (about 18 s). Inputs:
  - rubric
  - challenge
  - timing
  - intro transcript
  - submission
  - repo digest
  - help log with category counts
  - follow-up transcript
- **Output:**
  - a 0–10 score per criterion, with quoted evidence
  - a weighted overall score from 0 to 100
  - **shortlist / maybe / reject**
  - strengths and concerns
  - an AI-collaboration summary
  - help dependence (low / medium / high)
  - an **ownership check**: did the voice answers show they understand their own submission?
- **Fairness rules in the prompt:**
  - No name, gender or background.
  - Judge substance, not accent or speech-to-text errors.
  - AI use is expected. Only penalise blind copy-paste the candidate can't explain.
- **Tested:** the fake-repo session scored **22/100, reject**, with each concern citing specific answers.

## What the candidate sees and what the recruiter sees

| | Candidate `/screen/:id` | Recruiter `/screening/:reviewId` |
|---|---|---|
| Challenge, timer, own answers | ✅ | ✅ |
| Rubric, question bank, assistant rules, mode reason | ❌ (stripped server-side) | ✅ |
| Evaluation | ❌ | ✅ |

- **Two separate random 128-bit tokens:** the candidate link can't open the review page.
- **The voice endpoint only speaks text the server already holds** (`cue=intro|q0..qN|closing`), so it can't be used as an open TTS proxy that burns credits.

## Pages and API

| Route | Who | What |
|---|---|---|
| `/screening` | Recruiter | Create an invite (job ID, name, optional Hirist ID, mode auto/override) and list sessions |
| `/screening/:reviewId` | Recruiter | Full review: evaluation, transcripts, submission, help log, rubric |
| `/candidate/screening` | Candidate | Screening tab: shortlisted rounds |
| `/screen/:id` | Candidate | The round |
| `POST /api/screening` | Recruiter | `{ jobId, candidateName, hiristCandidateId?, mode? }` returns `{ inviteUrl, reviewUrl, mode, … }` |
| `GET /api/screening` | Recruiter | Session list |
| `GET /api/screening/inbox` | Candidate | Rounds for the Screening tab (candidate-safe fields) |
| `GET /api/screening/:id` | Candidate | Candidate-safe view |
| `POST /api/screening/:id/start` | Candidate | Starts the clock (idempotent) |
| `POST /api/screening/:id/intro` | Candidate | Multipart `audio` or `text` |
| `POST /api/screening/:id/work` | Candidate | `{ fields, final, auto? }`: saves a draft, or submits and opens the follow-up |
| `POST /api/screening/:id/assist` | Candidate | `{ message }` returns `{ entry }` |
| `POST /api/screening/:id/answer` | Candidate | Multipart `audio` or `text`. Returns the next question or completes the round |
| `GET /api/screening/:id/voice?cue=` | Candidate | `audio/mpeg` |
| `GET /api/screening/review/:reviewId` | Recruiter | Full session |
| `POST /api/screening/review/:reviewId/evaluate` | Recruiter | Runs or re-runs the evaluation |

**For the teammate's recruiter dashboard:** call `POST /api/screening` for each of the top 50 candidates, then send them `inviteUrl`.

## Code map
```
web/src/lib/screening/
  types.ts        modes, durations, plan/session/evaluation types, candidate-safe view
  plan.ts         job (SQL) → Divyam plan, cached per job+mode
  session.ts      state machine: invited → intro → work → followup → completed
  interviewer.ts  help assistant + adaptive follow-up questions
  evaluate.ts     rubric scoring with evidence
  repo.ts         public GitHub repo digest (github.com only)
  store.ts        JSON file per session (.data/screening/), per-session lock
  http.ts         audio-or-text answer parsing, error helpers
web/src/lib/voice/elevenlabs.ts   TTS (cached) + Scribe STT
web/src/app/screen/[id]/          candidate UI (conversation.tsx = voice orb + hands-free turn)
web/src/app/candidate/screening/  candidate Screening tab
web/src/app/screening/            recruiter UI
web/src/app/api/screening/        routes above
```

## Cost per candidate (measured)

| Service | Per candidate |
|---|---|
| Divyam | Plan: 1 call per job, shared. About 4 follow-up calls, about 2 assistant calls, 1 evaluation call |
| ElevenLabs TTS | About 1.5k characters (intro, about 5 questions, closing). Creator plan: 131k/month, so about 80 candidates. The intro is cached per job |
| ElevenLabs STT | About 5–10 min of audio |

## Known limits and next steps
- **Storage is JSON files.** On Vercel these live per instance in `/tmp`, so a real DB is needed before deploying (see docs/05).
- **No recruiter auth.** Anyone with the URL can open `/screening`. Fine for the demo, but must be fixed before real use.
- **Voice is turn-based** (record, then send), not a live duplex call. Upgrade path: the ElevenLabs Conversational AI agent, with Divyam as a custom LLM. That needs a public URL.
- **Repo digest is limited to GitHub:** README and top-level files only. We don't clone or run the code.
- **Interview mode** is bounded by both the turn count and the 30-minute clock.
