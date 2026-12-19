# Vibecheck: Daily Top-10 Candidate Ranking (Decision Record)

Reference for the agentic flow that takes the last 24 hours of applications for one job, ranks the applicants, and sends the top 10 to the AI screening round.

Legend: **[Decided]** = chosen by you. **[Proposed]** = my suggestion, not yet confirmed. **[Open]** = still needs an answer.

---

## 1. Goal

Once Hirist has collected a job's applications for the last 24 hours, one agentic flow finds the **top 10 best-suited candidates** for that role and moves them straight into the screening round (see `README.md`).

## 2. Data source: Hirist MCP

- **[Decided]** Server URL: `https://www.hirist.com/hiristTechground/mcp` (HTTP). The `hirist.tech` domain in the README is the website, not the MCP. The README should be corrected.
- Added to Claude Code for this project (local scope, token not in the repo). `claude mcp list` shows it connected.
- The server is **read-only**. It exposes about 10,000 companies, their 2025-2026 jobs, 100,000 candidates, and every application with the recruiter's outcome. Names of people, companies and institutes are fictional, and there is no contact info.
- Useful tools: `list_applications`, `get_job`, `get_candidate`, `search_candidates`, `match_candidates_to_job`, `run_sql`, `describe_schema`.
- Fields that the filters and scores rely on:
  - Jobs: `min_experience_yrs`, `max_experience_yrs`, `job_locations`, `job_skills(skill, is_mandatory)`, `work_mode`.
  - Candidates: `total_experience_yrs`, `current_city_id`, `open_to_relocate`, `candidate_skills`, `candidate_experience` (designation, start/end year), `candidate_education`, `institutes.tier`.
  - Applications: `applied_on`, `status` (Applied, Viewed, Shortlisted, Rejected, Saved, Downloaded, Called, Other).
- Known data limits:
  - Data runs to **15 Dec 2026**.
  - There are no Hybrid jobs.
  - Jobs have no industry.
  - Jobs are sampled at 30 per company.
- Consequence: applying and sending invites cannot go through the MCP, because it cannot write. Invite delivery needs our own mechanism.

## 3. Run configuration

| Item | Decision |
|---|---|
| Scope | **[Decided]** One job ID per run |
| Trigger | **[Decided]** Scheduled daily |
| Window | **[Decided]** Applications from the 24 hours before the run's trigger time |
| Window anchor | **[Decided]** Trigger time = now (UTC). An ISO datetime can be passed to replay a past window. |
| Date granularity | **[Decided]** `applied_on` is a DATE with no time of day. An application counts if its day overlaps the window, so the window can include up to 24h of extra applications. An exact 24h needs an applied-at timestamp from Hirist. |
| Stack | **[Decided]** Python + FastAPI + SQLite |
| LLM | **[Decided]** Claude Sonnet 5.5. **[Changed]** Divyam exposes only `divyam-as/claude-opus-5-5` on our account, so the scorer runs on Opus 5.5 (set via `VIBECHECK_MODEL`). |
| After ranking | **[Decided]** Auto-send screening invites to the top 10, with no human approval step |

## 4. Pipeline

```
Job ID
  -> Step 0: pull last-24h applicants + full profiles + JD skills
  -> Step 1: hard filters (fail = near-miss list)
  -> Step 2: embedding shortlist
  -> Step 3: weighted rubric scoring (LLM)
  -> Step 4: top 10 + near misses, with strengths and concerns
  -> Auto-send screening invites to the top 10
  -> Step 5 (offline): backtest and tune weights
```

### Step 1. Hard filters **[Decided, revised]**

| Filter | Rule |
|---|---|
| Minimum experience | `total_experience_yrs` is at least the job's `min_experience_yrs` |
| Location / relocation | Candidate's current city is one of the job's cities, **or** `open_to_relocate` is true. Remote jobs skip this check. Flexible job locations ("Anywhere in India", "Any Location", etc.) accept everyone. |

**Revised:** the 50% mandatory-skills knockout is **removed**. Skill coverage no longer filters anyone. It is computed per candidate (`skill_report`: mandatory matched/total, missing skills, overall coverage) and given to the scorer as facts. Reason: on job 125147 (7 must-haves), 0 of 11 applicants passed the 50% rule, and most matched 0–3 of 7.

