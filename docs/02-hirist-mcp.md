# 02: Hirist MCP

_Last updated: 2026-12-19_

## Connection

| | |
|---|---|
| Endpoint | `https://www.hirist.com/hiristTechground/mcp` |
| Transport | HTTP |
| Auth | `Authorization: Bearer <HIRIST_MCP_KEY>`, or `?key=<HIRIST_MCP_KEY>` for clients that only take a URL |
| Key | Personal key. Keep it in `.env` (gitignored). **Never commit it or paste it into docs.** |

Claude Code setup:
```bash
claude mcp add --transport http hirist https://www.hirist.com/hiristTechground/mcp \
  --header "Authorization: Bearer $HIRIST_MCP_KEY"
```

JSON config (Cursor and others):
```json
{
  "mcpServers": {
    "hirist": {
      "url": "https://www.hirist.com/hiristTechground/mcp",
      "headers": { "Authorization": "Bearer <HIRIST_MCP_KEY>" }
    }
  }
}
```

## The 15 tools

| Group | Tool | What it does |
|---|---|---|
| Jobs | `search_jobs` | Search by text, skills, city, experience, salary, work mode, company or posting date |
| | `get_job` | One job in full: description, skills, cities, salary, company and **its application funnel** |
| Candidates | `search_candidates` | Search about 1 lakh job seekers by skills, experience, city, expected CTC, notice period, company or institute tier |
| | `get_candidate` | One full profile: work history, education, skills, preferred cities and recent applications |
| Matching | `match_jobs_to_candidate` | Ranks active jobs for a candidate, with a **0–100 score and the reasons** |
| | `match_candidates_to_job` | Ranks candidates for a job by skills, experience, location and salary fit |
| Companies & applications | `search_companies` | Find companies that hire, or that appear in people's work histories |
| | `get_company` | Hiring activity: jobs by status and area, top skills, salary bands |
| | `list_applications` | Applications for a job, candidate or company, filtered by **recruiter outcome** |
| Insights | `skill_market_insights` | Demand and supply for a skill: jobs, salaries and candidates, by month |
| | `hiring_trends` | Jobs and applications per month and the most in-demand skills, by city or area |
| | `talent_flow` | Where a company's people came from and where they went next |
| Reference & SQL | `list_reference_data` | Exact filter values: cities, skills, functional areas, industries, notice periods |
| | `describe_schema` | Every table, column and query tip |
| | `run_sql` | Read-only SQL: one SELECT, up to 500 rows, 10-second limit (MySQL 8) |

## Schema (for `run_sql`)

**Jobs**
- `jobs`: id, company_id, title, designation, description, functional_area_id, industry_id, min_experience_yrs, max_experience_yrs, min_salary_lpa, max_salary_lpa, salary_disclosed, work_mode, is_premium, diversity_hiring, status, posted_at, applications_count
- `job_skills`: job_id, skill, is_mandatory
- `job_locations`: job_id, city_id

**Candidates**
- `candidates`: id, name, gender, headline, total_experience_yrs, current_company_id, current_city_id, functional_area_id, industry_id, current_ctc_lpa, expected_ctc_lpa, notice_period, highest_degree, graduation_year, open_to_relocate, career_break, last_active_on, joined_on
- `candidate_skills`: candidate_id, skill
- `candidate_experience`: id, candidate_id, company_id, designation, start_year, end_year, is_current
- `candidate_education`: id, candidate_id, institute_id, degree, specialization, course_type, start_year, end_year
- `candidate_preferred_cities`: candidate_id, city_id

**Applications, companies and lookups**
- `applications`: id, job_id, candidate_id, status, applied_on
- `companies`: id, name, is_hiring, industry_id, primary_city_id, jobs_posted, employees_in_data, first_job_posted, last_job_posted
- `institutes`: id, name, kind, tier
- `cities`: id, name, kind, region
- `industries`, `functional_areas`: id, name (functional_areas also has category, family)
- Views: `v_job_listing`, `v_candidate_profile` (names already joined in)

