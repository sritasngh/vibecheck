import { searchCandidates } from "@/lib/hirist/api";

/** GET /api/candidates?q=frontend&minExp=2&maxExp=5 — candidate picker for the demo. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const q = (params.get("q") ?? "").slice(0, 100).trim();
  const minExp = params.get("minExp");
  const maxExp = params.get("maxExp");
  try {
    const res = await searchCandidates({
      query: q || undefined,
      min_experience_yrs: minExp ? Number(minExp) : undefined,
      max_experience_yrs: maxExp ? Number(maxExp) : undefined,
      limit: 12,
    });
    return Response.json({ results: res.results });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}