Failing a filter does not delete the candidate. They move to the near-miss list with the failed filter recorded.

### Step 2. Embedding shortlist **[Decided]**

- Embed the JD and each candidate profile (headline, designations, skills), and rank by similarity.
- **[Proposed]** Keep the top **N = 40** for the LLM rubric stage.
- The MCP has no embeddings, so we compute them ourselves.

### Step 3. Weighted rubric **[Decided]**

Sonnet 5.5 scores each sub-criterion from 0 to 10 with a one-line reason. The final score is out of 100.

Top-level weights **[Decided]**: Skills 50, Experience 40, Education 10.

| Criterion | Weight | Sub-criteria |
|---|---|---|
| Skills match | 50 | Mandatory coverage **[Proposed: 30]**, preferred skills **[Proposed: 10]**, depth of use in work history **[Proposed: 10]** |
| Experience relevance | 40 | Role-title similarity **[Proposed: 12]**, skill recency **[Proposed: 10]**, company/domain fit **[Proposed: 8]**, career progression and stability **[Proposed: 10]** |
| Education | 10 | Degree level and field **[Proposed: 5]**, institute tier **[Proposed: 5]** |

Which sub-criteria are in: you selected all four experience factors (title similarity, skill recency, company/domain fit, career progression) and chose to include institute tier. The sub-weight numbers are my proposal.

Excluded: past recruiter outcomes are not a scoring input. They are used only for tuning (Step 5).

### Step 4. Output **[Decided]**

- Ranked **top 10** that passed all filters. Each has a total score, per-criterion breakdown, **strengths**, and **concerns**.
- If fewer than 10 pass the filters, show the passers and then a clearly separated **near-miss list**, each with the filter they missed.
- Never pad the main list with candidates who failed a filter.
- Candidates from the main list go to automatic screening invites. Near misses do not.

### Step 5. Tuning **[Decided]**

- Backtest on past jobs: compare the ranking to what recruiters did (`Shortlisted` and `Called` as positives, `Rejected` as negatives).
- Use the results to tune the weights and thresholds.
- **[Open]** Pick the agreement metric, for example precision@10 or NDCG. My default if unanswered: precision@10.

### Ranking is relative **[Decided]**

- No absolute cutoff anywhere. The pool is ordered by score, and the top 10 are the best of that pool, even if all scores are low.
- Each ranked candidate gets `rank` (1 = best) and the report gives `ranked_pool` (pool size).
- The LLM is told that scores are relative to other candidates for the job, so it should use the full 0–10 range.

## 5. Risks and guardrails

- **Thin skill signal:** candidates rarely list the JD's exact skill names (e.g. "Forward Deployment Engineering"), so skill coverage under-counts. Aliases help ("GenAI" = "Generative AI"). Ranking is relative, so the cost is weaker separation, not exclusion.
- **Bias:** institute tier can disadvantage candidates from lesser-known colleges, which is why it is kept at 5 of 100 points **[Proposed]**. Name and gender should never be given to the scoring model **[Proposed]**.
- **Auto-invite risk:** with no human review, any ranking error goes straight to candidates. Mitigations to consider: log every run and its scores, add a dry-run mode, and keep a kill switch.
- **Invite delivery:** the MCP has no contact info and cannot write, so a delivery channel is needed. **[Open]**
- **Cost:** a daily run is up to N=40 Sonnet calls per job, so cache per-candidate scores.

## 6. Open items

1. Job ID for the first run (or let me pick a recent active job with many applicants).
2. Confirm sub-weights and N = 40, or give your own.
3. Exact 24h window: needs an applied-at timestamp from Hirist. Until then, the window includes whole days that overlap it.
4. Invite delivery mechanism.
5. Backtest metric.
6. Fix the `hirist.tech` link in `README.md`.

## 7. Suggested build order

1. MCP client wrapper (jobs, applications, candidate profiles).
2. Hard filters with a near-miss list.
3. Embedding shortlist.
4. Rubric scorer with structured JSON output and reasons.
5. Report generator (top 10, strengths, concerns, near misses).
6. Daily scheduler plus invite hook.
7. Backtest harness and weight tuning.
