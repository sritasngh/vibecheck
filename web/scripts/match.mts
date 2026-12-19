/**
 * CLI: top jobs for a resume or a Hirist sample candidate.
 *   npm run match -- --resume path/to/cv.pdf [--roles "AI Engineer,Backend Engineer"] [--interests "fintech,LLMs"] [--city Bengaluru]
 *   npm run match -- 46292
 * Common flags: [--no-llm] [--top 15] [--k 18] [--json]
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { config } from "dotenv";
config({ path: ".env.local" });

const { matchJobs, matchJobsForHiristCandidate } = await import("../src/lib/matching/pipeline");
const { resumeToText } = await import("../src/lib/profile/extract-text");
const { parseResume } = await import("../src/lib/profile/parse-resume");

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const list = (name: string) =>
  opt(name)
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean);

const options = {
  useLLM: !flag("--no-llm"),
  topN: opt("--top") ? Number(opt("--top")) : undefined,
  evaluateK: opt("--k") ? Number(opt("--k")) : undefined,
  onProgress: (stage: string, detail?: string) => process.stderr.write(`· ${stage}${detail ? ` ${detail}` : ""}\n`),
};

const resumePath = opt("--resume");
const candidateId = Number(args.find((a) => /^\d+$/.test(a)));
let run;
if (resumePath) {
  const bytes = await readFile(resumePath);
  const ext = path.extname(resumePath).toLowerCase();
  const type = ext === ".pdf" ? "application/pdf" : ext === ".txt" || ext === ".md" ? "text/plain" : "application/octet-stream";
  const text = await resumeToText(new File([bytes], path.basename(resumePath), { type }));
  process.stderr.write("· parsing resume\n");
  const { profile } = await parseResume(text);
  if (list("--roles")) profile.target_roles = list("--roles")!;
  if (list("--interests")) profile.interests = list("--interests")!;
  if (opt("--city")) profile.current_city = opt("--city")!;
  if (opt("--expected")) profile.expected_ctc_lpa = Number(opt("--expected"));
  run = await matchJobs(profile, options);
} else if (candidateId) {
  run = await matchJobsForHiristCandidate(candidateId, options);
} else {
  console.error('usage: npm run match -- --resume cv.pdf [--roles "A,B"] [--interests "x,y"]   |   npm run match -- <hiristCandidateId>');
  process.exit(1);
}

if (flag("--json")) {
  console.log(JSON.stringify(run, null, 2));
  process.exit(0);
}

const c = run.candidate;
console.log(
  `\n${c.name || "(no name)"} — ${c.headline} · ${c.total_experience_yrs ?? "?"} yrs · ${c.current_city ?? "city ?"} · expects ${c.expected_ctc_lpa ?? "?"} LPA`,
);
console.log(`wants: ${c.target_roles.join(" / ") || "—"} · interests: ${c.interests.join(", ") || "—"}`);
console.log(`skills: ${c.skills.join(", ")}\n`);

for (const r of run.results) {
  const e = r.evaluation;
  const hirist = r.hirist ? ` · hirist #${r.hirist.rank}` : "";
  console.log(
    `${String(r.rank).padStart(2)}. [${e ? `${e.global_score.toFixed(1)} ${e.verdict}` : "no eval"}] fit ${r.pre.score}${hirist} · via ${r.sources.join("+")}`,
  );
  console.log(`    #${r.job.id} ${r.job.title} @ ${r.job.company} · ${r.job.cities.slice(0, 3).join(", ")}`);
  console.log(
    `    ${r.job.min_salary_lpa ?? "?"}–${r.job.max_salary_lpa ?? "?"} LPA · posted ${r.pre.daysSincePosted}d ago · ${r.job.funnel.total} applicants, ${r.job.funnel.reviewed} reviewed`,
  );
  if (e) console.log(`    → ${e.headline}  [goal ${e.dimensions.goal_alignment.score}/5]`);
  for (const f of r.pre.flags) console.log(`      ${f.kind === "good" ? "+" : f.kind === "warn" ? "~" : "!"} ${f.label}`);
}

const s = run.stats;
console.log(
  `\nrecalled ${s.recalled} (skills ${s.fromSkills}, search ${s.fromSearch}, hirist ${s.fromHiristMatch}) · evaluated ${s.evaluated} (cache ${s.evalCacheHits}, failed ${s.evalFailures}) · tokens ${s.promptTokens}+${s.completionTokens} · ${(s.ms / 1000).toFixed(1)}s`,
);
