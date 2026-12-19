"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./theme-toggle";

const GROUPS = [
  {
    label: "Candidate",
    links: [
      { href: "/candidate", label: "Find jobs" },
      { href: "/candidate/screening", label: "My screening" },
    ],
  },
  {
    label: "Recruiter",
    links: [
      { href: "/recruiter", label: "Shortlist" },
      { href: "/screening", label: "Screening rounds" },
    ],
  },
];

function isActive(path: string, href: string) {
  // /candidate must not light up on /candidate/screening.
  if (href === "/candidate") return path === "/candidate";
  return path === href || path.startsWith(`${href}/`);
}

/** Reads the URL, so the layout wraps it in <Suspense> (dynamic routes with Cache Components). */
export function Nav() {
  return <NavBar path={usePathname() ?? "/"} />;
}

/** The bar itself. Rendered with path="" as the Suspense fallback: same layout, no active link. */
export function NavBar({ path }: { path: string }) {
  return (
    <header className="sticky top-0 z-20 border-b border-stone-200/70 bg-paper/80 backdrop-blur-md">
      <nav className="mx-auto flex h-14 max-w-6xl items-center gap-8 px-6 text-sm">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="logo-orb" aria-hidden />
          vibecheck
        </Link>
        <div className="ml-auto flex items-center gap-6">
          {GROUPS.map((g, gi) => (
            <div key={g.label} className={`flex items-center gap-1 ${gi > 0 ? "border-l border-stone-200 pl-6" : ""}`}>
              <span className="mr-2 hidden text-[11px] font-medium uppercase tracking-[0.14em] text-stone-400 lg:inline">{g.label}</span>
              {g.links.map((l) => {
                const on = isActive(path, l.href);
                return (
                  <Link
                    key={l.href}
                    href={l.href}
                    aria-current={on ? "page" : undefined}
                    className={`rounded-full px-3 py-1.5 transition-colors ${
                      on ? "bg-ink text-white" : "text-stone-600 hover:bg-stone-100 hover:text-ink"
                    }`}
                  >
                    {l.label}
                  </Link>
                );
              })}
            </div>
          ))}
          <ThemeToggle className="-mr-2" />
        </div>
      </nav>
    </header>
  );
}