**Data notes**
- Salaries are in **LPA**.
- Jobs, skills, salaries and application outcomes are **real**. People, company and institute names are **fictional**.
- Application `status` is the recruiter's latest action: Applied, Viewed, Shortlisted, Rejected, Saved, Downloaded, Called or Other.
- Skill names are exact strings. Get the list from `list_reference_data` first.
- Full-text search: `MATCH(title, designation, description) AGAINST ('+kafka +golang*' IN BOOLEAN MODE)`.
- Experience fit: `min_experience_yrs <= X AND max_experience_yrs >= X`.

---

## What this means for our idea

### 1. The MCP is read-only
No tool applies to a job, sends an invite or writes anything back. So:
- **"Apply on behalf"** has to be **simulated**: we record the application in our own DB and show it as submitted.
- **Invites, screening sessions, submissions and scores** all live in **our own database**.

### 2. The candidates are fictional
Real candidates can't take the screening round. For a demo:
- Pick a few candidate profiles and **role-play them**, either ourselves or with an AI persona.
- Or let a **real user sign up** and map them onto a Hirist-style profile.

### 3. Matching is already built
`match_jobs_to_candidate` and `match_candidates_to_job` return scores with reasons. We **don't need our own embeddings or matching engine**, which saves Divyam credits. Our value is the **layer on top**: an LLM re-ranks and explains the matches, then tailors the resume and runs the screening.

### 4. Profiles are structured; there are no resume files
`get_candidate` returns work history, education and skills as fields. Resume tailoring becomes **"generate a resume tailored to this JD from structured data"**. That's easier, and it makes it easier to guarantee we never invent skills, because every claim traces back to a field.

### 5. "Last 24 hours" may return nothing
This looks like a **snapshot dataset**, so `applied_on` and `last_active_on` might not include recent dates. Make the window **configurable** (24h, 7d or 30d), or measure it relative to the latest date in the data. **TODO: check with `SELECT MAX(applied_on) FROM applications`.**

### 6. Real recruiter outcomes let us measure our shortlist
`list_applications` comes with **real recruiter decisions** (Shortlisted, Rejected, Called). We can check whether our AI shortlist agrees with what real recruiters did. For example: "our top 10 overlapped with X% of the candidates recruiters actually shortlisted." That turns a demo claim into a measured result. **This could be the strongest slide in the pitch.**

### 7. Persona scenarios can follow functional areas
`functional_areas` has `category` and `family`. Each family (backend, frontend, data, DevOps, product and so on) maps to one **scenario template**. `get_job` then fills in the details from the JD.

### 8. Extra features the candidate side gets almost for free
- **Skill-gap insights**: `skill_market_insights` shows which skills to learn next for the jobs the candidate wants, and what they pay.
- **Salary reality check**: compare the candidate's expected CTC with the job's salary band.
- **Company context**: `get_company` and `talent_flow` show where people at a company came from and where they went next.

## Feature → tool map

| Feature | Hirist MCP tools | Our side |
|---|---|---|
| Candidate: top 10 jobs | `get_candidate`, `match_jobs_to_candidate`, `get_job` | LLM re-rank and plain-language "why this fits" |
| Candidate: tailored resume | `get_candidate`, `get_job` | LLM resume generation (no invented skills) |
| Candidate: apply | none (read-only) | Simulated application stored in our DB |
| Recruiter: top 50 for a job | `get_job`, `match_candidates_to_job`, `list_applications`, `run_sql` | Configurable time window |
| Recruiter: scenario | `get_job`, `list_reference_data` (functional areas) | Scenario generator per functional-area family |
| Screening session | none | Sandbox, assistant chat log (Divyam), voice follow-up (ElevenLabs) |
| Shortlist to HR | `list_applications` (to benchmark against real outcomes) | Scoring rubric, explanations, report |
