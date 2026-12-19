import "server-only";
import { evaluateSession } from "./evaluate";
import { closingLine, introAck, nextFollowupQuestion } from "./interviewer";
import { checkLiveUrl, validateLiveUrl } from "./live-check";
import { getScreeningPlan } from "./plan";
import { submissionContext } from "./prototype";
import { getSession, newToken, saveSession, updateSession } from "./store";
import type { DemoInfo, ScreenMode, ScreeningPlan, ScreeningSession } from "./types";

/** Stage demo: a short round with the repo already filled in. */
export const DEMO_ROUND = { durationMin: 10, followupTurns: 3 };

/** Pre-fill the first two link fields from DEMO_REPO_URL / DEMO_SITE_URL (web/.env.local). */
function demoPrefill(plan: ScreeningPlan): Record<string, string> | undefined {
  const urls = [process.env.DEMO_REPO_URL, process.env.DEMO_SITE_URL];
  const links = (plan.challenge?.deliverables ?? []).filter((d) => d.kind === "url");
  const prefill: Record<string, string> = {};
  links.slice(0, 2).forEach((d, i) => {
    if (urls[i]) prefill[d.key] = urls[i]!;
  });
  return Object.keys(prefill).length ? prefill : undefined;
}


/** Submissions this long after the deadline are still accepted but flagged late. */
const GRACE_MS = 2 * 60_000;

export class SessionError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export async function createSession(input: {
  jobId: number;
  candidateName: string;
  candidateEmail?: string | null;
  hiristCandidateId?: number | null;
  mode?: ScreenMode;
  /** Short stage-demo round (see DEMO_ROUND). */
  demo?: boolean;
  /** Fixed tokens, for the demo seed script only (never from the API). */
  ids?: { id: string; reviewId: string };
}): Promise<ScreeningSession> {
  const base = await getScreeningPlan(input.jobId, { mode: input.mode });
  const plan: ScreeningPlan = input.demo ? { ...base, ...DEMO_ROUND } : base;
  const demo: DemoInfo | undefined = input.demo ? { kind: "live", prefill: demoPrefill(plan) } : undefined;
  const s: ScreeningSession = {
    id: input.ids?.id ?? newToken(),
    reviewId: input.ids?.reviewId ?? newToken(),
    createdAt: new Date().toISOString(),
    candidate: {
      name: input.candidateName.trim().slice(0, 80),
      hiristId: input.hiristCandidateId ?? null,
      email: input.candidateEmail ? input.candidateEmail.trim().toLowerCase() : null,
    },
    plan,
    status: "invited",
    startedAt: null,
    deadline: null,
    intro: null,
    workStartedAt: null,
    submission: null,
    help: [],
    followup: [],
    completedAt: null,
    evaluation: null,
    ...(demo ? { demo } : {}),
  };
  await saveSession(s);
  return s;
}

async function mustUpdate<T>(id: string, fn: (s: ScreeningSession) => T | Promise<T>) {
  const r = await updateSession(id, fn);
  if (!r) throw new SessionError("Session not found", 404);
  return r;
}

export async function startSession(id: string) {
  return mustUpdate(id, (s) => {
    if (s.status !== "invited") return; // idempotent: refresh after starting is fine
    const now = Date.now();
    s.status = "intro";
    s.startedAt = new Date(now).toISOString();
    s.deadline = new Date(now + s.plan.durationMin * 60_000).toISOString();
  });
}

function askFirstInterviewQuestion(s: ScreeningSession) {
  s.followup.push({
    question: s.plan.question_bank[0] ?? "Tell me about the piece of work you're proudest of, and your part in it.",
    kind: "experience",
    answer: null,
    askedAt: new Date().toISOString(),
    answeredAt: null,
    inputMode: null,
    answerSec: null,
  });
}

export interface Answer {
  text: string;
  inputMode: "voice" | "text" | "none";
  sec: number | null;
  latencySec: number | null;
  noAnswer: boolean;
}

export async function recordIntro(id: string, intro: Answer) {
  return mustUpdate(id, (s) => {
    if (s.status !== "intro") throw new SessionError(`Intro is not open (status: ${s.status})`, 409);
    s.intro = {
      transcript: intro.noAnswer ? "(no intro: candidate stayed silent)" : intro.text.slice(0, 6000),
      inputMode: intro.inputMode,
      sec: intro.sec,
      latencySec: intro.latencySec,
      at: new Date().toISOString(),
    };
    if (s.plan.mode === "interview") {
      s.status = "followup";
      askFirstInterviewQuestion(s);
    } else {
      s.status = "work";
      s.workStartedAt = new Date().toISOString();
    }
  });
}

/** Generate and store the spoken reply to the intro (build/design/case only). */
export async function acknowledgeIntro(id: string) {
  const s = await getSession(id);
  if (!s || !s.intro || s.plan.mode === "interview" || s.intro.ack) return s;
  const ack = await introAck(s);
  const r = await updateSession(id, (cur) => {
    if (cur.intro) cur.intro.ack = ack;
  });
  return r?.session ?? s;
}

