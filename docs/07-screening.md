# 07: AI Screening Round

_Last updated: 2026-12-19 · branch `feat/screening` · owner: Vandan_

A recruiter shortlists a candidate for a Hirist job. The candidate finds the round in their **Screening** tab and takes a timed, voice-led round that fits the role. The recruiter gets a ranked, explained score.

**Core idea:** anyone can ship a prototype with AI tools now, so the build itself proves little. We test **how the candidate thinks**:
- how they frame the problem
- the decisions they make and why
- how they hold up when an interviewer pushes back

Contents:
1. [The round adapts to the role](#1-the-round-adapts-to-the-role)
2. [Candidate journey](#2-candidate-journey)
3. [Voice: the orb conversation](#3-voice-the-orb-conversation)
4. [The interviewer: counter-questions](#4-the-interviewer-counter-questions)
5. [Scoring](#5-scoring)
6. [Recruiter side](#6-recruiter-side)
7. [Security and privacy](#7-security-and-privacy)
8. [Pages, API, code, config](#8-pages-api-code-config)
9. [What was tested](#9-what-was-tested)
10. [Cost](#10-cost)
11. [Limits and next steps](#11-limits-and-next-steps)
12. [How to demo](#12-how-to-demo)

---

## 1. The round adapts to the role

Divyam reads the job's title, Hirist functional family and category, skills, seniority and full JD, then picks the round type. The recruiter can override it.

| Mode | For | Candidate submits | Timer | Voice questions |
|---|---|---|---|---|
| **build** | Backend, frontend, full-stack, mobile, QA automation, DevOps/SRE, data, ML | Repo link (required), demo link (optional) | 120 min | 6 |
| **design** | UI/UX, product and visual designers | Figma or prototype link | 120 min | 6 |
| **case** | PM, business analyst, project/program manager, pre-sales architect | The written case (framing, priorities, metrics, plan, risks) | 90 min | 6 |
| **interview** | Brand/marketing, sales, HR, account management, non-technical managers | Nothing: the voice interview is the assessment | 30 min | 8 |

**What the plan contains.** One Divyam call per job, cached per job and mode, so every candidate for a job gets the same round and their scores are comparable. It includes:
- the mode, and why it was chosen
- a one-line role summary
- the spoken intro script
- the challenge: scenario, tasks, constraints, deliverables, stretch goals
- a question bank
- what good looks like for each rubric criterion, for this job
- what the help assistant may and may not do

**Challenge rules:**
- Grounded in this company's domain and this JD's stack. Never a todo app or a puzzle.
- Doable in about 80 minutes with AI tools.
- Says what to skip.
- Juniors get a well-defined slice. Seniors get ambiguity and trade-offs.

**Links, not essays.** There are no written "approach", "trade-offs" or "how I used AI" fields: the voice follow-up covers those, and talk is harder to fake. `normalizeDeliverables` (`plan.ts`) drops any such field the model still generates. Case mode keeps its written answer, because that answer is the work.

**Measured on real Hirist jobs (auto mode, 11–16 s each):**

| Job | Mode | Challenge |
|---|---|---|
| 125518 Senior Integration Engineer, Java/Kafka | build | Resilient order-event bridge: idempotent REST, Kafka outbox, DLQ, metrics |
| 125190 Java/Node.js developer, fintech, 2–5 yrs | build | Idempotent payment-intent service; a test that fires 10 concurrent duplicates |
| 125500 Product Designer | design | Reduce drop-off in mobile checkout |
| 125501 PM, Warehouse Management System | case | Inventory accuracy and picking productivity across dark stores |
| 125523 AI Solution Architect, Pre-Sales | case (auto) or interview (forced) | GenAI proposal for a bank's loan operations |

---

## 2. Candidate journey

```mermaid
flowchart LR
    T["Screening tab<br/>'You're shortlisted'"] --> W["Welcome<br/>allow mic & start"]
    W --> I["🎙️ Intro<br/>orb greets · candidate talks · AI replies"]
    I -->|build / design / case| K["🛠️ Workspace (timer)<br/>brief · links · help assistant"]
    I -->|interview| F
    K -->|submit or 0:00| F["🎙️ Voice follow-up<br/>6 questions, with counter-questions"]
    F --> D["Done<br/>auto-scored for the recruiter"]
```

1. **Screening tab** (`/candidate/screening`): lists every company that shortlisted the candidate, each shown as a "🎉 You're shortlisted" message with the round type, the duration and what to expect. The button reads **Start**, **Continue** or **Submitted ✓**. Delivering invites (email) is out of scope for the demo.
2. **Welcome:**
   - Shows the role, the steps and the timer length.
   - **"Allow mic & start the round"** asks for microphone permission here, so the browser prompt never interrupts a turn. The same click unlocks audio, so the orb can speak straight away.
   - If the mic is blocked, the candidate can continue by typing.
3. **Intro:**
   - The orb greets the candidate, and the caption lights up word by word in time with the voice.
   - The mic opens by itself and the candidate talks for about a minute.
   - The AI replies personally, mentioning one specific thing the candidate said, then opens the challenge.
4. **Workspace** (build, design, case):
   - **Layout:** the brief on the left, the submission fields in the middle, the help assistant on the right.
   - **Timer:**
     - Runs on the server: the deadline is set at Start and survives closing the tab.
     - The client corrects for clock skew.
     - Turns amber at 15 minutes left and red at 5.
     - **Auto-submits at 0:00.** Submissions more than 2 minutes late are accepted but flagged.
   - **Drafts:** saved in the browser on every keystroke and synced to the server every 30 s.
   - **Help assistant (Divyam):**
     - Clarifies scope, explains concepts and fixes setup issues.
     - **Won't solve the challenge**: no solution code, no architecture choices, no drafting the case.
     - Every exchange is logged with a category (clarification, concept, debugging, tooling, solution_request, other) and a `refused` flag. Capped at 40 per session.
5. **Voice follow-up:** six spoken questions about the candidate's own work, including counter-questions (section 4).
6. **Done:** the orb says goodbye, the mic is released, and the round is scored automatically in the background.

During the round the site nav is hidden, and only the session header with its stepper and timer shows.

---

## 3. Voice: the orb conversation

A hands-free conversation. There's no record or send button.

| | How |
|---|---|
| **AI voice** | ElevenLabs TTS, `eleven_flash_v2_5`, voice "Sarah". Each line is cached on disk, so it's paid for once. The text is resolved on the server from a cue (`intro`, `ack`, `q0..qN`, `closing`), so the endpoint can't be used as an open TTS proxy |
| **Candidate voice** | Browser MediaRecorder, then ElevenLabs Scribe (`scribe_v1`) speech-to-text, about 1 s. Audio is not stored |
| **Turn end** | Voice-activity detection: calibrates to the room's noise for 400 ms, then ends the turn after about 2.2–2.6 s of silence once the candidate has spoken for 1.2 s or more. Coughs and clicks are ignored. "I'm done" ends it early |
| **Silence rule** | No speech **15 s** after a question (20 s for the intro): the screen shows "Moving on in 5…", the turn is recorded as **no answer**, and the interviewer moves to a **different topic** |
| **Latency** | The time from the end of each question to the first word is recorded for every answer |
| **Fallback** | "Type instead" at any turn. Typed answers are marked as typed for the recruiter |
| **Autoplay** | Browsers block sound until a click. The Start click unlocks it. After a refresh, "Tap anywhere to begin": any tap or key starts it, with no button on the orb |

**The orb** (`orb-shader.ts`, WebGL) is rendered like a real lit sphere, not a flat gradient:
- **Inside:** liquid that keeps flowing, made from warped noise sampled on a slowly rotating sphere.
- **Colours:** coral, rust and peach, with lavender streaks on the lit side.
- **Lighting:** a key light from the lower left, a dark upper right, a soft highlight and a lavender rim, with static film grain.
- **Around it:** a coloured glow behind it and a contact shadow underneath, so it reads as an object in the room.
- **States:**
  - **AI speaking:** warm colours. The flow speeds up and brightens slightly with the voice.
  - **Listening:** shifts to cool blue and lavender, with a live mic meter below.
  - **Thinking:** a faster swirl.
- **Smoothing:** voice reactions rise slowly and fall even more slowly, with very little edge wobble, so syllables don't make it twitch.
- **Fallback:** a CSS gradient sphere if WebGL is unavailable. Motion slows when the user prefers reduced motion.

---

## 4. The interviewer: counter-questions

Each follow-up question is generated live by Divyam (about 5 s) and tagged with a **kind**:

| Kind | Purpose |
|---|---|
| `approach` | How they framed and planned it |
| `decision` | One specific choice, and the alternatives they rejected |
| **`counter`** | Pushes back on what they *just* said: "If X happens, doesn't your Y break?" / "Why not Z?" |
| **`constraint_change`** | Changes one constraint: 10x scale, half the budget, a new compliance rule, a cut deadline |
| `ai_usage` | What they delegated to AI, where it was wrong, how they verified |
| `experience` | A concrete past situation they personally owned (interview mode) |
| `reflection` | What they'd do differently, or what they're least sure about |

**Default order:** approach → decision → counter → constraint_change → ai_usage → counter or reflection. Interview mode runs 8 turns, starting from experience.

**Adaptive rules:**
- **A vague or dodged answer** gets a counter-question on that exact point.
- **A strong answer** gets a harder question: a counter or a constraint change.
- **No answer:** move forward to a different topic, never rephrase the skipped one.
- **At least 2 counter-questions per round.**
- **Questions name concrete details** from the submission, the public GitHub repo (README and file list) or earlier answers, so they can't be answered generically.
- **Style:** one question at a time, under 40 words, no praise, no preamble.

**Example (test run, payment-intent challenge):**
- "It depends, I used best practices" got: *"You said it worked fine, but a retry arriving mid-bank-call has no committed row yet. What exactly prevents a second charge?"*
- "I'd move reads to a replica behind a cache" got: *"If a retry lands 200 ms after the first commit and the replica lags 500 ms, what stops a duplicate charge?"*
- The Stripe SDK submitted as "my repo" got: *"The repo you submitted is Stripe's official Node SDK. Where does your own idempotency code live?"*

---

## 5. Scoring

### Fixed rubric
Criteria and weights are **fixed in code**, one skill file per criterion in `web/src/lib/screening/skills/` (weights, how it's probed, anchors, red flags, and when it counts as assessed; see [08](08-screening-deep-dive.md#3-skills-every-ai-check-in-its-own-file)), so every candidate and every job uses the same scale. The plan only adds what good looks like for each criterion in this job.

| Criterion | build / design | case | interview |
|---|---|---|---|
| **Decisions & trade-offs** | **25** | **25** | **25** |
| **Handling counter-questions** | **20** | **20** | **20** |
| Problem framing & approach | 20 | 25 | – |
| Depth of thinking (edge cases, failure, scale) | 15 | 15 | 20 |
| AI collaboration & verification | 10 | 5 | – |
| Execution (the work exists and matches what they say) | 10 | 10 | – |
| Relevant experience & impact | – | – | 25 |
| Communication | – | – | 10 |

### How a score is produced (`evaluate.ts`)
1. **Measured signals**, computed in code:
   - answers vs. silences
   - median time to the first word
   - slow starts (more than 8 s)
   - typed answers
   - help requests, including requests for the solution
   - work minutes, late, auto-submitted
2. **Each skill is checked for whether this session tested it at all.** A skill never probed (e.g. AI use was never asked) is **not assessed**: it is left out and the other weights are rescaled.
3. **The model scores each assessed skill from 0 to 10** against that skill's anchors, with quoted evidence (Q3, A5, intro, submission):
   - 9–10 exceptional · 7–8 strong · 5–6 adequate · 3–4 weak · 0–2 none or contradictory
   - No evidence means 3 or lower.
   - **Counter-questions:** defending a choice with reasons, or updating it for a good reason, scores well. Bluffing, ignoring the challenge, or folding without reasons scores badly.
   - **Silences:** two or more silences or slow starts are flagged as possible look-ups.
4. **The overall score** (0–100) is the weighted average over assessed skills, computed in code.
5. **The verdict is computed in code**, not by the model:

| Verdict | Rule |
|---|---|
| **shortlist** | overall ≥ 70 **and** counter-questions were tested **and** scored ≥ 6/10 **and** confidence isn't low |
| **reject** | overall < 50, **or** a critical red flag (for example, the work isn't theirs) |
| **maybe** | everything else, with the reason ("strong score but weak under counter-questions", "too little evidence: do a live interview"…) |

6. **Confidence** (low / medium / high) comes from how many real answers there were, whether work was submitted, and how much of the rubric's weight was actually assessed (under 50% → low).
7. **Also reported:** red flags, strengths, concerns, an AI-collaboration summary, help dependence, and an **ownership check** (do the voice answers show they understand their own work?).

**Fairness rules:**
- Never uses name, gender, age, accent or background.
- Judges substance, not grammar or speech-to-text errors.
- AI use is expected; only unexplainable copy-paste is penalised.

**Auto-evaluated** as soon as the round completes. The recruiter can re-run it.

---

## 6. Recruiter side

- **`/screening`:**
  - Pick a Hirist job ID (sample chips provided), the candidate's name, an optional Hirist candidate ID, and the round type (auto or override). Then **"Shortlist & send invite"**.
  - Shows the round type, the challenge title, the candidate link and the review link.
  - **Session list, ranked:** scored candidates best-first, with a shortlist / maybe / reject badge, status and help count. "scoring…" while auto-evaluation runs.
- **`/screening/:reviewId`:**
  - **Score:** overall, verdict and the reason for it, confidence, red flags, and signal chips (silences, slow starts, typed answers, help use).
  - **Rubric table:** score and evidence per criterion.
  - **Transcripts:** the intro (with latency), the submission, the help-assistant log, and the voice conversation with each question's kind (counters highlighted) and a "silent for Xs: moved on" marker.
  - **Round design:** why this mode was chosen, and the rubric (hidden from the candidate).
- **For the teammate's top-50 dashboard:** call `POST /api/screening` once per candidate to shortlist them.

---

## 7. Security and privacy

| | Candidate `/screen/:id` | Recruiter `/screening/:reviewId` |
|---|---|---|
| Challenge, timer, own answers | ✅ | ✅ |
| Rubric, rubric focus, question bank, assistant rules, mode reason | ❌ (stripped server-side) | ✅ |
| Evaluation | ❌ | ✅ |

- **Two separate random 128-bit tokens:** the candidate link can't open the review page.
- **The voice endpoint only speaks text the server already holds.**
- **The repo digest only calls `api.github.com`,** with a URL we build ourselves, so a submitted link can't make the server fetch anything else.
- **Audio is transcribed and discarded.** Divyam sees transcripts and submissions, but no contact details.
- **API keys live only in `web/.env.local`** (gitignored).

---

## 8. Pages, API, code, config

### Pages
| Route | Who | What |
|---|---|---|
| `/candidate/screening` | Candidate | Screening tab: shortlisted rounds |
| `/screen/:id` | Candidate | The round |
| `/screening` | Recruiter | Shortlist and invite; ranked session list |
| `/screening/:reviewId` | Recruiter | Full review |

### API
| Route | Who | What |
|---|---|---|
| `POST /api/screening` | Recruiter | `{ jobId, candidateName, candidateEmail?, hiristCandidateId?, mode? }` returns `{ id, reviewId, inviteUrl, reviewUrl, mode, challengeTitle, durationMin }` |
| `GET /api/screening` | Recruiter | Session list with scores |
| `GET /api/screening/inbox` | Candidate | Screening-tab items (candidate-safe) |
| `GET /api/screening/:id` | Candidate | Candidate-safe session view |
| `POST /api/screening/:id/start` | Candidate | Starts the clock (idempotent) |
| `POST /api/screening/:id/intro` | Candidate | Multipart `audio` or `text` (+ `latencyMs`, or `noAnswer=1`). Returns the view with the AI's spoken reply (`intro.ack`) |
| `POST /api/screening/:id/work` | Candidate | `{ fields, final, auto? }`: saves a draft, or submits and asks the first question |
| `POST /api/screening/:id/assist` | Candidate | `{ message }` returns `{ entry }` (logged) |
| `POST /api/screening/:id/answer` | Candidate | Multipart `audio` or `text` (+ `latencyMs`, or `noAnswer=1`). Returns the next question, or completes and auto-scores |
| `GET /api/screening/:id/voice?cue=` | Candidate | `audio/mpeg` for `intro`, `ack`, `q0..qN`, `closing` |
| `GET /api/screening/review/:reviewId` | Recruiter | Full session |
| `POST /api/screening/review/:reviewId/evaluate` | Recruiter | Runs or re-runs the evaluation |

### Session state machine
`invited → intro → work → followup → completed`. Interview mode skips `work`.

### Code map
```
web/src/lib/screening/
  types.ts        modes, timers, turn counts, NO_START_SEC, CRITERION_KEYS,
                  question kinds, session/evaluation types, candidate-safe view
  skills/         one file per AI check (weights per mode, probes, anchors, red flags, assessed());
                  index.ts: skillsFor(mode), untestedSkills(session), skillBrief
  plan.ts         job (Hirist SQL) → Divyam plan; normalizeDeliverables; fixed rubric; cached per job+mode
  session.ts      state machine, silence/latency handling, intro reply, auto-evaluate on completion
  interviewer.ts  help assistant, counter-question follow-up interviewer, intro reply, closing line
  evaluate.ts     signals → anchored 0-10 scores with evidence → weighted overall → rule-based verdict
  repo.ts         public GitHub repo digest (api.github.com only, cached 10 min)
  store.ts        one JSON file per session (.data/screening/, gitignored), per-session lock
  http.ts         answer parsing (audio | text | noAnswer, latencyMs), error helpers
web/src/lib/voice/elevenlabs.ts     TTS (disk-cached) + Scribe STT
web/src/app/screen/[id]/
  screen-app.tsx  stages, timer, workspace, assistant chat
  conversation.tsx hands-free voice turn: VAD, silence rule, latency, captions, mic/audio unlock
  orb-shader.ts   WebGL sphere shader
web/src/app/candidate/screening/    candidate Screening tab
web/src/app/screening/              recruiter list + review
web/src/app/api/screening/          routes above
```

### Config (`web/.env.local`)
| Var | Default | |
|---|---|---|
| `DIVYAM_API_KEY` | required | plan, assistant, interviewer, evaluation |
| `HIRIST_MCP_KEY` | required | job details |
| `ELEVENLABS_API_KEY` | required | voice |
| `ELEVENLABS_VOICE_ID` | Sarah | interviewer voice |
| `ELEVENLABS_TTS_MODEL` | `eleven_flash_v2_5` | |
| `ELEVENLABS_STT_MODEL` | `scribe_v1` | |
| `GITHUB_TOKEN` | – | optional: raises the GitHub API limit for repo digests |
| `SCREENING_DIR` | `.data/screening` | where sessions are stored |

**Tunables in code:**

| Constant | Value | File |
|---|---|---|
| `NO_START_SEC` | 15 | `types.ts` |
| `MODE_DURATION_MIN` | 120 / 120 / 90 / 30 | `types.ts` |
| `MODE_FOLLOWUP_TURNS` | 6 / 6 / 6 / 8 | `types.ts` |
| Shortlist / reject thresholds | 70 / 50 | `evaluate.ts` |
| Slow start | 8 s | `evaluate.ts` |
| Help cap | 40 | `assist/route.ts` |
| Late grace | 2 min | `session.ts` |

---

## 9. What was tested

| Check | Result |
|---|---|
| Plan for 5 real jobs across 4 role types | Correct mode each time, challenges grounded in the JD |
| TTS, then STT round trip | Accurate transcript in about 1 s |
| Rubric and review token hidden from the candidate view | ✅ |
| Help assistant | "Is auth in scope?" answered. "Write the publisher for me" refused with a hint |
| Intro reply | Mentioned the candidate's real detail ("double-refund bug with idempotency keys"), about 3 s |
| Counter-questions | Vague answer, then an immediate counter. Strong answer, then a harder replica-lag scenario. 4 of 6 questions were counter or constraint |
| Silence | Recorded as no answer; flagged in signals and red flags |
| Fake submission (someone else's repo) | Interviewer challenged it; auto-score **16/100, reject, high confidence**, evidence per criterion |
| Auto-evaluation on completion | ✅ (about 20 s after the last answer) |
| Orb rendering | Checked in headless Chrome screenshots |
| Typecheck and lint | Clean |

**Not yet verified:**
- The orb motion, the voice-activity detection and the silence countdown in a real browser with a real mic (only the server side and screenshots were tested).
- Scoring of a genuinely strong candidate, to check calibration at the top end.

---

## 10. Cost

| Service | Per candidate |
|---|---|
| Divyam | Plan: 1 call per job (shared). Intro reply 1, follow-ups about 6, assistant about 2, evaluation 1 |
| ElevenLabs TTS | About 2k characters (intro cached per job; reply, about 6 questions, closing). Creator plan: 131k/month, so about 60 candidates |
| ElevenLabs STT | About 6–12 min of audio |

---

## 11. Limits and next steps

- **Storage is JSON files.** On Vercel only `/tmp` is writable, per instance, so a DB is needed before deploying.
- **No auth** on the recruiter pages or the Screening tab: the demo assumes one signed-in candidate.
- **Turn-based voice** (with auto turn-taking), not a duplex call where the candidate can interrupt. Upgrade path: the ElevenLabs Conversational AI agent, with Divyam as a custom LLM. That needs a public URL.
- **The repo digest** reads the README and top-level files only. We don't clone or run the code.
- **Invite delivery (email) isn't built.** The Screening tab stands in for it.
- **Next:**
  - a ranked HR shortlist across all candidates for a job, with a one-click "send to HR"
  - benchmarking our verdicts against real recruiter outcomes from Hirist `list_applications`

---

## 12. How to demo

1. Run `cd web && npm run dev`, then open http://localhost:3000.
2. **Recruiter** tab: pick a sample job chip (for example, the Java/Kafka engineer), enter a name, then **Shortlist & send invite**.
3. **Screening** tab: open the "You're shortlisted" message, then **Start**. Use Chrome and allow the mic.
4. **Talk:** the orb greets you, you introduce yourself, and it replies. Read the challenge, ask the help assistant something, then paste a repo link and submit.
5. **Answer the voice follow-up.** Try a vague answer to see a counter-question, or stay silent to see "Moving on in 5…".
6. **Recruiter** tab: the session shows "scoring…" and then a score. Open **Review** to see the rubric, the evidence, the signals and the transcript.
