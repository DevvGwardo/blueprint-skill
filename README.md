<p align="center">
  <img src="assets/banner.svg" alt="Blueprint: reproducible evidence reports for products and platforms" width="1280">
</p>

<p align="center">
  Turn real runs into evidence-backed reports that your repo can regenerate.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-f4a261?style=flat-square" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/Claude_Code-skill-13315c?style=flat-square" alt="Claude Code skill">
  <img src="https://img.shields.io/badge/Hermes_Agent-skill-13315c?style=flat-square" alt="Hermes Agent skill">
  <img src="https://img.shields.io/badge/OpenCode-skill-13315c?style=flat-square" alt="OpenCode skill">
  <img src="https://img.shields.io/badge/T3_Code-skill-13315c?style=flat-square" alt="T3 Code skill">
  <img src="https://img.shields.io/badge/Antigravity-skill-13315c?style=flat-square" alt="Antigravity skill">
  <img src="https://img.shields.io/badge/Codex-skill-13315c?style=flat-square" alt="Codex skill">
  <img src="https://img.shields.io/badge/python-3.10%2B-13315c?style=flat-square" alt="Python 3.10+">
  <img src="https://img.shields.io/badge/node-18%2B-13315c?style=flat-square" alt="Node 18+">
</p>

## What it is

<p align="center">
  <img src="assets/brand/hero.png" alt="Blueprint-style drawing: a laptop under a magnifier, a checklist, and a camera joined into a pipeline" width="880">
</p>

Blueprint is an agent skill for building two things together: a **reproducible harness** in your project and a **readable evidence report**. The harness captures real screenshots, recordings, exports, checks and measurements. The report explains what works, what failed, what changed and what to do next.

It supports two flavours, which can be mixed:

- **Product:** drive the real app in Chrome; inspect UI states, rendered outputs, exports, performance and edge cases.
- **Platform audit:** inspect the repository and its history; trace risky paths and build a findings ledger with severity, effort, evidence and concrete fixes.

This repository supplies instructions, templates and Python helpers. It is not a ready-made test suite for every app: your agent adapts the harness and report to your project.

### Why

> A blueprint that only shows green is an advert.

Passing checks do not prove the UI looks right. Saved screenshots do not prove anyone inspected them. Blueprint keeps behavioural checks, capture validity and visual review separate, and makes failures and untested areas part of the report.

![Harness to raw evidence to visual review to report, with optional publishing and an authorized fix-to-recapture loop](assets/how-it-works.svg)

Every number and claim in the report must come from the latest run. The artwork in this README is illustrative, not evidence from a product run.

## Install

### Claude Code

```sh
git clone https://github.com/DevvGwardo/blueprint-skill ~/.claude/skills/blueprint
```

### Hermes Agent

```sh
git clone https://github.com/DevvGwardo/blueprint-skill ~/.hermes/skills/blueprint
```

Load it with `skill_view("blueprint")`. Use the agent's terminal, file-reading and image-reading tools for the workflow.

### OpenCode

```sh
git clone https://github.com/DevvGwardo/blueprint-skill ~/.config/opencode/skills/blueprint
```

Windows PowerShell:

```powershell
git clone https://github.com/DevvGwardo/blueprint-skill "$env:USERPROFILE\.config\opencode\skills\blueprint"
```

OpenCode discovers the skill from the skills directory. Use its shell, read/grep and native image-reading tools.

### T3 Code / Antigravity / Codex

```sh
git clone https://github.com/DevvGwardo/blueprint-skill ~/skills/blueprint
```

Point the agent at that directory and [SKILL.md](SKILL.md). In T3 Code, `delegate_task` can send image review to a vision-capable model; Antigravity runs parallel lanes with `/swarm`. Codex uses its own shell and file tools and reads images where enabled.

### Other agents

Give the agent [SKILL.md](SKILL.md) as its instructions. Resolve `scripts/`, `templates/` and `references/` relative to this skill's installed directory, not the project being audited.

### Prerequisites

