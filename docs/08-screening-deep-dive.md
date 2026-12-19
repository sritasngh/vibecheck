# 08: Screening round, deep dive and Q&A prep

How the AI screening round was built, step by step. It covers every AI check (now one **skill** file each), the scoring rules, and the questions a judge or recruiter is likely to ask, with honest answers.

Companion to [07-screening.md](07-screening.md), which is the feature reference. This doc is for explaining and defending it.

---

## 0. The pitch in 30 seconds

> Anyone can build a working prototype with AI tools in an hour now, so the prototype by itself proves very little. Our screening round looks at **how the candidate thinks**:
> - how they framed the problem
> - which decisions they made and why
> - how they respond when an AI interviewer **pushes back on their own work by voice**
>
> The round is designed from the real Hirist job description and adapts to the role: build, design, case study, or interview only. Every score comes with quoted evidence, and the verdict is computed by fixed rules in code, not by the LLM's mood.

**Three sponsor tools, each doing real work:**

| Sponsor | What it does in the screening round |
|---|---|
| **Hirist MCP** | The real job: title, JD, must-have skills, experience band, functional family |
| **Divyam AI** | Designs the round, runs the help desk, writes the interviewer's next question and the intro reply, and scores the candidate |
| **ElevenLabs** | The interviewer's voice (TTS, Flash v2.5) and the candidate's answers turned into text (Scribe STT) |

---

## 1. End-to-end flow

```
Recruiter                    Server                                   Candidate
─────────                    ──────                                   ─────────
job ID + name  ──POST──▶  Hirist MCP: load JD
                           Divyam: design round (cached per job+mode)
                           create session (2 random tokens)
               ◀─ links ─  candidate link /screen/:id
                           review link    /screening/:reviewId
                                                        Screening tab: "You're shortlisted"
                                                        Allow mic & start ─▶ timer starts
                           ElevenLabs TTS: intro  ──────▶ orb speaks
                                                        candidate speaks (auto turn-taking)
                           ElevenLabs STT ◀──── audio
                           Divyam: personal reply ─────▶ orb replies
                                                        [build/design/case] workspace + timer
                           Divyam help desk ◀──── question (logged, refuses to solve)
                                                        submit repo/Figma/case links
                           GitHub digest of the repo
                           Divyam: next question (adaptive, counter-questions)
                           ⟲ 6 turns (8 in interview mode)
                           closing line, round complete
                           Divyam: evaluate (auto, about 20 s)
               ◀───────── score, verdict, evidence, red flags on the review page
```

**Session states:** `invited → intro → work → followup → completed`. Interview mode skips `work`.

---

## 2. How each piece is built

### 2.1 Designing the round (`plan.ts`)
1. **Load the job from Hirist** with one SQL query through MCP. It returns:
   - title, company, functional family and category, experience range
   - the first 7,000 characters of the JD
   - the skills, with must-haves marked `*`
2. **One Divyam call** (structured JSON, validated with zod) returns:
   - `mode`: build / design / case / interview, chosen **from the role, not keywords**, with `mode_reason` stored for the recruiter.
   - `challenge` (null for interview mode). The rules it follows:
     - grounded in this company's domain and stack
     - doable in about 80 minutes with AI tools
     - says what to skip
     - matched to seniority: juniors get a well-defined slice, seniors get ambiguity and a decision to defend
   - `deliverables`: **links only**. Build asks for `repo_url` (required) and `demo_url` (optional). Design asks for a Figma or prototype link. Case asks for the written answer itself. Essay fields ("approach", "how you used AI") are removed in code by a regex, because the voice round asks those questions instead and spoken answers are harder to fake.
   - `question_bank`: 8 questions for interview mode, otherwise 6 angles: approach, decision, counter, constraint change, AI use, what you'd do differently.
   - `rubric_focus`: one job-specific line per skill. Weights are **not** chosen by the LLM.
   - `intro_script`: under 70 words.
   - `assistant_boundaries`: what the help desk may and may not do.
