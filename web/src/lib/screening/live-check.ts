import "server-only";
import { lookup } from "node:dns/promises";
import net from "node:net";
import type { LiveCheck } from "./types";

/** Validate a candidate-supplied live URL. Returns a normalised URL or an error message. */
export function validateLiveUrl(raw: string): { url?: string; error?: string } {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return { error: "Live URL is not a valid URL" };
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return { error: "Live URL must start with http:// or https://" };
  if (u.username || u.password) return { error: "Live URL must not contain credentials" };
  const host = u.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") || isPrivateIp(host)) {
    return { error: "Live URL must be publicly reachable (not localhost or a private address)" };
  }
  return { url: u.toString() };
}

export function isPrivateIp(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "");
  if (net.isIPv4(h)) {
    const [a, b] = h.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
    );
  }
  if (net.isIPv6(h)) {
    const x = h.toLowerCase();
    return x === "::1" || x === "::" || x.startsWith("fc") || x.startsWith("fd") || x.startsWith("fe80") ||
      (x.startsWith("::ffff:") && isPrivateIp(x.slice(7)));
  }
  return false;
}

/** Informational reachability check; never throws. Re-validates every redirect hop (SSRF guard). */
export async function checkLiveUrl(url: string): Promise<LiveCheck> {
  const checkedAt = new Date().toISOString();
  let current = url;
  try {
    for (let hop = 0; hop <= 3; hop++) {
      const v = validateLiveUrl(current);
      if (!v.url) return { reachable: false, checkedAt };
      const { address } = await lookup(new URL(v.url).hostname);
      if (isPrivateIp(address)) return { reachable: false, checkedAt };
      const res = await fetch(v.url, {
        redirect: "manual",
        signal: AbortSignal.timeout(8000),
        headers: { "user-agent": "VibecheckLiveCheck/1.0" },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        current = new URL(res.headers.get("location")!, v.url).toString();
        continue;
      }
      let title: string | undefined;
      if ((res.headers.get("content-type") ?? "").includes("text/html")) {
        const body = (await res.text()).slice(0, 64 * 1024);
        title = /<title[^>]*>([^<]{0,200})<\/title>/i.exec(body)?.[1]?.trim();
      }
      return { reachable: res.status < 400, httpStatus: res.status, title, checkedAt };
    }
    return { reachable: false, checkedAt };
  } catch {
    return { reachable: false, checkedAt };
  }
}
