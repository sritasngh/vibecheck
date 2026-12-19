import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

/** GET /api/recruiter/login?token=… sets the recruiter cookie and redirects to /screening. */
export async function GET(request: Request) {
  const expected = process.env.RECRUITER_TOKEN;
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const a = Buffer.from(token);
  const b = Buffer.from(expected ?? "");
  if (!expected || a.length !== b.length || !timingSafeEqual(a, b)) {
    return Response.json({ error: "Invalid token" }, { status: 401 });
  }
  (await cookies()).set("recruiter_token", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return new Response(null, { status: 303, headers: { location: new URL("/screening", request.url).toString() } });
}
