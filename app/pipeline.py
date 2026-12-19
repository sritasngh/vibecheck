import asyncio
import logging
from datetime import date, datetime, timedelta, timezone

from . import config, db, embeddings, filters, invites, scorer
from .mcp_client import hirist_session
from .normalize import normalize_candidate, normalize_job

log = logging.getLogger("vibecheck")


def _as_date(x) -> date:
    return date.fromisoformat(str(x)[:10])


def _trigger(anchor: str | None) -> datetime:
    """The run's trigger time: now (UTC), or an explicit ISO datetime for replays/backfills."""
    if not anchor:
        return datetime.now(timezone.utc)
    t = datetime.fromisoformat(anchor)
    return t.replace(tzinfo=timezone.utc) if t.tzinfo is None else t.astimezone(timezone.utc)


def window_for(trigger: datetime) -> tuple[datetime, datetime]:
    end = trigger.astimezone(timezone.utc)
    return end - timedelta(hours=config.WINDOW_HOURS), end


def day_overlaps(d: date, start: datetime, end: datetime) -> bool:
    """applied_on has no time of day, so a day counts if any part of it falls inside the window."""
    day_start = datetime(d.year, d.month, d.day, tzinfo=timezone.utc)
    return day_start < end and day_start + timedelta(days=1) > start


def _display(c: dict) -> dict:
    """What the recruiter sees. Name is shown here but never sent to the scorer (see scorer.BLIND_FIELDS)."""
    return {
        "name": c.get("name"), "headline": c.get("headline"),
        "total_experience_yrs": c.get("total_experience_yrs"), "current_city": c.get("current_city"),
        "open_to_relocate": bool(c.get("open_to_relocate")), "notice_period": c.get("notice_period"),
        "current_company": c.get("current_company"), "skill_report": c.get("skill_report"),
    }


async def run_for_job(job_id, dry_run: bool | None = None, anchor: str | None = None, demo: bool = False) -> dict:
    """demo=True: real Hirist applications from the 24h ending at DATA_CUTOFF, presented as the 24h before now.
    Candidates, skills and scores are real; only the dates are shifted. The report says so in `demo`."""
    dry_run = config.DRY_RUN if dry_run is None else dry_run
    async with hirist_session() as h:
        job = normalize_job(await h.get_job(job_id))
        shown_trigger = _trigger(None if demo else anchor)
        source_trigger = _trigger(config.DATA_CUTOFF) if demo else shown_trigger
        start, end = window_for(source_trigger)

        # Step 0: applicants whose applied_on day overlaps the window, deduped by candidate
        apps = await h.list_all_applications(job_id)
        seen, in_window = set(), []
        for a in apps:
            if day_overlaps(_as_date(a["applied_on"]), start, end) and a["candidate_id"] not in seen:
                seen.add(a["candidate_id"])
                in_window.append(a)
        sem = asyncio.Semaphore(config.FETCH_CONCURRENCY)

        async def fetch(cid):
            async with sem:
                return normalize_candidate(await h.get_candidate(cid))

        cands = await asyncio.gather(*(fetch(a["candidate_id"]) for a in in_window))

    # Step 1: hard filters
    passed, near_misses = [], []
    for c in cands:
        failed = filters.apply_filters(job, c)
        if failed:
            near_misses.append({"candidate_id": c["candidate_id"], "name": c.get("name"),
                                "headline": c.get("headline"), "failed_filters": failed})
        else:
            passed.append(c)

    # Step 2 + 3: shortlist, then rubric. One candidate failing must not stop the run.
    short = embeddings.shortlist(job, passed, config.SHORTLIST_N)
    for c in short:
        c["skill_report"] = filters.skill_report(job["job_skills"], c.get("candidate_skills", []))
    score_sem = asyncio.Semaphore(config.SCORE_CONCURRENCY)

    async def score(c):
        async with score_sem:
            try:
                return c, await asyncio.to_thread(scorer.score_candidate, job, c), None
            except Exception as e:  # noqa: BLE001
                log.warning("scoring failed for candidate %s: %s", c["candidate_id"], e)
                return c, None, f"{type(e).__name__}: {e}"

    scored, scoring_errors = [], []
    for c, s, err in await asyncio.gather(*(score(c) for c in short)):
        if err:
            scoring_errors.append({"candidate_id": c["candidate_id"], "error": err})
        else:
            scored.append({"candidate_id": c["candidate_id"], "profile": _display(c), **s})
    # Relative ranking: order the pool by score; no absolute cutoff.
    scored.sort(key=lambda r: -r["total"])
    for i, r in enumerate(scored, 1):
        r["rank"] = i
    pool_size = len(scored)

    # Step 4: never pad with filter failures
    top = scored[: config.TOP_K]
    report = {
        "job_id": job_id,
        "job": {"title": job.get("title"), "company": job.get("company"), "cities": job.get("job_locations"),
                "min_experience_yrs": job.get("min_experience_yrs"), "max_experience_yrs": job.get("max_experience_yrs"),
                "work_mode": job.get("work_mode"),
                "mandatory_skills": [k["skill"] for k in job["job_skills"] if k["is_mandatory"]]},
        "model": config.MODEL,
        "note": None if cands else "no applications in the window",
        "demo": ({"source_window": {"start": start.isoformat(), "end": end.isoformat()},
                  "shift_hours": round((shown_trigger - end).total_seconds() / 3600, 1),
                  "note": "Demo data: real Hirist applications from the source window, shown as the last 24 hours"}
                 if demo else None),
        "window": {"start": (shown_trigger - (end - start)).isoformat() if demo else start.isoformat(),
                   "trigger": shown_trigger.isoformat() if demo else end.isoformat(),
                   "note": "applied_on is date-only: applications dated any day that overlaps the 24h window are included, "
                           "so up to 24h of extra applications can be counted"},
        "applicants": len(cands), "passed_filters": len(passed), "ranked_pool": pool_size,
        "top": top, "near_misses": near_misses, "scoring_errors": scoring_errors,
        "dry_run": dry_run,
    }
    report["invites"] = invites.send_invites(job_id, top, dry_run)
    report["run_id"] = db.log_run(job_id, dry_run, report)
    return report
