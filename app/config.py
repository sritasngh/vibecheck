import os

MCP_URL = os.getenv("HIRIST_MCP_URL", "https://www.hirist.com/hiristTechground/mcp")
MCP_TOKEN = os.getenv("HIRIST_MCP_TOKEN", "")
# LLM access goes through Divyam (OpenAI-compatible). Only divyam-as/claude-opus-5-5 is exposed on our account.
DIVYAM_API_KEY = os.getenv("DIVYAM_API_KEY", "")
DIVYAM_BASE_URL = os.getenv("DIVYAM_BASE_URL", "https://api.preview.divyam.ai/v1")
MODEL = os.getenv("VIBECHECK_MODEL", "divyam-as/claude-opus-5-5")
DB_PATH = os.getenv("VIBECHECK_DB", "vibecheck.db")
SHORTLIST_N = int(os.getenv("SHORTLIST_N", "40"))
SCORE_CONCURRENCY = int(os.getenv("SCORE_CONCURRENCY", "6"))   # parallel LLM calls
FETCH_CONCURRENCY = int(os.getenv("FETCH_CONCURRENCY", "8"))   # parallel get_candidate calls
TOP_K = 10
# Skills are never a knockout. They feed the rubric, and the top 10 is relative to the pool.
# Window = the WINDOW_HOURS before the run's trigger time (default: now, UTC).
WINDOW_HOURS = 24
# Experience above the job's maximum by more than this many years is a near miss (overqualified).
MAX_EXPERIENCE_TOLERANCE_YRS = float(os.getenv("MAX_EXPERIENCE_TOLERANCE_YRS", "2"))
# Last moment covered by the Hirist snapshot. Demo mode replays the 24h ending here as "the last 24 hours".
DATA_CUTOFF = os.getenv("HIRIST_DATA_CUTOFF", "2026-12-15T23:59:00+00:00")
DRY_RUN = os.getenv("VIBECHECK_DRY_RUN", "1") == "1"  # invites only sent when set to 0
KILL_SWITCH_FILE = os.getenv("VIBECHECK_KILL_FILE", "KILL_SWITCH")
INVITE_WEBHOOK_URL = os.getenv("INVITE_WEBHOOK_URL", "")
SCHEDULED_JOB_IDS = [j for j in os.getenv("SCHEDULED_JOB_IDS", "").split(",") if j]
# Required header X-Admin-Token on /jobs/{id}/rank. Unset = only dry runs allowed.
ADMIN_TOKEN = os.getenv("VIBECHECK_ADMIN_TOKEN", "")

# Rubric: sub-criterion -> weight out of 100 (criteria: skills 50, experience 40, education 10)
RUBRIC = {
    "mandatory_coverage": 30,
    "preferred_skills": 10,
    "skill_depth": 10,
    "title_similarity": 12,
    "skill_recency": 10,
    "domain_fit": 8,
    "career_progression": 10,
    "degree": 5,
    "institute_tier": 5,
}
