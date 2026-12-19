"use client";

import { useState } from "react";

/** Creates a signed, read-only, anonymised shortlist link for HR (valid 7 days) and copies it. */
export default function ShareButton({ jobId }: { jobId: number }) {
  const [msg, setMsg] = useState<string>();
  return (
    <span className="flex items-center gap-2">
      <button
        className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm text-white"
        onClick={async () => {
          const r = await fetch(`/api/recruiter/jobs/${jobId}/share${location.search}`, { method: "POST" });
          const j = await r.json();
          if (!r.ok) return setMsg(j.error ?? "Failed");
          await navigator.clipboard.writeText(j.url).catch(() => undefined);
          setMsg("Link copied (valid 7 days, names hidden)");
        }}
      >
        Share with HR
      </button>
      {msg && <span className="text-xs text-stone-500">{msg}</span>}
    </span>
  );
}