/** Save work. `final` locks it and opens the voice follow-up. */
export async function saveWork(id: string, fields: Record<string, string>, opts: { final: boolean; auto?: boolean }) {
  const r = await mustUpdate(id, (s) => {
    if (s.status !== "work") throw new SessionError(`Work is not open (status: ${s.status})`, 409);
    const allowed = new Set((s.plan.challenge?.deliverables ?? []).map((d) => d.key));
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(fields)) if (allowed.has(k)) clean[k] = String(v).slice(0, 20_000);
    const late = s.deadline ? Date.now() > Date.parse(s.deadline) + GRACE_MS : false;
    const archive = s.submission?.archive; // keep an uploaded prototype across draft saves
    s.submission = { fields: clean, at: new Date().toISOString(), late, autoSubmitted: Boolean(opts.auto), archive };
    if (opts.final) s.status = "followup";
    return opts.final;
  });
  if (r.result) {
    void checkSubmittedLinks(id); // best-effort, runs alongside the interview
    await askNextFollowup(id);
  }
  return getSession(id);
}

/** Check that each submitted URL is publicly reachable (SSRF-guarded). Informational only; never throws. */
async function checkSubmittedLinks(id: string) {
  try {
    const s = await getSession(id);
    if (!s?.submission) return;
    const urlKeys = new Set((s.plan.challenge?.deliverables ?? []).filter((d) => d.kind === "url").map((d) => d.key));
    const todo = Object.entries(s.submission.fields).filter(([k, v]) => urlKeys.has(k) && validateLiveUrl(v).url);
    if (!todo.length) return;
    const results = await Promise.all(todo.map(async ([k, v]) => [k, await checkLiveUrl(v.trim())] as const));
    await updateSession(id, (cur) => {
      if (cur.submission) cur.submission.linkChecks = Object.fromEntries(results);
    });
  } catch (err) {
    console.error("link check failed:", err);
  }
}

async function askNextFollowup(id: string) {
  const s = await getSession(id);
  if (!s || s.status !== "followup") return;
  const context = s.plan.mode === "interview" || !s.submission ? "(none)" : await submissionContext(s);
  const next = await nextFollowupQuestion(s, context);
  await mustUpdate(id, (cur) => {
    if (cur.status !== "followup") return;
    if (next.done || !next.question.trim()) {
      cur.status = "completed";
      cur.completedAt = new Date().toISOString();
      return;
    }
    cur.followup.push({
      question: next.question.trim(),
      kind: next.kind,
      answer: null,
      askedAt: new Date().toISOString(),
      answeredAt: null,
      inputMode: null,
      answerSec: null,
    });
  });
}

export async function answerFollowup(id: string, answer: Answer) {
  await mustUpdate(id, (s) => {
    if (s.status !== "followup") throw new SessionError(`Follow-up is not open (status: ${s.status})`, 409);
    const open = s.followup.find((t) => t.answer === null);
    if (!open) throw new SessionError("No open question", 409);
    open.answer = answer.noAnswer ? "(no answer: stayed silent, moved on)" : answer.text.slice(0, 6000) || "(no answer)";
    open.answeredAt = new Date().toISOString();
    open.inputMode = answer.inputMode;
    open.answerSec = answer.sec;
    open.latencySec = answer.latencySec;
    open.noAnswer = answer.noAnswer;
    // Interview mode is also bounded by the clock.
    const timeUp = s.plan.mode === "interview" && s.deadline && Date.now() > Date.parse(s.deadline) + GRACE_MS;
    if (timeUp) {
      s.status = "completed";
      s.completedAt = new Date().toISOString();
    }
  });
  try {
    await askNextFollowup(id);
  } catch (err) {
    // If the LLM fails mid-interview, close gracefully rather than strand the candidate.
    console.error("follow-up question failed:", err);
    await mustUpdate(id, (s) => {
      if (s.status === "followup" && !s.followup.some((t) => t.answer === null)) {
        s.status = "completed";
        s.completedAt = new Date().toISOString();
      }
    });
  }
  const done = await getSession(id);
  if (done?.status === "completed" && !done.evaluation) void autoEvaluate(id);
  return done;
}

/** Score as soon as the round ends so the recruiter's ranked list is ready. Best-effort. */
async function autoEvaluate(id: string) {
  try {
    const s = await getSession(id);
    if (!s || s.evaluation) return;
    const evaluation = await evaluateSession(s);
    await updateSession(id, (cur) => {
      if (!cur.evaluation) cur.evaluation = evaluation;
    });
  } catch (err) {
    console.error("auto-evaluate failed:", err);
  }
}

/** The text the voice should speak for a given cue, resolved server-side (never client-supplied). */
export function spokenText(s: ScreeningSession, cue: string): string | null {
  if (cue === "intro") return s.plan.intro_script;
  if (cue === "closing") return closingLine(s);
  if (cue === "ack") return s.intro?.ack ?? null;
  const m = cue.match(/^q(\d{1,2})$/);
  if (m) return s.followup[Number(m[1])]?.question ?? null;
  return null;
}
