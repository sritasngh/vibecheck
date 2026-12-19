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


async def run_for_job(job_id, dry_run: bool | None = None, anchor: str | None = None) -> dict:
    dry_run = config.DRY_RUN if dry_run is None else dry_run
    async with hirist_session() as h:
        job = normalize_job(await h.get_job(job_id))
        start, end = window_for(_trigger(anchor))

        # Step 0: applicants whose applied_on day overlaps the window, deduped by candidate
        apps = await h.list_all_applications(job_id)
        seen, in_window = set(), []
        for a in apps:
            if day_overlaps(_as_date(a["applied_on"]), start, end) and a["candidate_id"] not in seen:
                seen.add(a["candidate_id"])
                in_window.append(a)
        cands = [normalize_candidate(await h.get_candidate(a["candidate_id"])) for a in in_window]

    # Step 1: hard filters
    passed, near_misses = [], []
    for c in cands:
        failed = filters.apply_filters(job, c)
        if failed:
            near_misses.append({"candidate_id": c["candidate_id"], "failed_filters": failed})
        else:
            passed.append(c)

    # Step 2 + 3: shortlist, then rubric. One candidate failing must not stop the run.
    short = embeddings.shortlist(job, passed, config.SHORTLIST_N)
    scored, scoring_errors = [], []
    for c in short:
        c["skill_report"] = filters.skill_report(job["job_skills"], c.get("candidate_skills", []))
        try:
            s = scorer.score_candidate(job, c)
        except Exception as e:  # noqa: BLE001
            log.warning("scoring failed for candidate %s: %s", c["candidate_id"], e)
            scoring_errors.append({"candidate_id": c["candidate_id"], "error": f"{type(e).__name__}: {e}"})
            continue
        scored.append({"candidate_id": c["candidate_id"], **s})
    # Relative ranking: order the pool by score; no absolute cutoff.
    scored.sort(key=lambda r: -r["total"])
    for i, r in enumerate(scored, 1):
        r["rank"] = i
    pool_size = len(scored)

    # Step 4: never pad with filter failures
    top = scored[: config.TOP_K]
    report = {
        "job_id": job_id,
        "note": None if cands else "no applications in the window",
        "window": {"start": start.isoformat(), "trigger": end.isoformat(),
                   "note": "applied_on is date-only: applications dated any day that overlaps the 24h window are included, "
                           "so up to 24h of extra applications can be counted"},
        "applicants": len(cands), "passed_filters": len(passed), "ranked_pool": pool_size,
        "top": top, "near_misses": near_misses, "scoring_errors": scoring_errors,
        "dry_run": dry_run,
    }
    report["invites"] = invites.send_invites(job_id, top, dry_run)
    report["run_id"] = db.log_run(job_id, dry_run, report)
    return report
