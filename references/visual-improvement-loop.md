# Visual Blueprint: capture → inspect → improve → compare

Use this for every UI, mascot, animation, chart, canvas, game, or rendered output. A blueprint
that cannot show what it tested is incomplete. Platform-only audits may omit visuals when the
system genuinely has no visual output.

## Shells: POSIX and Windows 11

Every command below is shown for POSIX, with the Windows 11 PowerShell twin where it differs.
Nothing here needs bash-only syntax.

| POSIX | Windows 11 PowerShell |
|---|---|
| `python3 script.py` | `py -3 script.py` |
| `VAR=value command` | `$env:VAR = "value"; command` |
| `PROMPT="$(command)"` | `$prompt = (command)` |
| `\` at end of line | `` ` `` at end of line |
| `~/repo` | `$HOME\repo` or a full `C:\...` path |
| `<run>` placeholder | `$run` variable (`<` is reserved in PowerShell) |

Use absolute paths in both shells. Prefer `py -3` over `python` so the launcher picks a real
interpreter. Quote paths that contain spaces. In PowerShell, set placeholders as variables —
`$run = "ui-after"` — because `report-<run>.json` is parsed as a redirection, not a filename.

## Choose the right target

Reuse the project's existing harness and production rendering engine. Don't draw a look-alike.
For general web/app work, extend `templates/sweep.mjs` / `templates/feature.mjs` to capture
the actual state/viewport combinations, index those images, and visually review them.
If something has a headless lab (a component story, an engine test page), capture it there
instead of waiting on a native window or a screen-recording grant.

Run capture jobs one after another. Bind any private lab server to loopback, block nonlocal
browser requests, use a clean headless context, and tear down only your own server/browser.

## The capture report

Every capture script writes a fresh `blueprint-out/data/report-<run>.json` and prints its path
(the last stdout line can be `{"status": "captured", "report": "<path>"}`). The helpers expect:

```json
{
  "run": "ui-before-<uuid>",
  "status": "captured",
  "character": "optional subject label; baselines must match it",
  "method": {"viewport": "1280x800", "dpr": 2},
  "screenshots": [
    {"id": "settings-empty", "group": "settings", "kind": "state",
     "timeMs": 0, "path": "/abs/blueprint-out/ui/<run>/settings-empty.png", "sha256": "…"}
  ]
}
```

A report without screenshots is a preflight, not visual evidence. A failed capture keeps its
partial images but never counts as complete coverage.

## What the matrix must cover

Screenshots at desktop widths are the floor, not the matrix. Add these before calling a capture
complete.

### Closed-loop motion and depth sampling

For cyclic animations (orbits, loops, idle cycles), a handful of arbitrary frames can all sit on
the visible side and prove nothing.

- Sample **at least 6 phases across one full period** (0, 1/6, …, 5/6), plus both depth extremes
  (nearest and farthest point of the cycle).
- Assert **occlusion ordering**: in a front frame the subject must render in front of the body it
  orbits; in a back frame it must be behind. Check pixels or a raycast, not the fact that an image
  exists. A back-phase frame that still draws in front is a depth/sort bug.
- Record `periodMs`, `seed`, and `phase` (0–1 or ms) per frame so the set is reproducible and
  provably covers one loop. Deduplicate by phase, not wall-clock: captures 10ms apart are one phase.
- Compare adjacent equal-spaced phases for pose/timing continuity. A visible jump between neighbours
  is a finding; note that `prefers-reduced-motion` may legitimately show near-static frames.
- Don't claim frame rate or smoothness from stills. Say "sampled 8 phases over a 2400ms period".

```json
{"id": "orbit-03", "timeMs": 400, "phase": 0.333, "periodMs": 1200, "seed": 42, "depth": "back"}
```

### Fit, containment arithmetic, and production sizes

- Before capture, compute the container's **inner box** and compare it with the element plus its
  orbit/scale/padding factor:

  ```text
  inner    = clientWidth - paddingLeft - paddingRight - 2*border
  required = elementWidth*scale + 2*orbitRadius + 2*safetyPad
  assert required <= inner          # same arithmetic on height
  ```

  Record the numbers in the report (or a check detail). If the arithmetic fails, some phase will
  clip even when the first frame looks fine.
- Capture at the **exact production widget sizes** the product ships (for example 40px, 72px,
  88px), not only at 1280/1600 viewports. Small sizes expose clipping, subpixel drift, and labels
  that become unreadable — the bugs desktop captures hide.
