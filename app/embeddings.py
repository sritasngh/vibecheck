"""Step 2: similarity shortlist.

Currently TF-IDF cosine similarity (no model download). Not a neural embedding yet: see docs/candidate-ranking-spec.md.
"""
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity


def job_text(job: dict) -> str:
    skills = " ".join(s["skill"] for s in job.get("job_skills", []))
    return f"{job.get('title', '')} {job.get('description', '')} {skills}"


def candidate_text(c: dict) -> str:
    desigs = " ".join(e.get("designation", "") for e in c.get("candidate_experience", []))
    skills = " ".join(c.get("candidate_skills", []))
    return f"{c.get('headline', '')} {desigs} {skills}"


def shortlist(job: dict, cands: list[dict], n: int) -> list[dict]:
    if len(cands) <= n:
        return cands
    docs = [job_text(job)] + [candidate_text(c) for c in cands]
    try:
        m = TfidfVectorizer(stop_words="english").fit_transform(docs)
    except ValueError:  # empty vocabulary: nothing to rank on, keep input order
        return cands[:n]
    sims = cosine_similarity(m[0], m[1:])[0]
    ranked = sorted(zip(sims, cands), key=lambda t: -t[0])
    return [c for _, c in ranked[:n]]
