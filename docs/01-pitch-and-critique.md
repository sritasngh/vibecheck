# 01: Pitch and Critique

_Last updated: 2026-12-19_

## The Pitch (v1, as pitched)

An AI job shortlister for Hirist with two sides.

### A. Candidate side: Job Copilot
1. Pull open jobs via the Hirist MCP.
2. Match against the candidate's profile and show the **top 10 best-fit jobs**.
3. **Tailor the resume** for each selected job.
4. **Apply on the candidate's behalf** once they approve.

### B. Recruiter side: AI Screening Round
1. For a job ID, fetch the **top 50 candidates from the last 24 hours**.
2. Send all 50 an invitation to an AI screening round.
3. Screening round (**2 hours total**):
   - **Intro**: voice-based.
   - **Build phase**: a scenario based on the JD. The candidate brainstorms and builds a **working prototype** using any AI tool they like (Claude Code, Codex, etc.).
   - **Screening assistant**: unblocks or clarifies when the candidate is stuck. Every interaction is logged, including how often help was needed.
   - **Voice follow-up**: after submission, a voice agent asks questions about the idea and the build.
4. AI analyzes the prototype, chat log and voice conversation, then **sends a shortlist to the company's HR**.

### Cross-cutting
- Different scenarios for different **personas / roles**.

---

## Critique

### Strong points
- **The build-with-AI format fits 2026.** It tests what the job actually involves now: scoping, prompting, judging AI output and shipping. LeetCode-style tests don't measure that.
- **The voice follow-up checks that the candidate understands their own build.** That makes "someone else built it" much harder to pull off.
- **The help log is a real signal** that few assessments capture.

### Main risks and tensions
1. **The two sides pull against each other.** Auto-apply with AI-tailored resumes produces more and noisier applications. The screening side exists to filter that noise. Both can live on one platform, but they shouldn't be built at the same time.
2. **Two hours is a lot to ask at the top of the funnel.** Strong candidates with options will drop out. Sending a cold invite for a 2-hour task to 50 people is a conversion problem.
3. **How do we see the build process?** If candidates use their own local tools, we only see the output. Getting the process needs a cloud sandbox, screen or terminal capture, or uploaded git and AI transcripts.
4. **"How often they asked for help" can't be penalized naively.** Asking good clarifying questions is a positive signal. Score the quality of the collaboration, not the count.
5. **Fairness and consistency.** If every candidate gets a different generated scenario, scores can't be compared. Everyone applying to one job ID needs the same scenario and rubric.
6. **AI-in-hiring regulation.** Covers India's DPDP Act, the EU AI Act (hiring is high-risk) and NYC LL144. HR has to stay the decision maker: AI ranks and explains, humans decide.
7. **Unit economics.** Voice and LLM calls per screening add up. See [03: Resources and Budget](03-resources-and-budget.md).
8. **Resume tailoring must never invent skills.** It reframes and reorders, nothing more. Otherwise it damages trust on the recruiter side.

### Initial recommendation
Build the **AI screening round first**, as one job ID, one scenario and one rubric, from start to finish. Treat the candidate copilot as phase 2, or as a light feature that feeds better profiles into screening.
