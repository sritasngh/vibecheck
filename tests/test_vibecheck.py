"""Tests use payload shapes captured from the live Hirist MCP (get_job, get_candidate, list_applications)."""
import asyncio
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone

import pytest

from app import config, db, filters, pipeline, scorer, embeddings
from app.mcp_client import HiristClient
from app.normalize import normalize_candidate, normalize_job, clean_skill

REAL_JOB = {  # get_job(125147), trimmed
    "id": 125147, "title": "Forward Deployed Engineer (3-20 yrs)", "description": "Build RAG apps in Python.",
    "min_experience_yrs": 3, "max_experience_yrs": 20, "work_mode": "Office",
    "cities": ["Bengaluru / Bangalore", "Kolkata", "Delhi NCR"],
    "skills": ["Forward Deployment Engineering (must-have)", "Generative AI (must-have)", "LLM (must-have)",
               "Machine Learning (must-have)", "Python (must-have)", "RAG (must-have)", "SQL (must-have)"],
}
REAL_CAND = {  # get_candidate(50259), trimmed
    "id": 50259, "name": "Ankit Arora", "gender": "Male", "headline": "Developer",
    "total_experience_yrs": 3.5, "current_city": "Bengaluru / Bangalore", "current_city_id": 2,
    "open_to_relocate": 0,
    "skills": ["Artificial Intelligence", "FastAPI", "LangChain", "Python", "RAG", "SQL", "Vector Databases"],
    "work_history": [{"designation": "Developer", "company": None, "start_year": 2024, "end_year": 2025, "is_current": 0}],
    "education": [{"institute_tier": "Tier 3", "degree": "MCA"}],
}


# A candidate who covers the job's mandatory skills (7/7).
STRONG_CAND = {**REAL_CAND, "skills": ["Forward Deployment Engineering", "Generative AI", "LLM",
                                       "Machine Learning", "Python", "RAG", "SQL", "FastAPI"]}


# ---------- normalization ----------
def test_clean_skill_strips_must_have_suffix():
    assert clean_skill("Python (must-have)") == "Python"
    assert clean_skill("AWS") == "AWS"


def test_normalize_job_extracts_mandatory_flags_and_cities():
    j = normalize_job(REAL_JOB)
    assert j["job_skills"][0] == {"skill": "Forward Deployment Engineering", "is_mandatory": True}
    assert j["job_locations"] == REAL_JOB["cities"]


def test_normalize_candidate_maps_work_history_and_skills():
    c = normalize_candidate(REAL_CAND)
    assert c["candidate_id"] == 50259
    assert c["candidate_skills"][0] == "Artificial Intelligence"
    assert c["candidate_experience"][0]["designation"] == "Developer"


# ---------- filters (regression for the bugs found in review) ----------
def test_strong_candidate_in_job_city_passes_all_filters():
    j, c = normalize_job(REAL_JOB), normalize_candidate(STRONG_CAND)
    assert filters.apply_filters(j, c) == []


def test_real_candidate_with_partial_skills_is_not_filtered_out():
    # Real candidate 50259 covers 3 of 7 mandatory skills. Skills are scored, not a knockout.
    j, c = normalize_job(REAL_JOB), normalize_candidate(REAL_CAND)
    assert filters.apply_filters(j, c) == []
    rep = filters.skill_report(j["job_skills"], c["candidate_skills"])
    assert rep["mandatory_matched"] == 3 and rep["mandatory_total"] == 7


def test_location_rejects_candidate_outside_cities():
    j = normalize_job(REAL_JOB)
    c = normalize_candidate({**REAL_CAND, "current_city": "Pune"})
    failed = filters.apply_filters(j, c)
    assert any(f.startswith("location") for f in failed)


def test_relocation_flag_passes_location():
    j = normalize_job(REAL_JOB)
    c = normalize_candidate({**STRONG_CAND, "current_city": "Pune", "open_to_relocate": 1})
    assert filters.apply_filters(j, c) == []


def test_flexible_job_location_accepts_anyone():
    j = normalize_job({**REAL_JOB, "cities": ["Anywhere in India/Multiple Locations"]})
    c = normalize_candidate({**STRONG_CAND, "current_city": "Pune"})
    assert filters.apply_filters(j, c) == []


def test_zero_skill_match_is_not_a_knockout():
    j = normalize_job(REAL_JOB)
    c = normalize_candidate({**REAL_CAND, "skills": ["Excel"]})
    assert filters.apply_filters(j, c) == []