3. **Cached per job + mode** (key `v3:<jobId>:<mode>`). Every candidate for the same job gets the **same challenge**, so their scores are comparable.

### 2.2 The voice loop (`conversation.tsx`, `elevenlabs.ts`)
- **Speaking:**
  - The server turns text into speech with ElevenLabs (voice "Sarah", `eleven_flash_v2_5`, mp3 at 44.1 kHz/64 kbps).
  - The audio is cached on disk by text, so the intro is generated once per job.
  - The voice endpoint only speaks text the server already holds: cues `intro`, `ack`, `q1…qN`, `closing`.
- **Listening:** the browser records with MediaRecorder. Turn-taking is decided in the browser by checking the mic volume:

| Setting | Value | Why |
|---|---|---|
| Room calibration | first 400 ms | measures the noise floor of this room |
| Speech threshold | max(0.018, floor × 2.2) | a noisy room raises the bar |
| A sound counts as speech | after 300 ms | ignores clicks and coughs |
| Blip reset | under 300 ms, then 1.5 s quiet | a short noise doesn't start the turn |
| End of turn | `silenceMs` of quiet after more than 1.2 s of speech | intro 2.6 s, follow-ups 2.4 s |
| Max answer | intro 150 s, follow-ups 180 s | hard stop |
| **Silence rule** | no speech within 15 s (20 s for the intro) | the round moves on and records `noAnswer` |
| Latency | from the end of the question to the first word | stored per answer |

- **Speech to text:** ElevenLabs Scribe (`scribe_v1`). The audio is transcribed and then discarded; only the text is kept.
- **Fallbacks:**
  - "Type instead" (recorded as `inputMode: text`, which the recruiter can see).
  - "Try again".
  - "I'm done" to end a turn manually.
  - If the mic is blocked, "Continue without mic".
- **The orb** is a WebGL fragment shader:
  - domain-warped fbm noise on a rotating sphere
  - key light from the lower left, specular highlight, lilac fresnel rim, static film grain
  - Colour mixes warm (speaking) → cool (listening).
  - Audio level drives warp, brightness and speed, through slow easing (0.07 up, 0.03 down) so it breathes instead of jittering.
  - A CSS fallback is used if WebGL is unavailable.

### 2.3 The help desk (`interviewer.ts → assistantReply`)
- Available only during the work stage, capped at 40 requests.
- **Allowed:** clarify scope, explain a concept, fix environment or tooling issues.
- **Refused:** writing the solution, picking the architecture, drafting the case answer. A refusal is stored as `refused=true, category=solution_request`.
- Every exchange is logged and shown to the recruiter. Repeated solution requests are a red flag for the `ai` skill.

### 2.4 The interviewer (`interviewer.ts → nextFollowupQuestion`)
- One Divyam call per turn. The output is `{kind, question}`: one question, under 40 words, no praise.
- **Question kinds:**
  - `approach`, `decision`, `experience`, `reflection`, `ai_usage`
  - `counter`: pushes back on something they just said, with a concrete scenario
  - `constraint_change`: "now traffic is 10×", "budget halved"
- **Default order:**
  - non-interview: approach → decision → counter → constraint_change → ai_usage → counter/reflection
  - interview: experience → decision → counter → constraint_change → counter → experience → decision → reflection
- **Adaptive rules:**
  - vague answer → a counter on that exact point
  - strong answer → a harder question
  - silence → a **different** topic (never rephrase the one they skipped)
  - at least 2 counters in total
  - **at most 2 counters on the same point** (new)
  - **Coverage (new, from the skill files):** the prompt lists the skills not yet tested and the question kinds that test them. When turns are running out, the next question **must** test one of them. This is what stops "AI use was scored but never asked".
- Context it sees: the challenge, the submission, a GitHub digest of the repo (README, top-level files, language, last push), the intro, and the full conversation with latency and silence markers.
- **If the LLM fails mid-round**, the round closes gracefully instead of leaving the candidate stuck.

