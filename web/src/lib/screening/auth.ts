import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

/**
 * Demo-grade recruiter auth: a shared RECRUITER_TOKEN (header `x-recruiter-token`,
 * cookie `recruiter_token`, or `?token=`), plus HMAC-signed share links for HR.
 */
function secret(): string {
  const t = process.env.RECRUITER_TOKEN;
  if (!t) throw new Error("RECRUITER_TOKEN is not set");
  return t;
}

function eq(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function signShare(jobId: number, expiresAt: number): string {
  return createHmac("sha256", secret()).update(`share:${jobId}:${expiresAt}`).digest("base64url");
}

/** True if request carries the recruiter token or a valid share signature for this job. */
export async function isRecruiter(req: Request | null, jobId?: number, sp?: URLSearchParams): Promise<boolean> {
  if (!process.env.RECRUITER_TOKEN) return process.env.NODE_ENV !== "production"; // open in local dev
  const params = sp ?? (req ? new URL(req.url).searchParams : new URLSearchParams());
  const token = req?.headers.get("x-recruiter-token") ?? params.get("token") ?? (await cookies()).get("recruiter_token")?.value;
  if (token && eq(token, secret())) return true;
  const exp = Number(params.get("exp"));
  const sig = params.get("sig");
  if (jobId != null && sig && exp > Date.now()) return eq(sig, signShare(jobId, exp));
  return false;
}