def test_experience_floor_still_filters():
    j = normalize_job(REAL_JOB)
    c = normalize_candidate({**STRONG_CAND, "total_experience_yrs": 1})
    assert any(f.startswith("min_experience") for f in filters.apply_filters(j, c))


def test_remote_job_skips_location():
    j = normalize_job({**REAL_JOB, "work_mode": "Remote"})
    c = normalize_candidate({**STRONG_CAND, "current_city": "Pune"})
    assert filters.apply_filters(j, c) == []


# ---------- MCP paging ----------
class FakePagedClient(HiristClient):
    def __init__(self, rows):
        self.rows = rows
        self.calls = []

    async def list_applications(self, job_id, **kw):
        self.calls.append(kw)
        off, lim = kw.get("offset", 0), kw.get("limit", 50)
        page = self.rows[off:off + lim]
        return {"totals_by_status": {}, "results": page, "offset": off,
                "has_more": off + lim < len(self.rows)}


def test_list_all_applications_follows_has_more():
    rows = [{"candidate_id": i, "applied_on": "2026-12-15"} for i in range(120)]
    h = FakePagedClient(rows)
    out = asyncio.run(h.list_all_applications(1))
    assert len(out) == 120
    assert [c["offset"] for c in h.calls] == [0, 50, 100]


# ---------- scorer parsing ----------
def test_to_score_accepts_messy_model_output():
    assert scorer._to_score("7/10") == 7
    assert scorer._to_score(7.4) == 7
    assert scorer._to_score(None) == 0
    assert scorer._to_score(99) == 10


def test_total_is_weighted_and_reports_missing_keys():
    full = {k: {"score": 10, "reason": "x"} for k in config.RUBRIC}
    total, _, missing = scorer._total(full)
    assert total == 100 and missing == []
    total, _, missing = scorer._total({"mandatory_coverage": {"score": "5"}})
    assert total == 15 and "domain_fit" in missing


def test_rubric_weights_sum_to_100():
    assert sum(config.RUBRIC.values()) == 100


def test_parse_rejects_non_json():
    with pytest.raises(scorer.ScoringError):
        scorer._parse("no json here")


def test_blind_fields_removed_from_prompt():
    prompt = scorer._prompt({"title": "x"}, {**REAL_CAND, "gender": "Male"})
    assert "Ankit Arora" not in prompt and '"gender"' not in prompt


# ---------- shortlist guard ----------
def test_shortlist_handles_empty_vocabulary():
    cands = [{"headline": "", "candidate_experience": [], "candidate_skills": []} for _ in range(60)]
    job = {"title": "", "description": "", "job_skills": []}
    assert len(embeddings.shortlist(job, cands, 40)) == 40


# ---------- pipeline end to end with a fake MCP ----------
class FakeMCP(FakePagedClient):
    def __init__(self, apps, candidates):
        super().__init__(apps)
        self.candidates = candidates

    async def get_job(self, job_id):
        return REAL_JOB

    async def get_candidate(self, cid):
        return self.candidates[cid]


