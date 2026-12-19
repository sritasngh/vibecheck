"""Step 3: weighted rubric scoring with Claude. Identity fields are never sent."""
import hashlib
import json
import re

import anthropic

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


def score_candidate(job: dict, cand: dict) -> dict:
    global _client
    key = hashlib.sha256(json.dumps(
        [config.ANTHROPIC_MODEL, job, _blind(cand), config.RUBRIC], sort_keys=True, default=str
    ).encode()).hexdigest()
    cached = db.get_cached_score(key)
    if cached:
        return cached
    _client = _client or anthropic.Anthropic()
    msg = _client.messages.create(
        model=config.ANTHROPIC_MODEL, max_tokens=1500,
        messages=[{"role": "user", "content": _prompt(job, cand)}],
    )
    text = "".join(getattr(b, "text", "") for b in msg.content if getattr(b, "type", "") == "text")
    data = _parse(text)
    total, breakdown, missing = _total(data.get("scores"))
    result = {"total": round(total, 1), "breakdown": breakdown,
              "strengths": data.get("strengths", []), "concerns": data.get("concerns", []),
              "missing_criteria": missing}
    db.put_cached_score(key, result)
    return result
