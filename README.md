# Vibecheck

**Hiring should test how people build with AI, not how well they write resumes.**

Vibecheck is an AI-powered hiring layer for [Hirist](https://www.hirist.tech), connected through the MCP server at `https://www.hirist.com/hiristTechground/mcp`. It helps candidates find and apply to the jobs that fit them best, and helps employers screen applicants with a hands-on, AI-assisted build round instead of a resume skim.

---

## Overview

Vibecheck works for both sides of the hiring process.

### For candidates
- **Smart job matching:** pulls live openings from Hirist via MCP and ranks the top 10 jobs most aligned with your profile.
- **Resume tailoring:** rewrites your resume for each job you select.
- **Approval-first apply:** nothing is submitted until you approve it.

### For employers
- **Fast candidate discovery:** for any job ID, fetches the top 50 candidates from the last 24 hours.
- **Automated invites:** sends each candidate a link to the AI screening round.
- **AI shortlist:** analyzes each candidate's work and sends the best ones to HR.

---

## The Screening Round

Once a candidate opens the invite link, they get a **2-hour** session made up of four stages.

| Stage | What happens |
|-------|--------------|
| 1. Introduction | A short spoken introduction using the voice feature. |
| 2. Build challenge | A scenario based on the job description. The candidate brainstorms and builds a working prototype with any AI tools they choose (Claude Code, Codex, etc.). |
| 3. Voice follow-up | After submitting, a voice assistant asks follow-up questions about the idea, design choices and trade-offs. |
| 4. Evaluation | The AI reviews everything and produces a ranked shortlist for HR. |

### Screening assistant
During the build phase, a screening assistant is available if a candidate is stuck or needs clarification. It unblocks them without solving the challenge. Every interaction is logged, so the evaluation can see how collaborative the candidate was and how many times they needed help.

### What gets evaluated
- The submitted prototype
- The full chat and collaboration history
- How often and why the candidate asked for help
- The voice follow-up conversation

The output is a ranked, explainable shortlist sent back to the company's HR team.

---

## Flow

```mermaid
flowchart LR
    subgraph C["👩‍💻 Candidate side"]
        direction TB
        C1["Candidate profile"] --> C2["Hirist MCP<br/>fetch open jobs"]
        C2 --> C3["Top 10 matched jobs"]
        C3 --> C4["Tailored resume<br/>per selected job"]
        C4 --> C5{"Candidate<br/>approves?"}
        C5 -- "Yes" --> C6["Apply on Hirist"]
        C5 -- "No" --> C3
    end

    subgraph E["🏢 Employer side"]
        direction TB
        E1["Job ID"] --> E2["Top 50 candidates<br/>last 24 hours"]
        E2 --> E3["Send AI screening<br/>invite links"]
    end

    C6 -. "applicants" .-> E2

    subgraph S["⏱️ AI screening round · 2 hours"]
        direction TB
        S1["🎙️ Voice introduction"] --> S2["🛠️ JD based build challenge<br/>Claude Code, Codex, any AI tool"]
        S2 <--> S3["🤝 Screening assistant<br/>unblocks and logs every help request"]
        S2 --> S4["📦 Prototype submitted"]
        S4 --> S5["🎙️ Voice follow-up questions"]
    end

    E3 --> S1
    S5 --> R1["🧠 AI analysis<br/>prototype + chat + help count + voice"]
    R1 --> R2["📋 Ranked shortlist"]
    R2 --> R3(["✅ Sent to company HR"])

    classDef cand fill:#e0f2fe,stroke:#0284c7,color:#0c4a6e
    classDef emp fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef scr fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef out fill:#dcfce7,stroke:#16a34a,color:#14532d
    class C1,C2,C3,C4,C5,C6 cand
    class E1,E2,E3 emp
    class S1,S2,S3,S4,S5 scr
    class R1,R2,R3 out
```

---

## Why Vibecheck?

Resumes show what people claim. A two-hour build session shows how they think, how they use AI, how they handle ambiguity, and how well they explain their work.

---

## Roadmap

- [ ] Hirist MCP integration for jobs and candidates
- [ ] Candidate profile to job matching (top 10)
- [ ] Resume tailoring and approval-based apply
- [ ] Candidate fetch and invite flow (top 50, last 24h)
- [ ] Screening session (2h timer, voice intro, build workspace)
- [ ] Screening assistant with help logging
- [ ] Voice follow-up interviewer
- [ ] AI evaluation and shortlist report for HR

---

## Status

Early stage, built as a hackathon project.