| Need | Used for |
|---|---|
| Node.js 18+, the project's Playwright dependency, and Chrome | Browser harness scripts, using `chromium.launch({ channel: "chrome" })`. Use an isolated test profile/context and explicit fixtures. |
| Python 3.10+ and Pillow | Media helpers, image validation, galleries and comparisons. Install Pillow with `python3 -m pip install Pillow` (Windows: `py -3 -m pip install Pillow`). |
| ffmpeg, optional | `media.py strip` and `media.py mp4`; external video probes may also use ffprobe. |
| Visual reviewer | Native agent image reading, T3 `delegate_task` on a vision model, optional `agy` CLI (`--reviewer agy`), or a local/offline model imported via `--review-json`. Model-backed review sends pixels to that provider. |

Use your project's existing dependency setup for Playwright. Native desktop evidence needs an exact-window screenshot driver on the host; browser captures cannot prove a separate native window rendered.

**Permission boundaries:** capture-only work does not authorize product edits, uploads, publishing, account actions or clearing a user's state. `--reviewer agy` sends approved, non-sensitive screenshot pixels to a model provider. Publishing needs an explicit request and an available publisher; **local HTML + media — opened directly or via a host preview such as T3 Code `html_preview` / `html_render` — is a complete delivery on its own.**

## Usage

Ask your agent:

```text
Make a blueprint for this app.

Run the export feature through the blueprint.

Update the blueprint.

Make a platform-audit blueprint for this repository.
```

![Bootstrap, Feature pass and Refresh modes, with Product and Platform audit flavours](assets/modes.svg)

| Trigger | Mode | Work |
|---|---|---|
| “make a blueprint for X” | **Bootstrap** | Inventory the repo, build and run the harness, inspect the evidence, write the report. |
| “run &lt;feature&gt; through the blueprint” | **Feature pass** | Add feature checks, run them and existing regression sweeps, make authorized fixes, update the owning report. |
| “update the blueprint” / “refresh the blueprint” | **Refresh** | Re-run every harness script, re-measure numbers, remove stale claims, refresh report and media. |

The agent checks for an existing blueprint first. Feature passes extend the relevant report rather than creating a duplicate. When publishing is requested and available, updates reuse the saved URL.

## What gets created in your repo

```text
your-project/
├── tools/blueprint/
│   ├── README.md                  # Commands, script coverage, saved URL if published
│   ├── sweep.mjs                  # Adapted UI/output/performance sweep
│   ├── <feature>.mjs              # Feature-specific promises and unhappy paths
│   ├── exports.mjs                # App-specific exports + independent verification
│   ├── mobile.mjs                 # Optional phone-layout pass
│   └── walk.mjs                   # Optional recorded walkthrough
├── blueprint-out/                # Gitignored raw evidence; preserve each run
│   ├── ui/                       # Fresh screenshots, typically under <run>/
│   ├── render/
│   ├── mp4/
│   ├── data/                     # report-<script>-<run>.json
│   ├── walk/
│   └── review/<run>/             # Helper-built gallery, sheets, review and comparisons
└── docs/blueprint/
    ├── <project>-blueprint.html   # Local report source
    └── media/                    # Curated, compressed evidence used by the report
```

Add `blueprint-out/` to the project's `.gitignore`. Keep the harness and report source reproducible. `exports.mjs`, `mobile.mjs` and `walk.mjs` are project-specific scripts to build when needed, not supplied templates.

Run harness scripts **one after another**, never overlapping. Read each run's printed report path rather than guessing a fixed filename. The browser templates accept `APP_URL` and `BP_OUT` environment overrides.

## The visual loop

![Six steps: capture before changing, validate and index, actually look, write findings, improve when authorized, close the loop](assets/visual-loop.svg)

