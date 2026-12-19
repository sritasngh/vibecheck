import hmac
import logging
from contextlib import asynccontextmanager

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import FastAPI, Header, HTTPException

from . import config
from .pipeline import run_for_job

log = logging.getLogger("vibecheck")


async def daily():
    for job_id in config.SCHEDULED_JOB_IDS:
        try:
            await run_for_job(int(job_id))
        except Exception:  # noqa: BLE001 - one job must not stop the others
            log.exception("daily run failed for job %s", job_id)


@asynccontextmanager
async def lifespan(app: FastAPI):
    sched = AsyncIOScheduler()
    sched.add_job(daily, "cron", hour=6)
    sched.start()
    yield
    sched.shutdown()


app = FastAPI(title="Vibecheck", lifespan=lifespan)


@app.post("/jobs/{job_id}/rank")
async def rank(job_id: int, dry_run: bool = True, anchor: str | None = None, demo: bool = False,
               x_admin_token: str | None = Header(default=None)):
    """Run the ranking for one job. Defaults to dry-run; live runs (dry_run=false) send invites.
    anchor: optional ISO datetime for the trigger time (default: now, UTC). Used for replays.
    demo: replay the last 24h of Hirist data as the 24h before now. Demo runs are always dry runs.

    If VIBECHECK_ADMIN_TOKEN is set, every call must send it as X-Admin-Token.
    If it is unset, only dry runs are allowed.
    """
    if config.ADMIN_TOKEN:
        if not hmac.compare_digest(x_admin_token or "", config.ADMIN_TOKEN):
            raise HTTPException(status_code=403, detail="invalid or missing X-Admin-Token")
    elif not dry_run:
        raise HTTPException(status_code=403, detail="live runs need VIBECHECK_ADMIN_TOKEN to be set")
    return await run_for_job(job_id, dry_run=dry_run or demo, anchor=anchor, demo=demo)