- Always include the tightest combination: smallest widget size × longest content × largest
  orbit/scale × largest font scaling.
- Per size, assert the subject's bounds sit inside the frame with the intended margin. Use a
  geometric check; "it looked fine" is not evidence.
- List intentional crops as explicit exemptions in the report.

### Reference app, SSR, and reduced motion

- **Reference side-by-side.** When the product targets a reference app or design, capture the same
  state and viewport from both and put them side by side in the gallery. Report match / close / gap
  per element (spacing, type scale, colour, motion), not "looks similar". Label the reference as
  reference, never as product evidence.
- **SSR pre-hydration.** For server-rendered apps, capture the server output before hydration
  settles (JS disabled, or hydration script delayed) and compare it with the hydrated frame. This
  catches layout shift, missing styles, and flash-of-unstyled content. Store it as `kind: "ssr"`.
- **`prefers-reduced-motion`.** Capture with Playwright's `reducedMotion: "reduce"` alongside the
  normal run. Assert motion is suppressed or simplified and the content stays visible and usable.
  A reduced-motion frame that is blank or missing the subject is a failure, not a quiet frame.

## One command (preferred)

```sh
python3 /absolute/blueprint/scripts/visual_blueprint.py \
  --report /absolute/repo/blueprint-out/data/report-<run>.json
```

```powershell
$run = "ui-before"
py -3 C:\blueprint\scripts\visual_blueprint.py `
  --report "C:\repo\blueprint-out\data\report-$run.json"
```

Or let it run your capture script first (`node SCRIPT --repo REPO --label LABEL`):

```sh
python3 /absolute/blueprint/scripts/visual_blueprint.py \
  --repo /absolute/repo --capture /absolute/repo/tools/blueprint/capture.mjs --label before
```

```powershell
py -3 C:\blueprint\scripts\visual_blueprint.py `
  --repo C:\repo --capture C:\repo\tools\blueprint\capture.mjs --label before
```

Without a reviewer, capture and gallery still run, the review prompt is saved, and exit
**2** means **review pending**, not failure of the capture or a completed visual pass.
Exit 0 requires an imported complete review; denial/empty output/partial coverage stays blocked.

To resume a pending/blocked review without recapture:

```sh
python3 /absolute/blueprint/scripts/visual_blueprint.py \
  --review-dir /absolute/after-review --reviewer agy \
  --baseline /absolute/before-report.json \
  --previous-review /absolute/before-review/visual-review.json
```

```powershell
py -3 C:\blueprint\scripts\visual_blueprint.py `
  --review-dir C:\after-review --reviewer agy `
  --baseline C:\before-report.json `
  --previous-review C:\before-review\visual-review.json
```

Omit baseline/history flags for a first-pass review. Attempts get unique response directories;
capture manifests and PNGs are never replaced. A malformed response stays blocked, even
when the CLI exits zero. Do not recapture merely because a model returned truncated JSON.
Imported partial/blocked reviews use unique `visual-review-attempt-<uuid>.json` and `.html`
files. Resume the same directory with another response; only a complete import reserves
`visual-review.json` and `visual-review.html`, which cannot be overwritten.

## Reviewer options

Pick the first one available; do not substitute prose for pixels.

1. **Native image-capable agent.** You open the sheets yourself with your own vision. No pixels
   leave the machine. Best default when the host model can see images.
2. **T3 `delegate_task` on a vision model.** In T3 Code, delegate the printed prompt plus the
   review directory to a vision-capable child (a different provider is fine), keep the raw JSON,
   and import it with `--review-json`. Use this for a separate context or cross-provider check.
3. **`agy` CLI.** Explicit custom opt-in: `--reviewer agy`, with `--model` choosing the model.
   Sends approved, non-sensitive images to that provider. Model review runs sequential batches of
   at most ten sheets, preserves every raw response, and requires exact assigned-sheet coverage
   before merging. Conflicting rechecks stay unverified (or persistent when the issue is still
   reported), never optimistically resolved.
4. **Local/offline vision model.** Run an image-capable model locally, save its response JSON, and
   import with `--review-json`. Verify before trusting it: the model actually accepts images (a
   text-only model is a blocked review), the hardware/VRAM can hold it, and its multi-GB weights
   live on an SSD with room to spare — not on a nearly full system drive.

A review imported through `--review-json` gets the same validation as an `agy` response: every
cited sheet and image ID must belong to this run, with matching hashes. A text-only model, denied
image reads, empty output, or partial coverage stays **blocked**, never "passed".

## The gallery

```sh
python3 /absolute/blueprint/scripts/visual_evidence.py /absolute/repo/blueprint-out/data/report-<run>.json
```

```powershell
$run = "ui-before"
py -3 C:\blueprint\scripts\visual_evidence.py "C:\repo\blueprint-out\data\report-$run.json"
```

This validates every image (decodes it, checks its hash) and prints the fresh review directory.
The evidence manifest uses `evidenceVersion: 2`, freezing the exact report digest and
source ID → canonical-path/hash mapping in `captureBinding`, plus `baselineBinding` when
comparing runs. Resume/import verifies these bindings and sheet hashes before accepting
review results. Galleries without binding metadata are blocked, not upgraded by trusting
their current source files: preserve them and build/inspect a fresh run/gallery.
Open its `index.html` locally, or open the contact sheets with your image tool. It holds
per-group contact sheets, sampled GIFs for timed sequences, nearest-neighbour inspection
zooms (labelled as zooms), raw PNGs, hashes, and coverage checks.

The counts come from the current run's report, not a fixed promise in this document.
Fixture captures are not proof that the native app integration works; test that separately
when a finding touches that boundary.

## Have a model look at the captured images

Capture uses fixed inputs first. Don't ask a model to figure out how to screenshot
before giving it any pixels. Give it a bounded **analysis-only** handoff:

```sh
PROMPT="$(python3 /absolute/blueprint/scripts/visual_evidence.py \
  --print-agy-prompt /absolute/repo/blueprint-out/review/<run>)"
