import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone

from . import config


@contextmanager
def _conn():
    c = sqlite3.connect(config.DB_PATH)
    try:
        c.execute("CREATE TABLE IF NOT EXISTS score_cache (key TEXT PRIMARY KEY, result TEXT)")
        c.execute("CREATE TABLE IF NOT EXISTS runs (id INTEGER PRIMARY KEY, job_id TEXT, ts TEXT, dry_run INTEGER, report TEXT)")
        c.execute("CREATE TABLE IF NOT EXISTS invites (job_id TEXT, candidate_id TEXT, ts TEXT, status TEXT)")
        yield c
        c.commit()
    finally:
        c.close()


def get_cached_score(key):
    with _conn() as c:
        r = c.execute("SELECT result FROM score_cache WHERE key=?", (key,)).fetchone()
    return json.loads(r[0]) if r else None


def put_cached_score(key, result):
    with _conn() as c:
        c.execute("INSERT OR REPLACE INTO score_cache VALUES (?,?)", (key, json.dumps(result)))


def log_run(job_id, dry_run, report):
    with _conn() as c:
        cur = c.execute("INSERT INTO runs (job_id, ts, dry_run, report) VALUES (?,?,?,?)",
                        (str(job_id), datetime.now(timezone.utc).isoformat(), int(dry_run), json.dumps(report, default=str)))
        return cur.lastrowid


def already_invited(job_id, candidate_id) -> bool:
    with _conn() as c:
        return c.execute("SELECT 1 FROM invites WHERE job_id=? AND candidate_id=? AND status='sent'",
                         (str(job_id), str(candidate_id))).fetchone() is not None


def record_invite(job_id, candidate_id, status):
    with _conn() as c:
        c.execute("INSERT INTO invites VALUES (?,?,?,?)",
                  (str(job_id), str(candidate_id), datetime.now(timezone.utc).isoformat(), status))
