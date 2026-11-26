// Blueprint sweep: UI states, output matrix, performance, edge cases, phone width.
// Copy to tools/blueprint/sweep.mjs and fill in the TODOs. Run with the dev server up:
//   node tools/blueprint/sweep.mjs
//   node tools/blueprint/sweep.mjs --repo . --label baseline   (visual_blueprint.py --capture contract)
// Env overrides: APP_URL, BP_OUT, BP_REPO, BP_LABEL, BP_CHARACTER.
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
const APP_URL = process.env.APP_URL ?? "http://localhost:5173/"; // TODO: your dev server
const VIEWPORT = { width: 1600, height: 1000 };
const DPR = 2;
const CHARACTER = process.env.BP_CHARACTER ?? "PRODUCT-OR-CHARACTER-LABEL"; // TODO: the captured subject, not the app name

// Provenance makes SHA checks and baseline matching possible; never let a git miss crash a capture.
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
const run = ["sweep", slug(process.env.BP_LABEL ?? argv("label", "")), randomUUID()].filter(Boolean).join("-");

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
  checks: [], perf: {}, timings: {}, errors: [], warnings: [], screenshots: [],
  limits: [], // TODO: honest limits, e.g. "Chromium only; sliders left at defaults; drag paths untested"
  visualReview: "pending",
};
fs.mkdirSync(`${BP}/ui/${run}`, { recursive: true });

// Three-state checks: a blocked check is missing evidence, not a pass and not a product failure.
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
    const path = `${BP}/ui/${run}/${name}.png`;
    const png = await (loc ?? page).screenshot({ path });
    report.screenshots.push({ id: name, path, group: "ui-states", kind: "ui",
      source: "browser-ui", timeMs: 0, width: png.readUInt32BE(16), height: png.readUInt32BE(20),
      sha256: createHash("sha256").update(png).digest("hex") });
  };

  // -------------------------------------------------------------- load, clean
  const t0 = Date.now();
  await page.goto(APP_URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  // TODO: an app-ready condition, never a bare sleep. Expose a test hook (window.__app) in the app.
  await page.waitForFunction(() => window.__app && !document.querySelector(".loading"), null, { timeout: 30000 });
  report.timings.firstRenderMs = Date.now() - t0;

  // TODO(pre-hydration / SSR): fetch the raw HTML before JS and assert the primary content/labels
  // exist for SEO, slow devices and reduced-motion users. If the app is client-only, record
  // blocked("Pre-hydration HTML contains primary content", "client-only render") instead of a pass.
  // TODO(prefers-reduced-motion): open a second context with reducedMotion: "reduce", capture the
  // static state, and check that autoplay/parallax stops instead of silently assuming it does.

  // -------------------------------------------------------------- UI states
  // TODO: one screenshot per meaningful state: default, each tab/panel, each selection, dialogs,
  // empty/error states. Resolve targets by role/label/text, not by hardcoded pixel coordinates.
  await shot("01-default");

  // -------------------------------------------------------------- output matrix
  // TODO: load explicit fixtures through the hook (never rely on the default project), render or
  // capture every variant the product can produce (looks, sizes, templates...) into render/.
  // TODO(semantic fixtures): select fixtures by stable name/role (`getByRole`, data-testid) and
  // verify the intended element is hit before acting; `nth()`/coordinates break silently.

  // -------------------------------------------------------------- performance
  // TODO: fps while playing/interacting, cost of hot paths (measure in-page with performance.now()),
  // memory after the sweep. Put each number in report.perf with a stable key.
  report.perf.jsHeapMB = await H(() => performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null);

  const js = await H(() => {
    const entries = performance.getEntriesByType("resource")
      .filter((e) => e.initiatorType === "script" || /\.m?js(\?|#|$)/.test(e.name));
    return { count: entries.length, kb: entries.reduce((sum, e) => sum + (e.transferSize || e.encodedBodySize || 0), 0) / 1024 };
  });
  report.perf.firstLoadJsKB = +js.kb.toFixed(1);
  const JS_BUDGET_KB = 400; // TODO: the product's real first-load budget
  if (!js.count || js.kb < 1) blocked("First-load JS budget", "script sizes unavailable (cache, instrumentation or cross-origin timing)");
  else check(`First-load JS under ${JS_BUDGET_KB} KB`, js.kb <= JS_BUDGET_KB, `${js.kb.toFixed(0)} KB across ${js.count} scripts`);

  // -------------------------------------------------------------- edge cases
  // TODO: round-trip saves, bad input files, limits (undo cap, max sizes), destructive guards,
  // keyboard paths. One check per promise, e.g.:
  // check("One drag = one undo step", after === before + 1, `${before} -> ${after}`);
  // block an environment-gated promise explicitly:
  // blocked("Undo survives reload", "persistence layer absent in this build");

  // -------------------------------------------------------------- phone width
  await page.setViewportSize({ width: 390, height: 844 });
  await settle(600);
  await shot("09-mobile-390");
  check("No sideways scroll at 390px", !(await H(() => document.documentElement.scrollWidth > window.innerWidth + 1)));

  // TODO(fit/containment): at each production size assert the primary surface and fixed chrome fit
  // without clipping or a 0-height canvas (compare getBoundingClientRect with innerWidth/innerHeight;
  // record blocked() when the selector is absent).
  // TODO(production sizes): capture the real working sizes (sidebar/HUD/panel widths, the app's
  // default window, 1280x800) rather than only the 1600px desktop canvas.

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