### 2.5 Storage and security (`store.ts`, `types.ts`)
- One JSON file per session in `web/.data/screening/` (gitignored), written atomically (temp file + rename) under a per-session lock.
- **Two tokens per session**, each 128-bit random base64url: `id` for the candidate and `reviewId` for the recruiter.
- **The candidate view is stripped on the server** (`toCandidateView`) of the rubric, rubric focus, question bank, assistant rules, mode reason and evaluation. The candidate's browser never receives them.
- **The repo digest only calls `api.github.com`,** with a URL we build ourselves. A submitted link can't make the server fetch anything else.

---

## 3. Skills: every AI check in its own file

**Before:** the criteria, weights, anchors and probing rules were spread across `types.ts`, the plan prompt, the interviewer prompt and the evaluator prompt.

**Now:** each check is **one skill file** in `web/src/lib/screening/skills/`. The plan, the interviewer and the evaluator all read from these files, so a skill's weight, how it's tested and how it's scored can't drift apart.

```
skills/
  skill.ts          the ScreeningSkill interface + helpers (askedTurns, answeredTurns, hasIntro)
  index.ts          registry: SKILLS, skillsFor(mode), weightOf, untestedSkills(session), skillBrief
  approach.ts  decisions.ts  counter.ts  depth.ts
  ai.ts  execution.ts  experience.ts  communication.ts
```

**Each skill declares:**

| Field | Used by | Meaning |
|---|---|---|
| `weight` per mode | plan, evaluator | fixed weight; each mode sums to 100 |
| `probes` | interviewer | question kinds that test it (`[]` = judged from the work, not asked) |
| `evidence` | evaluator | where to look: voice, intro, submission, repo, help log, signals |
| `anchors` | evaluator | what strong (7–10), adequate (5–6) and weak (0–4) mean **for this skill** |
| `redFlags` | evaluator | patterns that pull the score down or become red flags |
| `assessed(session)` | evaluator, interviewer | did this session produce material to score it? If not, **not assessed** |

### 3.1 The 8 skills

| Skill | Build | Design | Case | Interview | Tested by | Assessed when |
|---|---|---|---|---|---|---|
| **Problem framing & approach** (`approach`) | 20 | 20 | 25 | – | `approach` | an approach or decision question was asked, or a case answer was submitted |
| **Decisions & trade-offs** (`decisions`) | 25 | 25 | 25 | 25 | `decision`, `counter` | any decision, counter, constraint or experience question was asked |
| **Handling counter-questions** (`counter`) | 20 | 20 | 20 | 20 | `counter`, `constraint_change` | a counter or constraint question was asked (**silence still counts**) |
| **Depth of thinking** (`depth`) | 15 | 15 | 15 | 20 | constraint, counter, decision | 2 or more real answers, or a case answer |
| **AI collaboration & verification** (`ai`) | 10 | 10 | 5 | – | `ai_usage` | an `ai_usage` question was asked (the help log alone is too thin) |
| **Execution** (`execution`) | 10 | 10 | 10 | – | judged from the work | they reached the work stage (not submitting counts as evidence) |
| **Relevant experience & impact** (`experience`) | – | – | – | 25 | `experience` | an experience question was asked, or they gave an intro |
| **Communication** (`communication`) | – | – | – | 10 | judged from all answers | any answer or intro |

**Why these weights:**
- Decisions (25) + counter-questions (20) + approach or experience (20–25) make up **65–70%** of every score.
- Execution is only 10% because AI tools make building cheap.
- AI collaboration is 10% for build and design but 5% for case, where the written answer is the work.
- Interview mode swaps approach, AI and execution for experience and communication.

### 3.2 What each skill rewards and penalises