1. **Capture before changing:** meaningful states, error/empty states, real-use sizes, themes and sampled motion.
2. **Validate & index:** decode fresh PNGs and bind evidence to stable IDs, inputs, dimensions, times and hashes.
3. **Actually look:** open every contact sheet and inspect suspicious raw crops as pixels.
4. **Write findings:** cite image IDs/times and hashes; explain the issue, impact, proposed fix and verification.
5. **Improve when authorized:** make one scoped fix, run its tests, re-capture identical inputs and inspect BEFORE / AFTER / DIFF.
6. **Close the loop:** record resolved, persistent and new findings with actual evidence. Incomplete or unverified work stays incomplete.

A nonzero pixel diff means **changed**, not **better**. Model findings are candidates until verified. Missing findings in a later response are not automatically resolved.

See [the full visual improvement workflow](references/visual-improvement-loop.md) for the capture schema, review import, matched comparisons and completion gates. A genuinely nonvisual platform audit may omit visual evidence.

## Measurement integrity

**Measure, then prove the measure.** Every report binds `{commit, branch, dirty, OS, node}`; a rebase or amend invalidates prior numbers unless they are marked carried over. Results are three-state — `pass`, `fail`, `blocked` — so a CI timeout or missing credential never reads as a pass or a product failure. Dirty-tree and OS noise get a clean-`HEAD` baseline, gate steps must prove the probe ran, and deployed or packaged apps are verified from live bytes and a real window, not repo state.

Windows and WSL parity, comparator self-tests, and deploy checks are in [measurement-and-deploy.md](references/measurement-and-deploy.md). Multi-agent wave passes, shared-tree hygiene and disk retention are in [multi-agent-waves.md](references/multi-agent-waves.md).

## Team / wave passes

Parallel lanes work when ownership is explicit: read-only audits, then disjoint-file writers, serialized browser captures and one integrated gate on the final commit. Record real `taskId`s in a dispatch ledger, never stash or clean a shared tree, and prune `blueprint-out/` only after curated media ships. Antigravity uses `/swarm`; T3 Code uses `delegate_task` for cross-provider models. See [multi-agent-waves.md](references/multi-agent-waves.md).

## The report

![Illustrative report anatomy: status, videos, new work, architecture, tour, outputs, tests, fixes, roadmap and reproduction commands](assets/report-anatomy.svg)

The [product report template](templates/blueprint.html) covers Status KPI tiles, Watch it, New in this pass, Architecture, Product tour, Outputs, Test results, Fixed in this pass, Roadmap P1/P2/P3, and Run & reproduce. Add reference-gap and output-matrix sections when relevant; drop sections that do not apply.

Numbers must agree across tiles, tables and commands. Captions explain what to notice. Failures, honest limits and **Not yet tested / Not yet seen** remain visible. The report also carries a Shipped state & CI provenance line, a Decisions ledger (date · rule · guard test · commit), and a Wave/Iterations log tied to the one final run. Platform audits instead use system maps, priority matrices, subsystem evidence, a security/findings ledger and roadmap lanes, as described in [SKILL.md](SKILL.md).

## Helpers reference

The commands below run from the **project being audited**. Set `BLUEPRINT` to your installed skill directory, for example:

```sh
BLUEPRINT="$HOME/.claude/skills/blueprint"
# Hermes instead:       BLUEPRINT="$HOME/.hermes/skills/blueprint"
# OpenCode instead:     BLUEPRINT="$HOME/.config/opencode/skills/blueprint"
```

Windows PowerShell:

```powershell
$env:BLUEPRINT = "$env:USERPROFILE\.config\opencode\skills\blueprint"
# Claude Code instead:  $env:BLUEPRINT = "$env:USERPROFILE\.claude\skills\blueprint"
# Hermes instead:       $env:BLUEPRINT = "$env:USERPROFILE\.hermes\skills\blueprint"
py -3 "$env:BLUEPRINT\scripts\media.py" --help
```

In PowerShell, replace `python3` with `py -3` and `"$BLUEPRINT/..."` with `"$env:BLUEPRINT\..."`.

### Media: `scripts/media.py`

Input filenames below are examples; use your run's actual files. `sheet` and `pair` label order follows input order.