cd /absolute/repo && agy --model <model> \
  --add-dir /absolute/repo/blueprint-out/review/<run> \
  --print-timeout 180s --output-format json -p "$PROMPT"
```

```powershell
$run = "ui-before"
$model = "<model>"
$prompt = (py -3 C:\blueprint\scripts\visual_evidence.py `
  --print-agy-prompt "C:\repo\blueprint-out\review\$run")
Set-Location C:\repo
agy --model $model `
  --add-dir "C:\repo\blueprint-out\review\$run" `
  --print-timeout 180s --output-format json -p $prompt
```

The prompt works with any image-capable agent; `agy` is just the one the helper can drive.
Use only approved non-sensitive captures: the model receives those pixels at its provider.
This needs image/file reading, not shell commands or writes. Do not add blanket permissions
or `--dangerously-skip-permissions`. If image reading is denied or unavailable, mark the
review blocked.

Save the raw response separately from the capture manifest. Read denied actions, empty
output, and `reviewedSheets`, not just exit zero / `status: SUCCESS`. Import it with the
evidence helper to check that returned sheets and finding image IDs belong to this run:

```sh
python3 /absolute/blueprint/scripts/visual_evidence.py \
  --import-agy-review /absolute/response.json \
  --review-dir /absolute/repo/blueprint-out/review/<run>
```

```powershell
$run = "ui-after"
py -3 C:\blueprint\scripts\visual_evidence.py `
  --import-agy-review C:\response.json `
  --review-dir "C:\repo\blueprint-out\review\$run"
```

Only mark all sheets reviewed when every expected sheet is explicitly included. Keep raw
capture evidence immutable; write visual-review results separately. The importer creates a
readable HTML with the exact cited source frames and links it from the gallery. Follow the
returned review path for versioned incomplete attempts; complete results use `visual-review.html`.

## Findings that guide an actual improvement

Each finding records:

```text
id, severity, imageIds + hashes, observed problem, user impact,
proposed fix, verification, status (candidate / confirmed / resolved / persistent)
```

Look for unreadable states and labels, clipping and overlap, outlines swallowed by light/dark
backgrounds, misplaced attachments, broken empty/error/disabled states, layout that fails at
small sizes, start/peak/settle pose jumps, and misleadingly frozen sequences. Frozen-frame
detection is a review cue, not an automatic failure: some motion is intentionally quiet,
and reduced motion may barely move. Don't claim sampled frames prove unsampled timing,
smooth 60fps playback, or frame rate. Cross-check the code/contract before changing the
product: something hidden behind a mask may be hidden by design. Keep model findings as
candidates until verified, and don't let a model invent props from a blurry thumbnail.

### Finding history

Use stable semantic `key` values and pass `--previous-review`. Explicit rechecks cite current
image IDs/hashes and carry `resolved`, `persistent`, `dismissed`, or `unverified`; new findings
carry `new`. A previous finding absent from the next response remains **unverified**, never
automatically resolved. Resolution/dismissal requires a complete review with the actual
matched baseline. "Resolved" is a visual judgment, not proof of native integration or behaviour.
The `tracking` ledger retains full outstanding issue records, including observations,
proposed fixes, verification steps, source IDs/hashes and capture-report provenance. Both
history generation and recheck prompts use that ledger, not just the latest `findings`.
Legacy reviews without keys remain readable using their existing IDs. Older compact
tracking records are recovered through their saved `previousReview` chain; missing or
cyclic chains block history import rather than dropping unresolved issues. A legacy review
without a capture binding cannot authorize resolution/dismissal against a matched baseline.

## Matched re-capture and comparison

When the user asked for product improvements, pick the highest-impact **confirmed** finding,
fix it, and test that behaviour. Preserve the before report/images. Re-run the same capture
with `--label after` and otherwise identical inputs, then compare:

```sh
python3 /absolute/blueprint/scripts/visual_evidence.py \
  /absolute/repo/blueprint-out/data/report-<after-run>.json \
  --baseline /absolute/repo/blueprint-out/data/report-<before-run>.json
```

```powershell
$before = "ui-before"
$after = "ui-after"
py -3 C:\blueprint\scripts\visual_evidence.py `
  "C:\repo\blueprint-out\data\report-$after.json" `
  --baseline "C:\repo\blueprint-out\data\report-$before.json"
```

The helper rejects changed settings, unmatched IDs/times, dimension mismatches, and tampered
images. It measures pixel differences and writes BEFORE / AFTER / DIFF panels for changed
images. Read these panels and re-review the affected sequence. A changed image does not
automatically mean an improvement. New/removed states need a deliberately updated baseline,
with the coverage change reported, not silently matched by file order.

### Single-run final evidence

A fix invalidates the whole matrix as a baseline, not just the frame you changed.

- **Never assemble the final gallery by mixing runs** — for example `iter2` plus a patched
  `iter3-fix`. Mixed run IDs, settings, seeds, and code revisions make the comparison meaningless,
  and the report then overclaims.
- After a fix, **re-run the full matrix under one new run ID** (`--label after`), compare it against
  the previous **full** matrix, and cite only that final run's images in the report.
- Intermediate runs stay on disk as history; each claim set points at exactly one `run`.
- A subset capture is fine for diagnosis, but the final evidence is still a complete pass. Label
  the subset as diagnostic.
- State in the report: final run ID, matrix size, commit, and which prior full run it was compared
  against.

## Report self-review gate

Before declaring done, render the actual report and look at it:

- Open `docs/blueprint/<project>-blueprint.html` at desktop width **and** at 390px. Check clipped
  tables, horizontal overflow, unreadable captions, broken images, TOC anchors, and light/dark
  rendering where supported.
- Confirm every referenced media file exists, comes from the final run, and has no orphan or stale
  images.
- Check that tiles, tables, and run commands all show the same counts.
- A report you have not rendered is a draft, not evidence.

## Disk retention

`blueprint-out/` grows fast: DPR-2 PNGs, GIFs, video, and repeated runs.

- Keep the final run and the immediately previous full baseline; prune older intermediates once the
  report is final and the comparison is recorded.
- Keep `data/*.json` reports longer than images — they are small and carry provenance.
- Re-encode or delete oversized GIF/MP4 rather than the PNGs a finding cites.
- Never prune before-evidence for a finding still marked unresolved.
- Curated media in `docs/blueprint/media/` is committed; raw `blueprint-out/` stays gitignored.

## Completion gates

1. Capture completed with actual decoded, fresh images and explicit source/coverage, including motion
   phases, production sizes, and reduced-motion (and SSR/reference where they apply).
2. Final evidence is one full matrix under one run ID, compared against the previous full matrix.
3. All sheets inspected, with image-bound findings or an explicit "no issues found".
4. Any product fix has matched after-captures, relevant passing tests, and visual re-review.
5. The report is rendered and visually checked at desktop and 390px, with numbers that agree.
6. The report includes the images/GIFs, actual findings/fixes, reproducible commands, and limits.

A skill-only request completes at gates 1–3 plus tested capture/comparison plumbing; product
changes require explicit authorization. Never claim something "improved" merely because the
skill now takes screenshots. "We captured and found candidate improvements" is the honest outcome.
