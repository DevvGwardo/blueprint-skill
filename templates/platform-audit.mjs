// Blueprint platform audit: repository provenance, branch/worktree/PR hygiene, three-state checks,
// a findings ledger, and a baseline-vs-dirty comparison hook. No browser required.
// Copy to tools/blueprint/platform-audit.mjs and fill in the TODOs. Run from the repo root:
//   node tools/blueprint/platform-audit.mjs
//   node tools/blueprint/platform-audit.mjs --baseline blueprint-out/data/report-audit-<run>.json
// Env overrides: BP_REPO, BP_OUT, BP_LABEL, BP_BASELINE.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const argv = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const repoArg = process.env.BP_REPO ?? argv("repo", "");
const ROOT = resolve(repoArg || process.cwd());
const BP = resolve(process.env.BP_OUT ?? (repoArg ? `${ROOT}/blueprint-out` : fileURLToPath(new URL("../../blueprint-out", import.meta.url))));
const STALE_DAYS = 90;
const slug = (value) => value.toLowerCase().replace(/[^a-z0-9_.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
const startedAt = Date.now();
const run = ["audit", slug(process.env.BP_LABEL ?? argv("label", "")), randomUUID()].filter(Boolean).join("-");
fs.mkdirSync(`${BP}/data`, { recursive: true });

// Empty output is often a valid answer, so callers that expect emptiness use `""` as fallback.
const git = (args, fallback = "unknown") => {
  try {
    return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || fallback;
  } catch {
    return fallback;
  }
};
const gitOk = (() => {
  try {
    return execFileSync("git", ["rev-parse", "--is-inside-work-tree"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() === "true";
  } catch {
    return false;
  }
})();

const upstream = git(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"], "");
const [ahead, behind] = upstream
  ? git(["rev-list", "--left-right", "--count", `HEAD...${upstream}`], "0 0").split(/\s+/).map(Number)
  : [null, null];
const dirtyFiles = git(["status", "--porcelain"], "").split("\n").filter(Boolean).map((line) => line.slice(3));
const provenance = {
  commit: git(["rev-parse", "HEAD"]),
  shortCommit: git(["rev-parse", "--short", "HEAD"]),
  branch: git(["rev-parse", "--abbrev-ref", "HEAD"]),
  upstream: upstream || null,
  ahead, behind,
  dirty: dirtyFiles.length,
  dirtyFiles,
  os: `${process.platform} ${process.arch}`,
  node: process.version,
};

const report = {
  version: 2, flavour: "platform-audit", run, status: "collected",
  startedAt: new Date(startedAt).toISOString(),
  provenance,
  checks: [], findings: [], limits: [], errors: [], // TODO: record honest audit limits, e.g. "No runtime traffic; history read from local clone only"
  comparison: { baseline: null, regressions: [], fixed: [], unchanged: 0 },
};
const record = (status, name, detail = "") => {
  const entry = { name, status, detail: String(detail) };
  if (status !== "blocked") entry.ok = status === "pass";
  report.checks.push(entry);
  console.log(status.toUpperCase(), name, detail);
};
const check = (name, ok, detail = "") => record(ok ? "pass" : "fail", name, detail);
const blocked = (name, reason = "") => record("blocked", name, reason);

// Findings ledger: { id, severity: high|medium|low, evidenceCommand, file, fix }. Every row should
// be reproducible from the repo root; verify the high-severity rows by hand before publishing.
const finding = (severity, evidenceCommand, file, fix) => {
  const id = `AUD-${String(report.findings.length + 1).padStart(2, "0")}`;
  report.findings.push({ id, severity, evidenceCommand, file, fix });
  return id;
};

// ---------------------------------------------------------------- provenance checks
check("Git repository detected", gitOk, ROOT);
check("Working tree clean at capture time", gitOk && dirtyFiles.length === 0,
  dirtyFiles.length ? `${dirtyFiles.length} dirty: ${dirtyFiles.slice(0, 5).join(", ")}` : "clean");
if (!upstream) {
  blocked("Branch tracks an upstream", "no upstream configured");
} else {
  check("Branch is not behind upstream", behind === 0, `${ahead} ahead, ${behind} behind ${upstream}`);
}

// ---------------------------------------------------------------- hygiene ledger
// Classify every branch/worktree/PR as real | merged | stale | superseded. `merged` and `stale`
// are derived below; confirm with `gh pr list --state all` before calling anything superseded.
const HYGIENE_STATES = ["real", "merged", "stale", "superseded"];
const merged = new Set(git(["branch", "--merged", "HEAD", "--format=%(refname:short)"], "").split("\n").filter(Boolean));
const ageDays = (branch) => {
  const seconds = Number(git(["log", "-1", "--format=%ct", branch], "0"));
  return seconds ? Math.round((Date.now() - seconds * 1000) / 86400000) : null;
};
const branches = git(["for-each-ref", "--format=%(refname:short)", "refs/heads"], "")
  .split("\n").filter(Boolean).map((branch) => {
    const age = ageDays(branch);
    const state = branch === provenance.branch ? "real" : merged.has(branch) ? "merged" : age !== null && age > STALE_DAYS ? "stale" : "real";
    // TODO: mark superseded when an open/closed PR was replaced; inspect `gh pr list --state all`.
    return { branch, state, ageDays: age, evidenceCommand: branch === provenance.branch ? "git log -5 --oneline" : `git log --oneline ${provenance.branch}..${branch} | head`, note: branch === provenance.branch ? "current branch" : "confirm before deleting" };
  });

const worktrees = [];
let current = null;
for (const line of git(["worktree", "list", "--porcelain"], "").split("\n")) {
  if (line.startsWith("worktree ")) { if (current) worktrees.push(current); current = { path: line.slice(9), branch: null, state: "real" }; }
  else if (current && line.startsWith("branch ")) current.branch = line.slice(7).replace("refs/heads/", "");
}
if (current) worktrees.push(current); // TODO: prune stale worktrees; `git worktree remove <path>` when the work is merged

const pullRequests = [
  // TODO: fill from `gh pr list --state all --json number,title,state,headRefName,mergedAt` and map
  // each row to { number, title, headRefName, state: real | merged | stale | superseded }.
];

report.hygiene = { states: HYGIENE_STATES, branches, worktrees, pullRequests };
check("No merged local branches left behind",
  branches.every((b) => b.branch === provenance.branch || b.state !== "merged"),
  `${branches.filter((b) => b.state === "merged").length} merged`);
for (const branch of branches.filter((b) => b.state === "merged" && b.branch !== provenance.branch)) {
  finding("low", branch.evidenceCommand, `refs/heads/${branch.branch}`, "Delete the merged branch, or archive it when the history matters.");
}

// ---------------------------------------------------------------- domain checks
// TODO: add one check per audited promise (routes, tests, hot paths, security sweeps). Prefer a
// runnable evidenceCommand per claim over prose. Example:
// check("Auth middleware wraps every /api route", gaps.length === 0, gaps.join(", "));

// ---------------------------------------------------------------- baseline vs dirty
const baselinePath = process.env.BP_BASELINE ?? argv("baseline", "");
if (!baselinePath) {
  blocked("Baseline comparison", "pass --baseline <previous report-audit-*.json>");
} else {
  try {
    const previous = JSON.parse(fs.readFileSync(resolve(baselinePath), "utf8"));
    const before = new Map((previous.checks ?? []).map((c) => [c.name, c.status ?? (c.ok ? "pass" : "fail")]));
    for (const entry of report.checks) {
      const was = before.get(entry.name);
      if (!was) continue;
      if (was === "pass" && entry.status !== "pass") report.comparison.regressions.push({ name: entry.name, was, now: entry.status });
      else if (was !== "pass" && entry.status === "pass") report.comparison.fixed.push({ name: entry.name, was, now: entry.status });
      else report.comparison.unchanged += 1;
    }
    report.comparison.baseline = resolve(baselinePath);
    check("No regressions against baseline", report.comparison.regressions.length === 0,
      `${report.comparison.regressions.length} regressions, ${report.comparison.fixed.length} fixed`);
  } catch (error) {
    blocked("Baseline comparison", `could not read baseline: ${error.message}`);
  }
}

// ---------------------------------------------------------------- write
report.durationMs = Date.now() - startedAt;
report.summary = {
  passed: report.checks.filter((entry) => entry.status === "pass").length,
  failed: report.checks.filter((entry) => entry.status === "fail").length,
  blocked: report.checks.filter((entry) => entry.status === "blocked").length,
};
const reportPath = `${BP}/data/report-${run}.json`;
try {
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), { flag: "wx" });
  console.log(JSON.stringify({ status: report.status, report: reportPath, run, checks: report.summary, findings: report.findings.length }));
  process.exitCode = report.summary.failed ? 1 : 0;
} catch (error) {
  console.error(JSON.stringify({ status: "failed", run, error: error.message }));
  process.exitCode = 1;
}
