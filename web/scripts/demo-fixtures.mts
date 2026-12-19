/**
 * Build the stage-demo sample candidates (strong / borderline / weak) for the React.js job.
 *   npm run demo:fixtures
 *
 * Writes web/demo/fixtures/*.json. Each sample is a fictional, fully completed session
 * (intro, submission, help log, 6 voice follow-ups), scored by the REAL evaluator
 * (Divyam) so the scores on stage are genuine output, not typed-in numbers.
 * Run once before the demo; `npm run demo:seed` then loads them instantly.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { config } from "dotenv";
import type { HelpEntry, QuestionKind, ScreeningSession, VoiceTurn } from "../src/lib/screening/types";
import type { RepoDigest } from "../src/lib/screening/repo";

config({ path: ".env.local" });

const { getScreeningPlan } = await import("../src/lib/screening/plan");
const { evaluateSession } = await import("../src/lib/screening/evaluate");
const { repoDigest } = await import("../src/lib/screening/repo");

export const DEMO_JOB_ID = 6564; // React.js Developer - Javascript (1-2 yrs), Calio
const OUT = path.join(process.cwd(), "demo", "fixtures");

interface Turn {
  kind: QuestionKind;
  q: string;
  a: string | null; // null = stayed silent
  latency: number;
  sec?: number;
}

interface Persona {
  slug: string;
  name: string;
  intro: string;
  introSec: number;
  help: { min: number; q: string; reply: string; category: HelpEntry["category"]; refused: boolean }[];
  submitMin: number;
  fields: Record<string, string>;
  digest: RepoDigest | { live: string };
  turns: Turn[];
}

const PERSONAS: Persona[] = [
  {
    slug: "aarav",
    name: "Aarav Mehta",
    introSec: 74,
    intro:
      "Hi, I'm Aarav. I've been a frontend developer for about a year and a half at a direct-to-consumer fashion startup in Bengaluru. Most of my work is React and TypeScript on the storefront. The thing I'm proudest of is rebuilding our product listing page: it was slow on mid-range Android phones, so I measured it, lazy-loaded the images with fixed aspect ratios to stop layout shift, and moved filtering off the main render path. Largest contentful paint went from about 4.1 seconds to 2.3. I also pair a lot with our designer on turning Figma into responsive components.",
    help: [
      {
        min: 9,
        q: "The spec doesn't say if the price filter should be a slider or two inputs. Is either fine?",
        reply: "Either is fine. Pick what you think works best for mobile shoppers and be ready to explain why.",
        category: "clarification",
        refused: false,
      },
    ],
    submitMin: 81,
    fields: { repo_url: "https://github.com/aarav-m-dev/calio-plp", demo_url: "https://calio-plp-aarav.vercel.app" },
    digest: {
      url: "https://github.com/aarav-m-dev/calio-plp",
      description: "Product listing page for a luxury retail storefront (Calio screening)",
      language: "TypeScript",
      pushedAt: null,
      files: [".gitignore", "README.md", "index.html", "package.json", "src/", "tests/", "tsconfig.json", "vite.config.ts"],
      readme: `# Calio PLP

Vite + React + TypeScript. Product listing page with filters, sorting and a wishlist.

## Run
npm install
npm run dev
npm test

## Structure
- src/data/products.json: 40 mock products
- src/lib/filterAndSort.ts: pure filter + sort (AND across filter groups, OR within brand), unit tested
- src/hooks/useFilters.ts: filters <-> URL query params (history.replaceState), validated
- src/context/WishlistContext.tsx: wishlist in localStorage
- src/components: FilterPanel, PriceRange, SortSelect, ProductGrid, ProductCard, EmptyState

## Tests
tests/filterAndSort.test.ts: 8 cases, including brand + colour combined and the empty state.

## How I used AI
Cursor generated the mock data and a first draft of the grid CSS. I wrote the filter logic and had Claude review it; its draft combined brand and colour with OR, caught by my test.

## Next
Server-side filtering with React Query, a virtualised grid, an accessibility pass on the filter panel.`,
    },
    turns: [
      {
        kind: "approach",
        q: "Walk me through how you structured the app: which components you created, where the filter state lives, and why.",
        a: "Three layers. A data module with the mock JSON and one pure function, filterAndSort, that takes products and filters and returns the list. Then a useFilters hook that reads and writes the filters to the URL query string. And dumb presentational components: FilterPanel, SortSelect, ProductGrid and ProductCard. The filtered list is never stored anywhere. It's derived with useMemo from products plus filters, so there's one source of truth and nothing can go stale. The wishlist is a small context because the card needs it now and the header will need it later.",
        latency: 1.4,
      },
      {
        kind: "decision",
        q: "You put the filters in the URL but the wishlist in localStorage. Why split them like that?",
        a: "They do different jobs. Filters describe a view, so they belong in the URL: you can share it, the back button works, and marketing can link straight to black handbags under fifty thousand. The wishlist is personal, I don't want it inside a link someone forwards. The cost is more parsing code, and I had to validate the params, because someone can type price equals banana and the page shouldn't crash. On a real site the wishlist would sync to the account once they log in.",
        latency: 2.1,
      },
      {
        kind: "counter",
        q: "With ten filters your URL gets unreadable and every checkbox pushes browser history. Isn't localStorage simply the better choice?",
        a: "It's simpler, but you lose sharing and SEO landing pages, and for a storefront those matter. The history problem is real, so I use replaceState for filter changes, not push: back takes you off the page, not through every checkbox. For readability I keep short keys and comma-separated values. If the PM told me sharing doesn't matter, I'd switch to localStorage. It's about an hour of work because the hook hides where the state lives.",
        latency: 2.8,
      },
      {
        kind: "constraint_change",
        q: "Now the catalogue has 5,000 products and filtering happens on the server. What changes, and how do you handle race conditions?",
        a: "The pure function moves to the server and the hook stays the same. Each filter change triggers a fetch, debounced around 300 milliseconds for the price input. For races I'd abort the previous request with an AbortController so a slow old response can't overwrite a newer one, or just use React Query, which handles that plus caching. I'd add pagination or infinite scroll, keep the old results visible with a light loading state instead of flashing skeletons, and the facet counts would come from the API.",
        latency: 1.9,
      },
      {
        kind: "ai_usage",
        q: "Which parts did AI tools write for you, and tell me about something they got wrong that you had to fix.",
        a: "Cursor generated the forty mock products and the first draft of the grid CSS. I wrote the filter logic myself and asked Claude to review it. Its suggested version combined brand and colour with OR, so Gucci plus black showed every Gucci item plus every black item. I caught it because I'd written the test first: Gucci and black should return exactly two products. The AI's breakpoints also used max-width and fought my mobile-first CSS, so I rewrote those.",
        latency: 1.6,
      },
      {
        kind: "counter",
        q: "Your wishlist context means every card re-renders when one heart is toggled. With 5,000 items, isn't that a real problem?",
        a: "Fair point. Right now the context value is the whole set, so every consumer re-renders. With forty items it's about two milliseconds in the profiler, so I left it. At scale I'd memo ProductCard and pass a plain isWishlisted boolean from the grid, or use a small store with selectors so each card only subscribes to its own id. I honestly don't know the exact point where it starts to hurt. I'd measure on a low-end phone before changing it.",
        latency: 3.2,
      },
    ],
  },
  {
    slug: "neha",
    name: "Neha Kapoor",
    introSec: 52,
    intro:
      "Hello, I'm Neha. I have a little over one year of experience as a React developer at a service company. I've mostly built admin dashboards for a logistics client: forms, tables, filters, with Material UI. One thing I'm happy about is a shipment table that used to freeze with large data; I added pagination and memoised the rows and it became smooth. I'm learning Next.js and testing right now.",
    help: [
      {
        min: 18,
        q: "Is it okay to use Material UI for the grid and the filter controls?",
        reply: "Yes, any styling approach or component library is fine. Clean and usable matters more than pixel polish.",
        category: "clarification",
        refused: false,
      },
      {
        min: 52,
        q: "Can you give me the code for combining multiple filters together?",
        reply:
          "I can't write that part for you, it's core to the challenge. A nudge: think about what should happen within one filter group versus across different groups, and test a case like one brand plus one colour.",
        category: "solution_request",
        refused: true,
      },
    ],
    submitMin: 98,
    fields: { repo_url: "https://github.com/neha-k-react/luxury-plp", demo_url: "https://luxury-plp-neha.netlify.app" },
    digest: {
      url: "https://github.com/neha-k-react/luxury-plp",
      description: "PLP screening task",
      language: "JavaScript",
      pushedAt: null,
      files: [".gitignore", "README.md", "index.html", "package.json", "src/", "vite.config.js"],
      readme: `# Luxury PLP

React (Vite) + Material UI.

## Run
npm install
npm run dev

## What's inside
- src/data/products.js: 35 mock products
- src/hooks/useProductFilters.js: filter + sort, derived with useMemo
- src/components: ProductCard, FilterSidebar, SortDropdown, ProductGrid
- filters and wishlist are saved in localStorage

## Next
Add tests, improve accessibility.`,
    },
    turns: [
      {
        kind: "approach",
        q: "Walk me through how you structured the app: which components you created, where the filter state lives, and why.",
        a: "I split it into ProductCard, FilterSidebar, SortDropdown and ProductGrid. The filter state lives in a custom hook, useProductFilters, in the page component, and it passes values down as props. The filtered list isn't stored, I compute it with useMemo from the products and the filters, so it updates automatically. The wishlist is a separate state that I save to localStorage.",
        latency: 2.2,
      },
      {
        kind: "decision",
        q: "You saved both the filters and the wishlist in localStorage. Why localStorage rather than URL params?",
        a: "The brief said they should survive a refresh, and localStorage was the simplest way to do that. I write it in a useEffect whenever the filters change and read it when the hook starts. It took less code than parsing the URL.",
        latency: 2.9,
      },
      {
        kind: "counter",
        q: "On a store, people share filtered links and marketing runs campaigns to them. With localStorage, a shared link loses the filters. Doesn't that make it the wrong choice?",
        a: "Oh, I didn't think about sharing. Yes, then URL params would be better. I can change it to URL params.",
        latency: 5.4,
      },
      {
        kind: "constraint_change",
        q: "Now there are 5,000 products and filtering happens on a server API. What changes in your app, and how do you handle loading?",
        a: "The filtering moves to the API, so the hook would call the API with the filters and a page number instead of using useMemo. I'd debounce the price filter so we don't call the API on every change, show a loading spinner over the grid, and add pagination. In the useEffect I'd use a flag in the cleanup so an old response doesn't overwrite the new one.",
        latency: 3.3,
      },
      {
        kind: "ai_usage",
        q: "Which parts did AI tools write for you, and tell me about something they got wrong that you fixed.",
        a: "Copilot wrote most of the mock data and the Material UI grid layout. ChatGPT gave me a first version of the colour filter that compared strings exactly, so Black and black didn't match. I saw it when testing in the browser and fixed it by lowercasing both sides. The rest I checked by clicking through the filters.",
        latency: 3.6,
      },
      {
        kind: "counter",
        q: "Your useEffect writes localStorage on every filter change, and every card re-renders when one heart is toggled. With 5,000 products, isn't that going to be slow?",
        a: "I think it should be okay, React is quite fast. Maybe I can use useMemo or React.memo somewhere. I'm not fully sure where the problem would be.",
        latency: 7.1,
      },
    ],
  },
  {
    slug: "rohit",
    name: "Rohit Verma",
    introSec: 22,
    intro: "Hi, I am Rohit. I have one year of experience. I know React, Next.js, Node, MongoDB and Tailwind, and I have done many projects.",
    help: [
      {
        min: 6,
        q: "Write the filter function for brand, price and colour.",
        reply: "I can't write the solution for you. Start by deciding how filters in different groups should combine, then write it and test it with a couple of products.",
        category: "solution_request",
        refused: true,
      },
      {
        min: 11,
        q: "Give me the full code of the ProductCard component with the wishlist.",
        reply: "That's part of what's being assessed, so I can't write it. Think about what props the card needs and where the wishlist state should live.",
        category: "solution_request",
        refused: true,
      },
      {
        min: 24,
        q: "How do I deploy a Next.js app on Vercel?",
        reply: "Push the repo to GitHub, import it at vercel.com/new and accept the defaults. Deployment is optional for this challenge.",
        category: "tooling",
        refused: false,
      },
    ],
    submitMin: 29,
    fields: { repo_url: "https://github.com/vercel/commerce", demo_url: "https://demo.vercel.store" },
    digest: { live: "https://github.com/vercel/commerce" },
    turns: [
      {
        kind: "approach",
        q: "Walk me through how you structured the app: which components you created, and where the filter state lives.",
        a: "So I used Next.js. There are the components and the lib folder, and the filters are in the search page. It uses server components for the products.",
        latency: 4.6,
      },
      {
        kind: "decision",
        q: "Your repo has a Shopify integration and a cart, which the brief said to skip, and I don't see a wishlist or mock data. Where is the wishlist?",
        a: "Wishlist is... I was going to add it, there was not much time. The Shopify part was already there, I used a template to start fast.",
        latency: 7.8,
      },
      {
        kind: "counter",
        q: "Which parts of this code did you write yourself, and which came from the template?",
        a: null,
        latency: 15,
      },
      {
        kind: "constraint_change",
        q: "Say the filters must survive a page refresh. How would you do that in your app?",
        a: "We can use localStorage or cookies. Or the database. Next.js also has caching.",
        latency: 6.1,
      },
      {
        kind: "counter",
        q: "Concretely, where in your code would you read localStorage, and how do you avoid a hydration mismatch in Next.js?",
        a: null,
        latency: 15,
      },
      {
        kind: "ai_usage",
        q: "How did you use AI tools in this challenge?",
        a: "I used ChatGPT and Copilot for the code. It is very helpful.",
        latency: 11.2,
      },
    ],
  },
];

const iso = (t: number) => new Date(t).toISOString();

async function build(p: Persona, plan: Awaited<ReturnType<typeof getScreeningPlan>>): Promise<ScreeningSession> {
  const start = Date.now() - 26 * 3600_000; // yesterday; demo:seed moves it to today
  const min = (m: number) => start + m * 60_000;
  const digest = "live" in p.digest ? await repoDigest(p.digest.live) : { ...p.digest, pushedAt: iso(min(p.submitMin - 1)) };
  if (!digest) throw new Error(`Could not read ${JSON.stringify(p.digest)} from GitHub`);

  let t = min(p.submitMin + 0.5);
  const followup: VoiceTurn[] = p.turns.map((turn) => {
    const askedAt = t;
    const words = turn.a ? turn.a.split(/\s+/).length : 0;
    const sec = turn.sec ?? Math.round(words / 2.4);
    const answeredAt = askedAt + (turn.latency + sec + 4) * 1000;
    t = answeredAt + 6000;
    return {
      question: turn.q,
      kind: turn.kind,
      answer: turn.a ?? "(no answer: stayed silent, moved on)",
      askedAt: iso(askedAt),
      answeredAt: iso(answeredAt),
      inputMode: turn.a ? "voice" : "none",
      answerSec: turn.a ? sec : null,
      latencySec: turn.latency,
      noAnswer: turn.a === null,
    };
  });

  return {
    id: `sample-${p.slug}-${DEMO_JOB_ID}-round`,
    reviewId: `sample-${p.slug}-${DEMO_JOB_ID}-review`,
    createdAt: iso(start - 3600_000),
    candidate: { name: p.name, hiristId: null },
    plan,
    status: "completed",
    startedAt: iso(start),
    deadline: iso(start + plan.durationMin * 60_000),
    intro: { transcript: p.intro, inputMode: "voice", sec: p.introSec, at: iso(min(2)), latencySec: 1.8 },
    workStartedAt: iso(min(3)),
    submission: { fields: p.fields, at: iso(min(p.submitMin)), late: false, autoSubmitted: false },
    help: p.help.map((h) => ({ at: iso(min(h.min)), question: h.q, reply: h.reply, category: h.category, refused: h.refused })),
    followup,
    completedAt: iso(t),
    evaluation: null,
    demo: { kind: "sample", repoDigest: digest },
  };
}

const plan = await getScreeningPlan(DEMO_JOB_ID);
await mkdir(OUT, { recursive: true });
for (const p of PERSONAS) {
  const s = await build(p, plan);
  s.evaluation = await evaluateSession(s);
  await writeFile(path.join(OUT, `${p.slug}.json`), JSON.stringify(s, null, 2));
  const e = s.evaluation;
  console.log(`${p.name.padEnd(12)} ${String(e.overall).padStart(3)} ${e.recommendation.padEnd(9)} ${e.confidence.padEnd(6)} ${e.recommendationReason}`);
}
console.log(`\nWrote ${PERSONAS.length} fixtures to ${path.relative(process.cwd(), OUT)}/`);