| Skill | Strong | Weak | Red flags |
|---|---|---|---|
| approach | Restates the real problem, names what they cut and why | Jumped into features, can't say what was skipped | Plan doesn't match the submission; solved a different problem |
| decisions | Choice + a real alternative + why it lost + what it costs | "Best practice", no alternatives | Can't explain a choice visible in their own repo |
| counter | Defends with a reason **or** updates and says why; admits "I don't know" | Ignores, repeats, bluffs, folds without reasons | Bluffing; silent on 2+ challenges in a row |
| depth | Raises failure modes and scale limits unprompted | Buzzwords that fall apart at "why" | Buzzword answers |
| ai | What they delegated vs kept, a concrete "AI was wrong, here's how I caught it" | Pasted without checking | Repeated solution requests; can't tell what the AI wrote |
| execution | Work exists, covers the core, matches what they said | Empty, placeholder, unrelated | Someone else's project; empty repo |
| experience | "I" not "we", a real situation, a measurable outcome | Hypotheticals to "tell me about a time" | Intro claims collapse under specifics |
| communication | Answers first, then supports it | Rambling, doesn't answer the question | – (accent and grammar are never penalised) |

### 3.3 Adding or changing a skill
1. Create `skills/<key>.ts` exporting a `ScreeningSkill`.
2. Add the key to `CRITERION_KEYS` in `types.ts` and register it in `skills/index.ts`.
3. Give it a weight in the modes that use it, and rebalance so each mode still sums to 100.
4. If it needs a new kind of question, add it to `QUESTION_KINDS` and describe it in the interviewer prompt.
5. Add a line for it to `RubricFocusSchema` so each plan writes a job-specific focus for it.

---

## 4. Scoring rules (`evaluate.ts`)

1. **Signals are computed in code, not guessed:**
   - minutes worked, late or auto-submitted
   - help requests and solution requests
   - answers, silences, typed answers
   - median start latency, and slow starts (over 8 s)
2. **Each skill is checked:** `assessed(session)` is true or false.
3. **One Divyam call** scores **only the assessed skills**, 0–10.
   - It gets each skill's own brief (anchors + red flags + job focus), plus the intro, submission, repo digest, help log and the full conversation with silence and latency markers.
   - It must quote evidence (Q3, A5, intro, submission).
   - Prompt rules:
     - No evidence for a listed skill means a score of 3 or lower.
     - Counter-questions reward reasons, not stubbornness.
     - A pattern of 2+ silences is a red flag; one silence is not.
     - Judge substance, not grammar or accent.
     - Never use name, gender, age, accent or background.
4. **The overall score is computed in code:** a weighted average over **assessed skills only**, with the weights rescaled, × 10, giving 0–100.
5. **Confidence:**

| Confidence | Rule |
|---|---|
| low | assessed weight under 50%, or fewer than 3 spoken answers |
| high | spoken answers ≥ max(4, turns − 1), and work submitted (or interview mode), and assessed weight ≥ 70% |
| medium | everything else |

6. **Verdict, by fixed rules, in this order:**