| Subcommand | Purpose | Example |
|---|---|---|
| `web` | Screenshot → compressed JPEG | `python3 "$BLUEPRINT/scripts/media.py" web before.png docs/blueprint/media/ui.jpg --max 1600` |
| `sheet` | Labelled contact sheet | `python3 "$BLUEPRINT/scripts/media.py" sheet sheet.jpg a.png b.png --cols 2 --h 900 --labels "State A\|State B"` |
| `pair` | Before/after pair | `python3 "$BLUEPRINT/scripts/media.py" pair pair.jpg before.png after.png --labels "Before\|After"` |
| `strip` | Video frames at specified seconds | `python3 "$BLUEPRINT/scripts/media.py" strip strip.jpg walk.mp4 0.5 2 4 6 --h 640` |
| `mp4` | H.264 web copy with faststart | `python3 "$BLUEPRINT/scripts/media.py" mp4 in.mp4 docs/blueprint/media/walk.mp4 --w 540` |

### Visual evidence: `scripts/visual_evidence.py`

Set these paths to **existing evidence from your runs**:

```sh
REPORT="/absolute/repo/blueprint-out/data/report-<run>.json"
BEFORE="/absolute/repo/blueprint-out/data/report-<before-run>.json"
REVIEW_DIR="/absolute/repo/blueprint-out/review/<run>"
```

| Task | Example |
|---|---|
| Validate PNGs and build a gallery, contact sheets and sampled GIFs for timed groups | `python3 "$BLUEPRINT/scripts/visual_evidence.py" "$REPORT"` |
| Build matched BEFORE / AFTER / DIFF evidence | `python3 "$BLUEPRINT/scripts/visual_evidence.py" "$REPORT" --baseline "$BEFORE"` |
| Print an image-only review prompt for an existing gallery | `python3 "$BLUEPRINT/scripts/visual_evidence.py" --print-agy-prompt "$REVIEW_DIR"` |
| Import structured review JSON and validate its evidence references | `python3 "$BLUEPRINT/scripts/visual_evidence.py" --import-agy-review /absolute/response.json --review-dir "$REVIEW_DIR"` |

Open the returned gallery's `index.html` and the images. Building a gallery leaves visual review pending. Evidence assembly uses a fresh review directory for each run; resume an existing review instead of rebuilding over it.

Assembly freezes the capture-report SHA-256 and each source image's ID, canonical path and
hash in `evidence.json` (`captureBinding`; also `baselineBinding` for comparisons).
Resume/import rejects changes to those reports, PNGs or contact sheets. Older galleries
without these bindings cannot be verified retroactively: preserve them, build a fresh
run/gallery, and inspect it again rather than silently accepting an unbound review.

### Capture and review: `scripts/visual_blueprint.py`

| Entry point | Example |
|---|---|
| Start from a fresh capture report | `python3 "$BLUEPRINT/scripts/visual_blueprint.py" --report "$REPORT"` |
| Run your own capture script first | `python3 "$BLUEPRINT/scripts/visual_blueprint.py" --repo /absolute/repo --capture /absolute/repo/tools/blueprint/capture.mjs --label before` |
| Resume a pending/blocked review without recapture | `python3 "$BLUEPRINT/scripts/visual_blueprint.py" --review-dir "$REVIEW_DIR"` |
| Opt in to provider-backed image review | `python3 "$BLUEPRINT/scripts/visual_blueprint.py" --review-dir "$REVIEW_DIR" --reviewer agy` |
| Re-review matched after-evidence with finding history | `python3 "$BLUEPRINT/scripts/visual_blueprint.py" --report "$REPORT" --baseline "$BEFORE" --previous-review /absolute/before-review/visual-review.json --reviewer agy` |
| Import an already completed image review without calling a provider | `python3 "$BLUEPRINT/scripts/visual_blueprint.py" --review-dir "$REVIEW_DIR" --review-json /absolute/response.json` |

`--model` selects the model when using `--reviewer agy`. Use only approved, non-sensitive captures.

