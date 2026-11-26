# Blueprint harness

Browser sweeps that produce every screenshot, output file and number in the blueprint
(`docs/blueprint/<project>-blueprint.html`, published at <ARTIFACT URL>).
They drive the real app in Chrome (Playwright) against the dev server and write raw evidence to
`blueprint-out/` (gitignored; override with `BP_OUT=/path`, and the app with `APP_URL=...`).

| Script | What it checks and captures |
|---|---|
| `sweep.mjs` | every UI state, the output matrix, performance, edge cases, phone width |
| `exports.mjs` | real outputs through the real UI, verified with an external tool |
| `<feature>.mjs` | one script per feature pass |
| `platform-audit.mjs` | git provenance, branch/worktree/PR hygiene, three-state checks, findings ledger (no browser) |

Every capture reports `provenance` (commit, branch, dirty, os, node), the capture `method`
(viewport, DPR, colour scheme, reduced motion) and `character` (the captured subject), plus
`durationMs` and three-state checks (`pass` / `fail` / `blocked`). Baselines only compare when
`method` and `character` match, and the report must name the commit you ship.

## Run them one after another

Never in parallel: perf numbers skew and logs clobber. Start the dev server in its own terminal first.

POSIX (macOS/Linux):

```sh
npm run dev &
for s in sweep <feature> exports; do node "tools/blueprint/$s.mjs" || echo "$s FAILED"; done
node tools/blueprint/platform-audit.mjs --baseline blueprint-out/data/report-audit-<run>.json
python3 scripts/visual_evidence.py blueprint-out/data/report-sweep-<run>.json
```

Windows PowerShell:

```powershell
npm run dev   # run in a separate terminal
$env:APP_URL = "http://localhost:5173/"
$env:BP_OUT = "$PWD\blueprint-out"
foreach ($s in "sweep","<feature>","exports") {
  node "tools/blueprint/$s.mjs"
  if ($LASTEXITCODE -ne 0) { Write-Host "$s FAILED" }
}
node tools/blueprint/platform-audit.mjs --baseline "blueprint-out\data\report-audit-<run>.json"
py -3 scripts/visual_evidence.py "blueprint-out\data\report-sweep-<run>.json"
```

Each script prints its fresh `blueprint-out/data/report-<script>-<run>.json` path
(`{status, report, run, screenshots, passed, failed, blocked}` as the final JSON line). Run
directly, it exits non-zero on any failed check; with `--repo` (the `visual_blueprint.py --capture`
contract) it exits non-zero only when capture itself failed, so evidence assembly can still proceed
for a failing build. Blocked checks stay visible in the counts but never fail the run. Images live
under `ui/<run>/`; repeat runs preserve the before report and images.
Read the printed report path instead of guessing or using a stale fixed-name report.

## Evidence discipline

- **One final run.** Publish evidence from a single run; don't stitch a gallery or a check table
  across iterations. Re-run the sweep after fixes so every image, number and provenance field
  belongs to the commit you ship. Matched baselines need the same `method` and `character`.
- **Prune disk.** After the report is published or archived, delete superseded raw runs:
  `blueprint-out/ui/<run>/`, `blueprint-out/data/report-*.json` and `blueprint-out/review/<run>/`.
  Keep the published run and its baseline. PowerShell:
  `Remove-Item -Recurse -Force "blueprint-out\ui\<old-run>"`; POSIX:
  `rm -rf blueprint-out/ui/<old-run> blueprint-out/review/<old-run>`.

Visual passes are not done after the tests: capture real PNGs, build contact sheets with the
Blueprint skill's `scripts/visual_evidence.py <report.json>`, actually open the images, and
record image-bound findings. Fix only authorized product issues, then capture matched after
states and compare with `--baseline <before-report.json>`. `visualReview: pending` means the
visual review has not happened; it is not a green result.
