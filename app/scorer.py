"""Step 3: weighted rubric scoring with Claude. Identity fields are never sent."""
import hashlib
import json
import re

from openai import OpenAI

from . import config, db

_client = None
BLIND_FIELDS = {"name", "first_name", "last_name", "full_name", "candidate_name", "gender", "email", "phone"}


class ScoringError(RuntimeError):
    pass


def _blind(c: dict) -> dict:
    return {k: v for k, v in c.items() if k not in BLIND_FIELDS}


def _prompt(job: dict, cand: dict) -> str:
    return (
        "Score this candidate for the job. For each key below give an integer 0-10 and a one-line reason.\n"
        f"Keys: {', '.join(config.RUBRIC)}\n"
        "Also give 'strengths' (list of short strings) and 'concerns' (list of short strings).\n"
        'Reply with JSON only: {"scores": {"key": {"score": int, "reason": str}}, "strengths": [], "concerns": []}\n'
        "Notes: skill_report gives the computed skill overlap with the JD (facts, not a verdict). "
        "Scores are relative to other candidates for this job, so use the full 0-10 range. "
        "skill_recency = how recently the required skills were used; institute_tier is a minor factor; "
        "judge only on the data given.\n\n"
        f"JOB:\n{json.dumps(job, default=str)}\n\nCANDIDATE:\n{json.dumps(_blind(cand), default=str)}"
    )


def _to_score(v) -> int:
    """Accept 7, 7.0, "7", "7/10" from the model; clamp to 0-10."""
    if isinstance(v, bool) or v is None:
        return 0
    if isinstance(v, (int, float)):
        n = float(v)
    else:
        m = re.search(r"-?\d+(?:\.\d+)?", str(v))
        n = float(m.group(0)) if m else 0.0
    return max(0, min(10, round(n)))


def _total(scores) -> tuple[float, dict, list[str]]:
    breakdown, missing = {}, []
    scores = scores if isinstance(scores, dict) else {}
    for key, w in config.RUBRIC.items():
        entry = scores.get(key)
        if entry is None:
            missing.append(key)
            entry = {}
        elif not isinstance(entry, dict):
            entry = {"score": entry}
        s = _to_score(entry.get("score"))
        breakdown[key] = {"points": s / 10 * w, "max": w, "reason": str(entry.get("reason", ""))}
    return sum(b["points"] for b in breakdown.values()), breakdown, missing


def _parse(text: str) -> dict:
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise ScoringError("model reply had no JSON object")
    try:
        return json.loads(m.group(0))
    except json.JSONDecodeError as e:
        raise ScoringError(f"model reply was not valid JSON: {e}") from e


def _llm():
    global _client
    if _client is None:
        if not config.DIVYAM_API_KEY:
            raise ScoringError("DIVYAM_API_KEY is not set")
        _client = OpenAI(api_key=config.DIVYAM_API_KEY, base_url=config.DIVYAM_BASE_URL, timeout=120, max_retries=2)
    return _client


def score_candidate(job: dict, cand: dict) -> dict:
    key = hashlib.sha256(json.dumps(
        [config.MODEL, job, _blind(cand), config.RUBRIC], sort_keys=True, default=str
    ).encode()).hexdigest()
    cached = db.get_cached_score(key)
    if cached:
        return cached
    resp = _llm().chat.completions.create(
        model=config.MODEL, max_tokens=2000,
        messages=[{"role": "user", "content": _prompt(job, cand)}],
    )
    choice = resp.choices[0]
    if choice.finish_reason == "length":
        raise ScoringError("LLM output truncated (max_tokens=2000)")
    data = _parse(choice.message.content or "")
    total, breakdown, missing = _total(data.get("scores"))
    result = {"total": round(total, 1), "breakdown": breakdown,
              "strengths": data.get("strengths", []), "concerns": data.get("concerns", []),
              "missing_criteria": missing}
    db.put_cached_score(key, result)
    return result
