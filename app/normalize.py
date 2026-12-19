"""Map raw Hirist MCP payloads (get_job, get_candidate) onto the field names the pipeline uses.

Verified against live responses:
  get_job:       skills = ["Python (must-have)", "AWS"], cities = ["Bengaluru / Bangalore"]
  get_candidate: skills = ["Python", ...], current_city = "Bengaluru / Bangalore",
                 work_history = [{designation, start_year, end_year, is_current, ...}]
"""
import re

_MUST = re.compile(r"\(must-have\)\s*$", re.I)


def clean_skill(s) -> str:
    return _MUST.sub("", str(s)).strip()


def normalize_job(job: dict) -> dict:
    skills = []
    for s in job.get("skills") or []:
        if isinstance(s, dict):  # already in pipeline shape
            skills.append({"skill": clean_skill(s["skill"]), "is_mandatory": bool(s.get("is_mandatory"))})
        else:
            skills.append({"skill": clean_skill(s), "is_mandatory": bool(_MUST.search(str(s)))})
    return {**job, "job_skills": skills, "job_locations": list(job.get("cities") or [])}


def normalize_candidate(c: dict) -> dict:
    skills = [clean_skill(s["skill"] if isinstance(s, dict) else s) for s in c.get("skills") or []]
    experience = [
        {"designation": w.get("designation") or "", "company": w.get("company"),
         "start_year": w.get("start_year"), "end_year": w.get("end_year"),
         "is_current": bool(w.get("is_current"))}
        for w in c.get("work_history") or []
    ]
    return {**c, "candidate_id": c.get("id", c.get("candidate_id")),
            "candidate_skills": skills, "candidate_experience": experience}
