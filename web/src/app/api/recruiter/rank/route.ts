/**
 * POST /api/recruiter/rank  { jobId: number, trigger?: string (ISO datetime) }
 * Proxies to the Python ranking service (app/main.py: POST /jobs/{id}/rank). Always a dry run from the UI:
 * invites are recorded, never sent.
 */
export const maxDuration = 300;

const API = process.env.VIBECHECK_API_URL ?? "http://127.0.0.1:8000";

export async function POST(request: Request) {
  let body: { jobId?: unknown; trigger?: unknown; demo?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const jobId = Number(body.jobId);
  if (!Number.isInteger(jobId) || jobId <= 0) {
    return Response.json({ error: "jobId must be a positive integer" }, { status: 400 });
  }
  const params = new URLSearchParams({ dry_run: "true" });
  if (body.demo === true) params.set("demo", "true");
  if (typeof body.trigger === "string" && body.trigger && body.demo !== true) {
    const t = new Date(body.trigger);
    if (Number.isNaN(t.getTime())) return Response.json({ error: "trigger must be an ISO datetime" }, { status: 400 });
    params.set("anchor", t.toISOString());
  }
  try {
    const res = await fetch(`${API}/jobs/${jobId}/rank?${params}`, { method: "POST", signal: AbortSignal.timeout(290_000) });
    const data = await res.json().catch(() => ({ error: `ranking service returned HTTP ${res.status}` }));
    if (!res.ok) {
      return Response.json({ error: data.detail ?? data.error ?? `HTTP ${res.status}` }, { status: res.status });
    }
    return Response.json(data);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: `Ranking service unreachable at ${API}: ${msg}` }, { status: 502 });
  }
}
