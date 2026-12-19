# 09: Stage demo runbook

How to run the 5-minute stage demo, what to prepare, and what to do when something breaks.

**The plan:**
- **3 sample candidates**, already scored by the real evaluator: one Shortlist, one Maybe, one Reject.
- **2 live rounds**, A and B: short build rounds with the repo link already filled in, and hold-to-talk on. A is for the stage. B is a spare: a second presenter, or a backup if A goes wrong.

---

## 1. One-time setup

1. **In `web/.env.local`**, add:
   ```
   DEMO_REPO_URL=https://github.com/<you>/<public-plp-repo>   # the repo the live candidate will defend
   DEMO_SITE_URL=https://<optional-live-demo-url>
   GITHUB_TOKEN=<optional: raises the GitHub limit from 60 to 5,000 requests/hour>
   ```
   The repo **must be public**, or the AI can't read it. It should be a real React product listing page (the challenge for job 6564), so the questions are about real code.
2. **Build the sample candidates**: `npm run demo:fixtures`
   - About 1 minute: 3 Divyam calls and one GitHub read.
   - It writes `web/demo/fixtures/*.json`, which is committed, so this only needs re-running if the evaluator changes.

## 2. Before going on stage (every time)

```bash
cd web
npm run demo:seed                 # both live rounds: "Vandan" (A) and "Guest" (B)
                                  # names: npm run demo:seed -- --name "Sarita" --name2 "Ravi"
npm run dev -- --port 3000
```

**What `demo:seed` does:**
- Moves any existing rounds to `.data/screening-archive/<time>/`. Nothing is deleted.
- Loads the 3 samples, dated today.
- Creates two fresh live rounds, A and B.
- Pre-generates the intro and closing voice lines.

**Links (fixed, so they can be bookmarked):**

| What | URL |
|---|---|
| Live round A (candidate) | http://localhost:3000/screen/demo-live-round-6564 |
| Live round A (review) | http://localhost:3000/screening/demo-live-review-6564 |
| Live round B (candidate) | http://localhost:3000/screen/demo-live-round-6564-b |
| Live round B (review) | http://localhost:3000/screening/demo-live-review-6564-b |
| Recruiter list | http://localhost:3000/screening |
| Candidate Screening tab | http://localhost:3000/candidate/screening |
| Sample, strong | http://localhost:3000/screening/sample-aarav-6564-review |
| Sample, borderline | http://localhost:3000/screening/sample-neha-6564-review |
| Sample, weak (red flag) | http://localhost:3000/screening/sample-rohit-6564-review |

**The samples:**

| Candidate | Score | Verdict | Shows |
|---|---|---|---|
| Aarav Mehta | 78 | **Shortlist** | Defends choices with reasons, admits what he doesn't know, caught an AI bug with a test |
| Neha Kapoor | 54 | **Maybe** | Decent build, but gives way when challenged ("Oh, I didn't think about sharing") |
| Rohit Verma | 9 | **Reject** | Submitted Vercel's public storefront template as his own: **critical red flag** |

They are fictional and labelled **sample** on the recruiter list. The scores are real output from the evaluator.

**Open these tabs in this order:**
1. Home
2. `/candidate` with the sample resume ready
3. `/screening`
4. The live round
5. Aarav's review page

**Do not switch git branches while the dev server is running.** It can trigger an endless reload loop. If it happens, stop the server, run `rm -rf .next`, and start it again.

## 3. The 5-minute script

| Time | Screen | What to say and do |
|---|---|---|
| 0:00 | Home | "Anyone can build a prototype with AI now, so we hire on how people **think**." |
| 0:20 | `/candidate` | Upload the sample resume, show the top 15 real Hirist jobs with reasons, then download a tailored resume PDF |
| 1:20 | `/screening` → Screening tab | "Recruiter shortlists, and the candidate gets the round in their **Screening** tab." |
| 1:40 | **Live round** | Start → the orb speaks the intro → **hold Space** and introduce yourself (10 seconds) → the orb replies |
| 2:20 | Workspace | Show the challenge built from the JD and the help assistant. The repo is pre-filled → **Submit** |
| 2:40 | Follow-up | 2–3 voice questions about **the code in that repo**. Let the audience hear one counter-question |
| 3:40 | `/screening` | The live round shows "scoring…", then a score. Meanwhile, sort the 3 samples |
| 4:00 | Rohit's review | "He submitted Vercel's public template. Caught, critical red flag, rejected." |
| 4:20 | Aarav's review | Evidence quotes per skill, the counter-question score, why he's shortlisted |
| 4:40 | Close | Sponsors: Hirist MCP (real jobs), Divyam (designs, interviews, scores), ElevenLabs (voice). "We don't test whether you can build with AI. We test whether you can defend what you built." |

**Who does what:** one person talks and one person drives. The live candidate wears a headset.

## 4. If something breaks

| Problem | Do this |
|---|---|
| No WiFi / an API is down | Switch to the phone hotspot. If it's still down, play the backup screen recording |
| The voice doesn't play | The captions still show; keep going. Check the ElevenLabs key and credits afterwards |
| The mic picks up the hall | Hold-to-talk is on by default in the demo round (switch in the header) |
| The candidate freezes | Click **Type instead**, or let the countdown move on (that's a feature: "silence is recorded") |
| The live score is slow | It takes about 20 s. Talk through the samples while waiting, then refresh |
| You need to redo the live round | Switch to round B straight away. Or reset just one round: `npm run demo:seed -- --only a` (or `b`); the samples and the other round are left alone |
| Endless page reloads | Stop the dev server, `rm -rf web/.next`, restart |

## 5. Backups to prepare
- **A screen recording** of the full run, made after a clean `demo:seed`.
- A phone hotspot.
- A headset or clip-on mic.
- Screenshots of the 3 sample review pages.

## 6. What's in the code

| Piece | Where |
|---|---|
| Short demo round (10 min, 3 follow-ups, repo pre-filled) | `createSession({ demo: true })` in `web/src/lib/screening/session.ts`; "Short demo round" checkbox on `/screening` |
| Hold-to-talk | `pushToTalk` in `web/src/app/screen/[id]/conversation.tsx`; switch in the round header |
| Sample candidates | `web/scripts/demo-fixtures.mts` → `web/demo/fixtures/` |
| One-command reset | `web/scripts/demo-seed.mts` |
| Sample candidates kept out of the candidate's tab | `web/src/app/api/screening/inbox/route.ts` |
