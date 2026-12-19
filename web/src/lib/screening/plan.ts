import "server-only";
import { cacheGet, cacheSet } from "@/lib/cache";
import { runSql } from "@/lib/hirist/api";
import { jsonCompletion } from "@/lib/llm/divyam";
import {
  CRITERIA,
  type CriterionKey,
  type Deliverable,
  MODE_DURATION_MIN,
  MODE_WEIGHTS,
  type RubricItem,
  MODE_FOLLOWUP_TURNS,
  PlanDraftSchema,
  type ScreenMode,
  type ScreeningJob,
  type ScreeningPlan,
} from "./types";

/**
 * Written "approach / trade-offs / AI usage" fields are dropped: the voice
 * follow-up asks about them instead, which is harder to fake. Links stay.
 */
const ESSAY_FIELD = /approach|trade.?off|rationale|notes?\b|_notes|ai.?usage|used ai|ai tools|explanation|reflection/i;
const AI_FIELD = /ai.?usage|used ai|ai tools/i;

export function normalizeDeliverables(list: Deliverable[], mode: ScreenMode): Deliverable[] {
  // In a case study the written answer IS the work, so only the AI-usage essay goes.
  const re = mode === "case" ? AI_FIELD : ESSAY_FIELD;
  const kept = list.filter((d) => d.kind === "url" || !re.test(`${d.key} ${d.label}`));
  return kept.length ? kept : list.slice(0, 1);
}

interface JobRow {
  id: number;
  title: string;
  company: string | null;
  family: string | null;
  category: string | null;
  min_experience_yrs: number | null;
  max_experience_yrs: number | null;
  description: string | null;
  skills: string | null;
}

export async function loadScreeningJob(jobId: number): Promise<ScreeningJob> {
  const id = Math.trunc(jobId);
  const [row] = await runSql<JobRow>(`
    SELECT j.id, j.title, c.name AS company, fa.family, fa.category,
           j.min_experience_yrs, j.max_experience_yrs, LEFT(j.description, 7000) AS description,
           (SELECT GROUP_CONCAT(CONCAT(js.skill, IF(js.is_mandatory = 1, '*', ''))
                   ORDER BY js.is_mandatory DESC SEPARATOR '|')
              FROM job_skills js WHERE js.job_id = j.id) AS skills
      FROM jobs j
      LEFT JOIN companies c ON c.id = j.company_id
      LEFT JOIN functional_areas fa ON fa.id = j.functional_area_id
     WHERE j.id = ${id}`);
  if (!row) throw new Error(`Job ${id} not found on Hirist`);
  const raw = (row.skills ?? "").split("|").filter(Boolean);
  return {
    id: Number(row.id),
    title: row.title,
    company: row.company,
    family: row.family,
    category: row.category,
    minExp: row.min_experience_yrs === null ? null : Number(row.min_experience_yrs),
    maxExp: row.max_experience_yrs === null ? null : Number(row.max_experience_yrs),
    skills: raw.map((s) => s.replace(/\*$/, "")),
    mustHaves: raw.filter((s) => s.endsWith("*")).map((s) => s.slice(0, -1)),
    description: (row.description ?? "").replace(/\s+\n/g, "\n").trim(),
  };
}

