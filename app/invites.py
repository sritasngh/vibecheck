"""Invite hook. The MCP is read-only and has no contact info, so delivery goes via our own webhook."""
import os

import httpx

from . import config, db


def killed() -> bool:
    return os.path.exists(config.KILL_SWITCH_FILE)


def send_invites(job_id, top: list[dict], dry_run: bool) -> list[dict]:
    results = []
    for item in top:
        cid = item["candidate_id"]
        if dry_run or killed() or not config.INVITE_WEBHOOK_URL:
            status = "dry_run" if dry_run else ("killed" if killed() else "no_webhook")
        elif db.already_invited(job_id, cid):
            status = "already_sent"
        else:
            try:
                r = httpx.post(config.INVITE_WEBHOOK_URL, json={"job_id": job_id, "candidate_id": cid}, timeout=15)
                r.raise_for_status()
                status = "sent"
            except Exception as e:  # noqa: BLE001
                status = f"failed: {e}"
        db.record_invite(job_id, cid, status)
        results.append({"candidate_id": cid, "status": status})
    return results
