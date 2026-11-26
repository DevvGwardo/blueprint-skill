// Blueprint feature pass: <FEATURE>. One check per promise the feature makes, including the
// unhappy paths. Copy to tools/blueprint/<feature>.mjs and set NAME.
//   node tools/blueprint/<feature>.mjs
//   node tools/blueprint/<feature>.mjs --repo . --label before   (visual_blueprint.py --capture contract)
// Env overrides: APP_URL, BP_OUT, BP_REPO, BP_LABEL, BP_NAME, BP_CHARACTER.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const argv = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const repoArg = process.env.BP_REPO ?? argv("repo", "");
const captureMode = process.argv.includes("--repo"); // visual_blueprint.py --capture contract
const ROOT = resolve(repoArg || process.cwd());
const BP = resolve(process.env.BP_OUT ?? (repoArg ? `${ROOT}/blueprint-out` : fileURLToPath(new URL("../../blueprint-out", import.meta.url))));
const APP_URL = process.env.APP_URL ?? "http://localhost:5173/"; // TODO
const NAME = process.env.BP_NAME ?? argv("name", "feature"); // TODO: report-<NAME>-<run>.json
const VIEWPORT = { width: 1600, height: 1000 };
const DPR = 2;
const CHARACTER = process.env.BP_CHARACTER ?? "PRODUCT-OR-CHARACTER-LABEL"; // TODO: the captured subject

const git = (args, fallback = "unknown") => {
  try {
    return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || fallback;
  } catch {
    return fallback;
  }
};
const isDirty = (() => {
  try {
    return execFileSync("git", ["status", "--porcelain"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().length > 0;
  } catch {
    return "unknown";
  }
})();
const slug = (value) => value.toLowerCase().replace(/[^a-z0-9_.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
const startedAt = Date.now();
const run = [slug(NAME), slug(process.env.BP_LABEL ?? argv("label", "")), randomUUID()].filter(Boolean).join("-");

for (const d of ["ui", "render", "mp4", "data"]) fs.mkdirSync(`${BP}/${d}`, { recursive: true });
const report = {
  version: 2, run, status: "failed", captureStatus: "failed",
  startedAt: new Date(startedAt).toISOString(),
  provenance: {
    commit: git(["rev-parse", "HEAD"]),
    branch: git(["rev-parse", "--abbrev-ref", "HEAD"]),
    dirty: isDirty,
    os: `${process.platform} ${process.arch}`,
    node: process.version,
  },
  method: { viewport: `${VIEWPORT.width}x${VIEWPORT.height}`, dpr: DPR, colorScheme: "light", reducedMotion: "no-preference" },
  character: CHARACTER,
  checks: [], perf: {}, errors: [], warnings: [], screenshots: [],
  limits: [], // TODO: honest limits for this feature pass
  visualReview: "pending",
};
fs.mkdirSync(`${BP}/ui/${run}`, { recursive: true });

const record = (status, name, detail = "") => {
  const entry = { name, status, detail: String(detail) };
  if (status !== "blocked") entry.ok = status === "pass";
  report.checks.push(entry);
  console.log(status.toUpperCase(), name, detail);
};
const check = (name, ok, detail = "") => record(ok ? "pass" : "fail", name, detail);
const blocked = (name, reason = "") => record("blocked", name, reason);

let fatal = null;
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const ctx = await browser.newContext({
    viewport: VIEWPORT, deviceScaleFactor: DPR, acceptDownloads: true,
    colorScheme: "light", reducedMotion: "no-preference",
  });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") report.errors.push(m.text()); if (m.type() === "warning") report.warnings.push(m.text()); });
  page.on("pageerror", (e) => report.errors.push(`pageerror: ${e.message}`));
  const H = (fn, arg) => page.evaluate(fn, arg);
  const settle = (ms = 300) => page.waitForTimeout(ms);
  const shot = async (name, loc) => {
    const path = `${BP}/ui/${run}/${NAME}-${name}.png`;
    const png = await (loc ?? page).screenshot({ path });
    report.screenshots.push({ id: `${NAME}-${name}`, path, group: NAME, kind: "ui",
      source: "browser-ui", timeMs: 0, width: png.readUInt32BE(16), height: png.readUInt32BE(20),
      sha256: createHash("sha256").update(png).digest("hex") });
  };
  const state = () => H(() => window.__app.store.getState()); // TODO: return only what checks need

  await page.goto(APP_URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => window.__app, null, { timeout: 30000 }); // TODO: real ready condition
  await shot("01-entry");

  // TODO(pre-hydration / SSR): assert the raw HTML (before JS) carries the feature's primary label
  // and content; record blocked() for a client-only build rather than a fake pass.
  // TODO(prefers-reduced-motion): re-open with reducedMotion: "reduce" and verify animation stops.
  // TODO(semantic fixtures): drive by role/label/data-testid and verify the hit target before acting;
  // hardcoded coordinates and nth() indices rot silently.
  // TODO(production sizes): capture the feature at its real working size (panel/sidebar/HUD), not
  // only the 1600px desktop viewport.

  // 1. Entry points: the feature is reachable where it should be, hidden where it shouldn't.
  // 2. Happy path, driven with the real mouse/keyboard (page.mouse, page.keyboard), not store calls.
  // 3. Limits and refusals: clamping, locked items, invalid input; each refusal explains itself.
  // 4. Undo / redo granularity (one gesture = one step), persistence across reload, junk in saved files.
  // 5. Output: export/produce through the real UI; probe the file (ffprobe etc.) and compare a decoded
  //    frame or value against the app's own render (mean abs diff below a small threshold).
  // 6. Perf of the feature's hot path (per-frame work, interaction latency), phone width, console errors.
  //
  // For canvas/3D targets: get screen coords from the engine's projection and verify with a pick at
  // that point before clicking (poll: the first frames after a mode switch can be stale).

  // TODO(fit/containment): assert the feature surface fits its panel without clipping or a 0-height
  // canvas; block the check when the selector is absent.
  // TODO(budget): measure first-load JS for the feature route, e.g.:
  // const kb = await H(() => performance.getEntriesByType("resource")
  //   .filter((e) => e.initiatorType === "script")
  //   .reduce((sum, e) => sum + (e.transferSize || e.encodedBodySize || 0), 0) / 1024);
  // check("Feature route first-load JS under BUDGET KB", kb <= BUDGET, `${kb.toFixed(0)} KB`);

  check("No console errors", report.errors.length === 0, report.errors.slice(0, 3).join(" | "));
  check("Visual evidence includes actual screenshots", report.screenshots.length > 0);
} catch (error) {
  fatal = error;
  report.errors.push(`fatal: ${error.message}`);
} finally {
  await browser?.close();
  if (fatal) blocked("Capture run completed", String(fatal.message ?? fatal));
  report.durationMs = Date.now() - startedAt;
  report.status = fatal || !report.screenshots.length ? "failed" : "captured";
  report.captureStatus = report.status;

  const count = (status) => report.checks.filter((c) => c.status === status).length;
  const summary = { passed: count("pass"), failed: count("fail"), blocked: count("blocked") };
  const reportPath = `${BP}/data/report-${run}.json`;
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), { flag: "wx" });
  console.log(JSON.stringify({ status: report.status, report: reportPath, run, screenshots: report.screenshots.length, ...summary }));
  // visual_blueprint.py --capture only accepts a zero-exit child that reports successful evidence;
  // direct CLI runs still fail on any failed check (blocked checks stay visible in the counts).
  process.exitCode = report.status !== "captured" || (!captureMode && summary.failed) ? 1 : 0;
}
