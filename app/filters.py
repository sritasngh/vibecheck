"""Step 1: hard filters (experience floor, location). Failures go to the near-miss list, never deleted.

Skill coverage is deliberately not a filter. Expects jobs/candidates already passed through app.normalize.
"""
import re

from . import config

_ALIASES = {"postgres": "postgresql", "js": "javascript", "node": "nodejs", "node.js": "nodejs",
            "k8s": "kubernetes", "reactjs": "react", "react.js": "react", "genai": "generative ai"}
# Job locations that accept anyone (Hirist uses these instead of a city).
_FLEXIBLE = ("any location", "anywhere", "multiple location", "others")


def _norm(s: str) -> str:
    s = str(s).lower().strip()
    s = _ALIASES.get(s, s)
    return re.sub(r"[^a-z0-9+#]", "", s)


def skill_names(skills) -> set[str]:
    return {_norm(s["skill"] if isinstance(s, dict) else s) for s in skills or []}


def skill_match(job_skills: list[dict], cand_skills) -> tuple[float, float]:
    """Returns (overall coverage, mandatory coverage). Empty requirement lists count as fully covered."""
    have = skill_names(cand_skills)
    allj = [_norm(s["skill"]) for s in job_skills]
    mand = [_norm(s["skill"]) for s in job_skills if s.get("is_mandatory")]
    cov = lambda xs: (sum(x in have for x in xs) / len(xs)) if xs else 1.0
    return cov(allj), cov(mand)


def skill_report(job_skills: list[dict], cand_skills) -> dict:
    """Per-candidate skill facts passed to the scorer and the report (no threshold applied)."""
    have = skill_names(cand_skills)
    mand = [s["skill"] for s in job_skills if s.get("is_mandatory")]
    matched = [m for m in mand if _norm(m) in have]
    overall, mandatory = skill_match(job_skills, cand_skills)
    return {"mandatory_matched": len(matched), "mandatory_total": len(mand),
            "mandatory_missing": [m for m in mand if _norm(m) not in have],
            "overall_coverage": round(overall, 2), "mandatory_coverage": round(mandatory, 2)}


def location_ok(job_cities: list[str], cand: dict) -> bool:
    if any(any(f in str(c).lower() for f in _FLEXIBLE) for c in job_cities):
        return True
    current = str(cand.get("current_city") or "").lower().strip()
    cities = {str(c).lower().strip() for c in job_cities}
    return current in cities or bool(cand.get("open_to_relocate"))


def apply_filters(job: dict, cand: dict) -> list[str]:
    """Return list of failed filters (empty = passes)."""
    failed = []
    min_exp = job.get("min_experience_yrs") or 0
    if (cand.get("total_experience_yrs") or 0) < min_exp:
        failed.append(f"min_experience: {cand.get('total_experience_yrs')} < {min_exp}")

    max_exp = job.get("max_experience_yrs")
    total = cand.get("total_experience_yrs") or 0
    if max_exp and total > max_exp + config.MAX_EXPERIENCE_TOLERANCE_YRS:
        failed.append(f"max_experience: {total} > {max_exp} + {config.MAX_EXPERIENCE_TOLERANCE_YRS:g} tolerance")

    if str(job.get("work_mode", "")).lower() != "remote" and not location_ok(job.get("job_locations") or [], cand):
        failed.append(f"location: {cand.get('current_city')!r} not in job cities and not open to relocate")

    # Skill coverage is not a filter: it is scored (see scorer) and ranked relative to the pool.
    return failed