**Capture contract:** `--repo` must be absolute. Your `--capture` script is invoked as `node SCRIPT --repo REPO --label LABEL`. It must print a JSON result with `"status": "captured"` and `"report"` pointing into that repo's `blueprint-out/data/`. Adapt the browser templates or write a wrapper for this contract; their printed result does not include that status field out of the box. For a normal template run, use its printed path with `--report`.

**Exit codes:** no reviewer means manual review is pending, with exit **2**, not a visual pass. Exit **0** requires an imported complete review; partial, denied or malformed reviews remain incomplete/blocked. Setup errors can exit **1**. Complete image review does not mean all product checks passed or every finding was fixed.

Imported partial/blocked results are preserved as unique `visual-review-attempt-<uuid>.json`
and `.html` files, so the same bound gallery can resume without recapture. Only a complete
review creates the immutable `visual-review.json` / `.html`; subsequent imports cannot
replace it. Follow the exact returned `review` path for incomplete attempts.
Outstanding finding records survive every generation of `--previous-review` history and
remain in recheck prompts until explicitly resolved or dismissed.

### Templates

These are starting points to copy and adapt, not finished audits. Replace TODOs/placeholders and configure the project's ready condition, fixtures, test hook and checks.

| File | Purpose | Use in the target repo |
|---|---|---|
| [`templates/sweep.mjs`](templates/sweep.mjs) | Browser UI/output/performance/edge-case sweep | Copy to `tools/blueprint/sweep.mjs`; with the app running: `node tools/blueprint/sweep.mjs`. |
| [`templates/feature.mjs`](templates/feature.mjs) | One check per feature promise, including unhappy paths | Copy to `tools/blueprint/<feature>.mjs`; run with `node tools/blueprint/<feature>.mjs` after replacing the feature name. |
| [`templates/platform-audit.mjs`](templates/platform-audit.mjs) | Repo shape, routes, LOC, git growth, hot paths and a findings ledger | Copy to `tools/blueprint/audit.mjs`; run with `node tools/blueprint/audit.mjs` inside the target repo. |
| [`templates/blueprint.html`](templates/blueprint.html) | Themeable product-report skeleton | Copy to `docs/blueprint/<project>-blueprint.html`; replace placeholders and link the run's curated media. |
| [`templates/tools-README.md`](templates/tools-README.md) | Harness coverage and reproduction instructions | Copy to `tools/blueprint/README.md`; document exact commands and a URL only if actually published. |

### Running the helper tests

From this skill repository, with Pillow installed.

POSIX:

```sh
cd scripts && python3 -m unittest discover
```

Windows PowerShell:

```powershell
cd scripts
py -3 -m unittest discover
```

The tests use temporary image fixtures and mocked provider calls. They cover validation, comparisons, review coverage, capture-result handling and finding history, not your app's behaviour.

## Repo layout

```text
blueprint-skill/
├── SKILL.md                         # Agent workflow and rules
├── README.md                        # This guide
├── LICENSE                          # MIT
├── assets/                          # Self-contained SVG banner, logo and diagrams
│   └── brand/                       # Hero, social preview and icon PNGs
├── references/
│   ├── visual-improvement-loop.md   # Capture, review, comparison and completion gates
│   ├── measurement-and-deploy.md    # Provenance, three-state results, deploy/package proof
│   └── multi-agent-waves.md         # Wave planning, ownership, dispatch ledger, handoffs
├── templates/
│   ├── sweep.mjs
│   ├── feature.mjs
│   ├── platform-audit.mjs
│   ├── blueprint.html
│   └── tools-README.md
└── scripts/
    ├── media.py
    ├── visual_evidence.py
    ├── visual_blueprint.py
    ├── test_visual_evidence.py
    ├── test_review_regressions.py
    └── test_visual_blueprint.py
```

## Contributing

Keep changes focused and claims reproducible. Include a failing case and a regression test for helper fixes, run the helper tests, and update examples when interfaces change. Use non-sensitive fixtures; do not include private captures or generated output as proof of a real run.

## License

[MIT](LICENSE) © 2026 devgwardo.