| Condition | Verdict |
|---|---|
| critical red flag (e.g. the work isn't theirs) | **Reject** |
| overall ≥ 70 **and** counter-questions tested **and** counter ≥ 6/10 **and** confidence not low | **Shortlist** |
| overall < 50 | **Reject** |
| anything else | **Maybe**, with the reason spelled out (e.g. "Score 74, but weak under counter-questions (4/10)" or "counter-questions never tested") |

**A high score alone never shortlists.** The candidate must also have held up under pushback.

### 4.1 Worked example: Vandan's backend round (job 125190)
Re-scored as a dry run with the skill files (not saved):

| Skill | Weight | Assessed? | Score | Weighted |
|---|---|---|---|---|
| approach | 20 | ❌ never asked | – | – |
| decisions | 25 | ✅ | 3 | 75 |
| counter | 20 | ✅ | 2 | 40 |
| depth | 15 | ✅ | 3 | 45 |
| ai | 10 | ❌ never asked | – | – |
| execution | 10 | ✅ (repo "hvj") | 1 | 10 |

- **Total:** 170 / 70 assessed weight = 2.43, × 10 = **24 / 100 → Reject** (high confidence).
- **Before:** the old scoring gave **23**. It counted approach and AI as low marks even though neither was ever asked.
- **What changed:** the verdict is the same, but it's now **fair**. Skills never probed no longer drag the score down. Instead they reduce confidence, and the interviewer is now pushed to cover them.

---

## 5. Integrity: how we catch shortcuts

| Shortcut | How it shows up |
|---|---|
| Submitting someone else's repo | Repo digest (README, files, last push) vs what they say; questions reference their own code; critical red flag → reject. Tested: a well-known SDK repo scored 16, reject |
| AI wrote it and they don't understand it | Decision and counter questions on **their** choices; they can't explain → decisions and counter scores near 0 |
| Looking up answers mid-call | Latency to the first word is recorded; 15 s of silence moves on; 2+ silences or slow starts become a red flag |
| Typing instead of speaking (pasting) | `inputMode: text` is visible to the recruiter and counted in signals |
| Asking the help desk to solve it | It refuses and logs `solution_request`; visible on the review page and penalised under `ai` |
| Seeing the rubric | Stripped on the server; the candidate API never returns it |
| Late submission | Accepted within 2 minutes of grace, then flagged late; auto-submit when the timer ends |

---

## 6. What we tested for real

| Test | Result |
|---|---|
| Plans for 5+ real jobs across 4 role types | Correct mode every time (Java/Kafka → build, designer → design, PM → case, pre-sales → case, forced interview works) |
| TTS → STT round trip | Accurate transcript in about 1 s |
| Help desk | Scope question answered; "write it for me" refused with a nudge |
| Intro reply | Mentioned a real detail from the intro, about 3 s |
| Counter flow | Vague answer → immediate counter; 4 of 6 questions were counter or constraint |
| Fake repo | 16/100, reject, critical red flag, high confidence |
| Vandan's real backend round | 23 → 24 with the skills (reject, high confidence) |
| Skill weights | Each mode sums to 100 (checked by script) |
| Typecheck and lint | Clean |

**Not yet proven:**
- calibration on a genuinely **strong** candidate (we've only scored weak and fake ones)
- the voice turn-taking in a noisy hall
- run-to-run score variance

---

## 7. Known limits (say these before a judge does)

1. **Room noise gets transcribed.** In the backend round, one answer captured the hackathon announcer for about 9 minutes. Fix options:
   - Scribe speaker diarization (keep only the main speaker)
   - hold-to-talk for the demo
   - a headset
2. **JSON-file storage.** Fine for a demo; a database is needed before deploying (Vercel only allows writes to `/tmp`).
3. **No auth** on the recruiter pages; the review page is protected only by its unguessable link.
4. **Turn-based voice**, not a full-duplex call where the candidate can interrupt. Upgrade path: an ElevenLabs Conversational AI agent with Divyam as a custom LLM.
5. **The repo digest is shallow**: README and top-level files only. We don't clone, run or test the code.
6. **Shortlist → screening handoff is manual.** The teammate's Recruiter Shortlist ranks applicants and records invites (dry run). Its invite webhook could call `POST /api/screening` for each of the top 10, but that isn't wired up yet.
7. **One LLM scores everything.** Divyam currently routes to a single model, so there is no cross-model check.
8. **Scores are not benchmarked** against real hiring outcomes yet.

---

## 8. Critical questions, with answers

### A. Fairness and bias
**Q1. Isn't an LLM deciding who gets hired?**
No. The LLM gives **0–10 per skill with quoted evidence**. The overall score and the verdict are **computed in code** from fixed weights and thresholds. The recruiter sees every quote and the full transcript, and makes the final call. We produce a shortlist, not a hire.

**Q2. What about accents, non-native English, speech-to-text errors?**
The evaluator is told transcripts may contain recognition errors and to judge substance, not grammar or accent. Communication is weighted only in interview mode (10%), and its anchors don't mention fluency. The candidate can also type any answer.

**Q3. Could the LLM be biased by the name?**
The prompt forbids using name, gender, age, accent or background. The name does appear in the session today. A stricter version would strip the name before the evaluation call. It's a one-line change, and worth doing before real use.

**Q4. Is it fair that a nervous candidate who freezes gets moved on?**
- The silence limit is 15 s, or 20 s for the intro, with a visible countdown.
- One silence is **not** a red flag; only a pattern of 2 or more is.
- Skipped topics aren't repeated, so one blank doesn't snowball.
- They can type instead.

**Q5. Same job, different candidates, same test?**
Yes. The round plan is cached per job and mode, so every candidate gets the same challenge, rubric and question angles. The follow-up questions adapt to their answers, but the skills and weights are identical.

### B. Cheating and integrity
**Q6. They can just use ChatGPT for the whole challenge.**
That's allowed and expected. We assume the build is AI-assisted, which is why execution is only 10%. The 65–70% that matters is **spoken, live, about their own decisions**, with counter-questions that change the constraints. That's hard to outsource in real time.

**Q7. Couldn't someone have a second person or an AI whispering answers?**
- Latency to the first word is measured on every answer.
- Silences past 15 s are recorded.
- A pattern of slow starts is flagged.
- Counter-questions reference what they just said, so a scripted answer doesn't fit.

It's not proctoring and we don't claim it is. It raises the cost of cheating, and flags the pattern for the recruiter.

**Q8. What if they submit a famous open-source repo?**
The repo digest gives the evaluator the README, files and last push. In our test, a well-known SDK repo got a critical red flag → automatic reject (16/100).

**Q9. Can the candidate see the rubric or the hidden questions?**
No. The candidate API strips the rubric, focus, question bank, assistant rules and evaluation on the server. The recruiter link is a separate random token.

### C. Reliability of the AI
**Q10. LLMs are non-deterministic. Would the same session score the same twice?**
Mostly. The scale is anchored per skill, evidence is required, and the arithmetic and thresholds are in code. In our re-score, the same session went 23 → 24 even with the scoring change. We haven't measured variance across many runs yet. The next step is to score each session 3 times and use the median, flagging a spread above 10 points as low confidence.

**Q11. What if Divyam is down mid-interview?**
- The interviewer call fails → the round closes gracefully with the closing line.
- Evaluation runs in the background and can be re-run from the review page.
- The intro reply has a canned fallback.

**Q12. How do you know a "70" means a good candidate?**
Honestly, it's not calibrated against hiring outcomes yet. The thresholds (70 to shortlist, 50 to reject) are a starting point. The plan is to compare our verdicts with real recruiter decisions from Hirist `list_applications` and tune them.

**Q13. Why not let the LLM pick the weights per job?**
Then two jobs, or two runs, would weigh things differently, and scores wouldn't be comparable. The LLM writes **what good looks like for this job** (`rubric_focus`); the **weights stay fixed** in the skill files.

**Q14. What stops the interviewer from asking the same thing three times?**
- At most 2 counters on the same point.
- It never re-asks a skipped topic.
- It never repeats a question.
- The **coverage list from the skill files** forces it onto untested skills before the turns run out.

### D. Product and recruiter value
**Q15. Why would a recruiter trust this over a phone screen?**
It's the same structure every time. It covers the decision and pushback questions a good phone screen covers, with a timestamped transcript, quoted evidence and an explained verdict. It runs at 2 a.m. without a recruiter. The recruiter reviews 10 scored candidates instead of calling 50.

**Q16. What does a recruiter actually do with "Maybe"?**
The reason is spelled out, e.g. "Score 74 but weak under counter-questions", or "Strong score, too little evidence: consider a live interview". Maybe means "a human should look"; Reject and Shortlist can be bulk-actioned.

**Q17. Does this work for non-tech roles?**
Yes, that's why the mode is chosen per role. A brand manager gets a 30-minute voice interview, scored on experience, decisions, counter-questions, depth and communication. A PM gets a written case. We tested PM and pre-sales jobs from Hirist.

**Q18. Isn't a 2-hour round a big ask for candidates?**
- Build and design are 120 minutes, case 90, interview 30.
- The challenge is scoped to about 80 minutes **with** AI tools and says what to skip.
- It replaces a take-home that usually takes a weekend, plus a phone screen.

**Q19. What does the candidate get out of it?**
A real task from the actual job, a conversation instead of a form, and an instant "you're done". Next step: share a short strengths summary with them, which costs nothing extra.

### E. Privacy, security, compliance
**Q20. Where does candidate data go?**
- Audio goes to ElevenLabs for transcription and is then discarded; we store text only.
- Transcripts and submissions go to Divyam, which keeps logs. Resumes are redacted of contact details before any LLM call.
- Sessions are stored locally in a gitignored folder.

**Q21. Can someone open another candidate's review?**
Only with the review link, a 128-bit random token. There's no recruiter login yet; that's the first thing to add for production.

**Q22. Recording consent?**
The Start button says "Allow mic & start the round", and the browser's own permission prompt is required. A production version needs an explicit consent line and a retention policy (e.g. delete transcripts after 90 days).

### F. Scale and cost
**Q23. What does one candidate cost?**
- **Divyam:** about 10 calls (intro reply 1, about 6 questions, about 2 help, 1 evaluation; the plan is shared per job).
- **ElevenLabs:** about 2k TTS characters and 6–12 minutes of STT. The Creator plan (131k characters a month) covers about 60 full rounds.

**Q24. Can it handle 1,000 candidates?**
The design can: everything is per session, and the plan is cached per job. The storage can't yet: JSON files need to become a database, and a queue is needed for evaluation. Those are known, standard changes.

### G. Technical
**Q25. Why turn-based voice and not a live call?**
- It works in any browser with no streaming infrastructure.
- Each turn is a clean audio file we can transcribe accurately.
- We can measure latency per answer.

The orb and automatic turn-taking make it feel conversational. A full-duplex call is the upgrade path.

**Q26. How does it know when I've finished speaking?**
- It calibrates to the room for 400 ms.
- Speech is louder than 2.2× the noise floor.
- The turn ends after about 2.4 s of quiet once you've spoken for more than 1.2 s.
- Blips under 300 ms are ignored.
- "I'm done" ends it manually.

**Q27. Why are the skills separate files?**
- One place per check: the plan, the interviewer and the evaluator read the same definition, so they can't drift.
- Each skill can say whether a session actually tested it, so unasked skills aren't scored.
- Adding a skill is one new file.

### H. Demo-day questions to rehearse
**Q28. "Can you show a strong candidate?"** Have the seeded strong session ready (see the demo-kit plan).
**Q29. "What happens if I stay silent?"** Countdown, "Moving on", a new topic, and the silence is visible in the review.
**Q30. "Show me the evidence for this score."** Open the review page: each skill has its quote, and unasked skills show "not assessed".
**Q31. "Where exactly is each sponsor used?"** See the table in §0.
**Q32. "How is this different from HireVue-style video scoring?"**
- We don't score faces, tone or video.
- We score **reasoning about the candidate's own work, under pushback**.
- Every score is quoted and explained.
- The verdict rules are visible to the recruiter.

---

## 9. Where things live

| What | File |
|---|---|
| Skill definitions | `web/src/lib/screening/skills/*.ts` |
| Round design (Hirist + Divyam) | `web/src/lib/screening/plan.ts` |
| Interviewer, help desk, intro reply | `web/src/lib/screening/interviewer.ts` |
| Scoring + verdict | `web/src/lib/screening/evaluate.ts` |
| Session state machine | `web/src/lib/screening/session.ts` |
| Storage + tokens | `web/src/lib/screening/store.ts` |
| Repo digest | `web/src/lib/screening/repo.ts` |
| Voice (TTS/STT) | `web/src/lib/voice/elevenlabs.ts` |
| Orb + turn-taking | `web/src/app/screen/[id]/conversation.tsx`, `orb-shader.ts` |
| Candidate round UI | `web/src/app/screen/[id]/screen-app.tsx` |
| Recruiter review UI | `web/src/app/screening/[reviewId]/review-app.tsx` |