@pytest.fixture
def isolated(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DB_PATH", str(tmp_path / "t.db"))
    monkeypatch.setattr(config, "INVITE_WEBHOOK_URL", "")


def _run(monkeypatch, apps, cands, scorer_fn=None, dry_run=True, anchor="2026-12-15T12:00:00+00:00"):
    @asynccontextmanager
    async def fake_session():
        yield FakeMCP(apps, cands)
    monkeypatch.setattr(pipeline, "hirist_session", fake_session)
    monkeypatch.setattr(scorer, "score_candidate", scorer_fn or (lambda job, c: {"total": 50.0, "breakdown": {}, "strengths": [], "concerns": []}))
    return asyncio.run(pipeline.run_for_job(125147, dry_run=dry_run, anchor=anchor))


def test_pipeline_window_and_dedupe_and_near_miss(isolated, monkeypatch):
    apps = [
        {"candidate_id": 1, "applied_on": "2026-12-15"},
        {"candidate_id": 1, "applied_on": "2026-12-15"},   # duplicate
        {"candidate_id": 2, "applied_on": "2026-12-14"},   # outside 1-day window
        {"candidate_id": 3, "applied_on": "2026-12-15"},   # in window, fails location
    ]
    cands = {
        1: {**STRONG_CAND, "id": 1},
        2: {**STRONG_CAND, "id": 2},
        3: {**STRONG_CAND, "id": 3, "current_city": "Pune"},
    }
    rep = _run(monkeypatch, apps, cands)
    # trigger 2026-12-15 12:00 UTC -> window 14 Dec 12:00 to 15 Dec 12:00; the 14th overlaps, so 2 is in too
    assert rep["applicants"] == 3  # 1 (deduped), 2 (14 Dec overlaps), 3
    assert rep["passed_filters"] == 2
    assert [t["candidate_id"] for t in rep["top"]] == [1, 2]
    assert rep["near_misses"][0]["candidate_id"] == 3
    assert rep["scoring_errors"] == []


def test_one_scoring_failure_does_not_stop_run(isolated, monkeypatch):
    apps = [{"candidate_id": i, "applied_on": "2026-12-15"} for i in (1, 2)]
    cands = {i: {**STRONG_CAND, "id": i} for i in (1, 2)}

    def flaky(job, c):
        if c["candidate_id"] == 1:
            raise scorer.ScoringError("bad json")
        return {"total": 60.0, "breakdown": {}, "strengths": [], "concerns": []}

    rep = _run(monkeypatch, apps, cands, scorer_fn=flaky)
    assert [t["candidate_id"] for t in rep["top"]] == [2]
    assert rep["scoring_errors"][0]["candidate_id"] == 1


def test_dry_run_records_invites_but_sends_nothing(isolated, monkeypatch):
    apps = [{"candidate_id": 1, "applied_on": "2026-12-15"}]
    rep = _run(monkeypatch, apps, {1: {**STRONG_CAND, "id": 1}}, dry_run=True)
    assert rep["invites"] and all(i["status"] == "dry_run" for i in rep["invites"])


def test_no_applications_returns_clean_report(isolated, monkeypatch):
    rep = _run(monkeypatch, [], {})
    assert rep["top"] == [] and rep["note"] == "no applications in the window"


def test_day_fully_before_window_is_excluded(isolated, monkeypatch):
    apps = [{"candidate_id": 1, "applied_on": "2026-12-13"}]  # day ends 14 Dec 00:00, window starts 14 Dec 12:00
    rep = _run(monkeypatch, apps, {1: {**STRONG_CAND, "id": 1}})
    assert rep["applicants"] == 0


def test_trigger_default_is_now_utc():
    t = pipeline._trigger(None)
    assert t.tzinfo is not None
    start, end = pipeline.window_for(t)
    assert end - start == timedelta(hours=24)


def test_naive_anchor_is_treated_as_utc():
    assert pipeline._trigger("2026-12-15T12:00:00").tzinfo == timezone.utc


def test_genai_alias_matches_generative_ai():
    j = normalize_job({**REAL_JOB, "skills": ["Generative AI (must-have)"]})
    c = normalize_candidate({**REAL_CAND, "skills": ["GenAI"]})
    assert filters.skill_match(j["job_skills"], c["candidate_skills"]) == (1.0, 1.0)


def test_ranking_is_relative_and_numbered(isolated, monkeypatch):
    apps = [{"candidate_id": i, "applied_on": "2026-12-15"} for i in (1, 2, 3)]
    cands = {i: {**REAL_CAND, "id": i} for i in (1, 2, 3)}
    scores = {1: 40.0, 2: 85.0, 3: 62.0}
    rep = _run(monkeypatch, apps, cands,
               scorer_fn=lambda job, c: {"total": scores[c["candidate_id"]], "breakdown": {}, "strengths": [], "concerns": []})
    assert [t["candidate_id"] for t in rep["top"]] == [2, 3, 1]
    assert [t["rank"] for t in rep["top"]] == [1, 2, 3]
    assert rep["ranked_pool"] == 3


def test_low_absolute_scores_still_produce_a_top_list(isolated, monkeypatch):
    # No absolute cutoff: even if every score is low, the best of the pool is still returned.
    apps = [{"candidate_id": i, "applied_on": "2026-12-15"} for i in (1, 2)]
    cands = {i: {**REAL_CAND, "id": i} for i in (1, 2)}
    rep = _run(monkeypatch, apps, cands,
               scorer_fn=lambda job, c: {"total": 12.0 if c["candidate_id"] == 1 else 9.0, "breakdown": {}, "strengths": [], "concerns": []})
    assert len(rep["top"]) == 2 and rep["top"][0]["candidate_id"] == 1


def test_rank_endpoint_passes_integer_job_id(isolated, monkeypatch):
    from fastapi.testclient import TestClient
    from app import main
    seen = {}

    async def fake_run(job_id, dry_run=None, anchor=None, demo=False):
        seen["job_id"] = job_id
        return {"ok": True}
    monkeypatch.setattr(main, "run_for_job", fake_run)
    monkeypatch.setattr(config, "ADMIN_TOKEN", "")
    r = TestClient(main.app).post("/jobs/125348/rank")
    assert r.status_code == 200 and seen["job_id"] == 125348 and isinstance(seen["job_id"], int)
    assert TestClient(main.app).post("/jobs/abc/rank").status_code == 422


def test_report_carries_recruiter_profile_but_prompt_stays_blind(isolated, monkeypatch):
    apps = [{"candidate_id": 1, "applied_on": "2026-12-15"}]
    rep = _run(monkeypatch, apps, {1: {**STRONG_CAND, "id": 1}})
    prof = rep["top"][0]["profile"]
    assert prof["name"] == "Ankit Arora" and prof["skill_report"]["mandatory_total"] == 7
    assert rep["job"]["mandatory_skills"][0] == "Forward Deployment Engineering"


def test_demo_mode_replays_cutoff_window_as_now(isolated, monkeypatch):
    # Real applications are dated 15 Dec; demo runs "now" and still finds them, labelled as demo.
    apps = [{"candidate_id": 1, "applied_on": "2026-12-15"}, {"candidate_id": 2, "applied_on": "2026-12-10"}]
    cands = {i: {**STRONG_CAND, "id": i} for i in (1, 2)}

    @asynccontextmanager
    async def fake_session():
        yield FakeMCP(apps, cands)
    monkeypatch.setattr(pipeline, "hirist_session", fake_session)
    monkeypatch.setattr(scorer, "score_candidate", lambda job, c: {"total": 50.0, "breakdown": {}, "strengths": [], "concerns": []})
    rep = asyncio.run(pipeline.run_for_job(125147, dry_run=True, demo=True))
    assert rep["applicants"] == 1 and rep["top"][0]["candidate_id"] == 1
    assert rep["demo"]["source_window"]["end"].startswith("2026-12-15T23:59")
    assert rep["window"]["trigger"] > "2026-12-16"  # shown as now, not as the data cut-off
    assert rep["demo"]["shift_hours"] > 0


def test_demo_forces_dry_run(isolated, monkeypatch):
    from fastapi.testclient import TestClient
    from app import main
    seen = {}

    async def fake_run(job_id, dry_run=None, anchor=None, demo=False):
        seen.update(dry_run=dry_run, demo=demo)
        return {"ok": True}
    monkeypatch.setattr(main, "run_for_job", fake_run)
    monkeypatch.setattr(config, "ADMIN_TOKEN", "secret")
    r = TestClient(main.app).post("/jobs/1/rank?demo=true&dry_run=false", headers={"X-Admin-Token": "secret"})
    assert r.status_code == 200 and seen == {"dry_run": True, "demo": True}


def test_non_demo_report_has_no_demo_block(isolated, monkeypatch):
    rep = _run(monkeypatch, [{"candidate_id": 1, "applied_on": "2026-12-15"}], {1: {**STRONG_CAND, "id": 1}})
    assert rep["demo"] is None


def test_overqualified_candidate_is_a_near_miss():
    j = normalize_job({**REAL_JOB, "min_experience_yrs": 1, "max_experience_yrs": 3})
    c = normalize_candidate({**STRONG_CAND, "total_experience_yrs": 8.2})
    failed = filters.apply_filters(j, c)
    assert any(f.startswith("max_experience") for f in failed)


def test_slightly_over_max_within_tolerance_passes():
    j = normalize_job({**REAL_JOB, "min_experience_yrs": 1, "max_experience_yrs": 3})
    c = normalize_candidate({**STRONG_CAND, "total_experience_yrs": 4.5})
    assert filters.apply_filters(j, c) == []


def test_missing_max_experience_does_not_filter():
    j = normalize_job({**REAL_JOB, "max_experience_yrs": None})
    c = normalize_candidate({**STRONG_CAND, "total_experience_yrs": 30})
    assert not any(f.startswith("max_experience") for f in filters.apply_filters(j, c))