const SYSTEM = `You design the screening round for one job at Indian tech companies on hirist.

The round replaces a resume skim. It tests how the candidate actually works, with AI tools allowed and encouraged (Claude Code, Codex, Cursor, ChatGPT, Figma AI, anything). We judge their judgement, not whether they avoided AI.

Pick ONE mode from the role, not from keywords:
- build: the person writes software or works hands-on with data/infra (backend, frontend, full-stack, mobile, QA automation, DevOps/SRE, data science/engineering, ML). Challenge = ship a small working prototype.
- design: UI/UX, product, visual or interaction designer. Challenge = a design problem: flows, wireframes or hi-fi screens plus rationale. No coding required.
- case: product manager, business/data analyst who mainly writes and decides, project/program manager, scrum master. Challenge = a written case: problem framing, prioritisation, metrics, a short spec or plan.
- interview: nothing meaningful to build in a short window: brand/marketing manager, sales, account management, HR/recruiting, IT support leadership, people managers of non-technical teams. challenge = null; the voice interview IS the assessment.
If a role is mixed (e.g. "Engineering Manager"), choose the mode that tests the core of the job (EM -> case or build depending on how hands-on the JD is).

Challenge rules (build/design/case):
- Grounded in THIS company's domain and THIS JD's stack/skills. A realistic slice of the real job, never a generic todo app or LeetCode puzzle.
- Doable by a competent person with AI tools in about 80 minutes. Tight scope beats ambitious scope. Say explicitly what to skip (auth, pixel polish, deployment if hard, etc.).
- Match seniority: juniors get a well-defined slice; seniors get ambiguity, trade-offs and a design decision to defend.
- Deliverables are ONLY links/artifacts we can open, never written essays. build: repo URL (required, key repo_url) + live/demo URL (optional, key demo_url). design: Figma/prototype link (required) + optional second link. case: the written case answer itself as longtext (required) + optional doc link. Do NOT ask for separate "approach / trade-offs", "design rationale", "notes" or "how you used AI" fields: the voice follow-up covers those. Keys are snake_case.
- The candidate does NOT see the rubric.

question_bank:
- interview mode: 8 questions that probe real competence for this role: situational ("tell me about a time"), role scenarios with numbers, how they would approach the first 90 days, a curveball. Ordered from warm-up to hardest.
- other modes: 6 follow-up angles to probe after they submit: (1) their overall approach, (2) a key decision and the alternatives, (3) a counter-question that pushes back on a likely choice, (4) a changed constraint ("now traffic is 100x" / "the client cuts the budget in half"), (5) how they used AI tools and what the AI got wrong, (6) what they'd do differently.

rubric_focus: the rubric criteria and weights are FIXED by us (thinking and decisions matter most; anyone can build a prototype with AI tools, so the build itself weighs little). For each criterion write one concrete line on what a strong candidate shows for THIS job. For "counter", name the decisions you expect them to make that are worth pushing back on. Fill every key (write "n/a" for keys irrelevant to the mode).

intro_script: warm, professional, spoken aloud by a voice agent. Greet, name the role and company, say how the round works in one sentence (for interview mode: it's a short voice conversation), then ask them to introduce themselves in 60-90 seconds. Under 70 words. No markdown, no emojis.

assistant_boundaries: 2-4 sentences for the in-session help assistant: what it may clarify (requirements, scope, environment issues, concepts) and what it must refuse (writing the solution, choosing the architecture/design for them, writing the case answer).`;

function userPrompt(job: ScreeningJob, forcedMode?: ScreenMode) {
  return `JOB
id: ${job.id}
title: ${job.title}
company: ${job.company ?? "unknown"}
hirist functional family / category: ${job.family ?? "?"} / ${job.category ?? "?"}
experience: ${job.minExp ?? "?"}-${job.maxExp ?? "?"} years
must-have skills: ${job.mustHaves.join(", ") || "none marked"}
all skills: ${job.skills.join(", ") || "none listed"}

JOB DESCRIPTION
${job.description || "(empty)"}
${forcedMode ? `\nThe recruiter has chosen mode = ${forcedMode}. Use it.` : ""}`;
}

/**
 * Build (or reuse) the screening plan for a job. Cached per job+mode so every
 * candidate for the same job gets the same challenge, which keeps scores comparable.
 */
export async function getScreeningPlan(
  jobId: number,
  opts: { mode?: ScreenMode; fresh?: boolean } = {},
): Promise<ScreeningPlan> {
  const cacheKey = `v3:${jobId}:${opts.mode ?? "auto"}`;
  if (!opts.fresh) {
    const hit = await cacheGet<ScreeningPlan>("screen-plan", cacheKey);
    if (hit) return hit;
  }
  const job = await loadScreeningJob(jobId);
  const { data } = await jsonCompletion({
    schema: PlanDraftSchema,
    schemaName: "screening_plan",
    system: SYSTEM,
    user: userPrompt(job, opts.mode),
    maxTokens: 4000,
  });
  const mode = opts.mode ?? data.mode;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { description, ...jobMeta } = job;
  if (data.challenge) data.challenge.deliverables = normalizeDeliverables(data.challenge.deliverables, opts.mode ?? data.mode);
  const rubric: RubricItem[] = (Object.entries(MODE_WEIGHTS[mode]) as [CriterionKey, number][]).map(([key, weight]) => ({
    key,
    criterion: CRITERIA[key].label,
    weight,
    look_for: `${CRITERIA[key].desc}. For this job: ${data.rubric_focus[key] ?? ""}`.trim(),
  }));
  const plan: ScreeningPlan = {
    ...data,
    rubric,
    mode,
    challenge: mode === "interview" ? null : data.challenge,
    job: jobMeta,
    durationMin: MODE_DURATION_MIN[mode],
    followupTurns: MODE_FOLLOWUP_TURNS[mode],
    generatedAt: new Date().toISOString(),
  };
  if (mode !== "interview" && !plan.challenge) {
    throw new Error("Plan generator returned no challenge for a non-interview round; try again");
  }
  await cacheSet("screen-plan", cacheKey, plan);
  return plan;
}
