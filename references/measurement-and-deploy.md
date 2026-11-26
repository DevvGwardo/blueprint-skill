# Measurement integrity, OS parity, and deploy evidence

Use this when a Blueprint reports numbers, verdicts, or a live deployment. The standard is the same
as for screenshots: every claim points at a command, a run, or a served byte that someone can repeat.

## Provenance and SHA binding

Attach provenance to every report and evidence run:

```json
{
  "commit": "a1b2c3d",
  "branch": "feat/checkout",
  "dirty": true,
  "os": "Windows 11 26100 / WSL2 Ubuntu 24.04",
  "node": "22.14.0"
}
```

- A rebase, amend, or squash creates a new commit. Prior evidence no longer binds to `HEAD`, so
  re-run the gate and say so. Never carry a green result across a rewritten history.
- If the tree is dirty, record that too (and ideally a digest of `git diff`). "Passing with
  uncommitted changes" is weaker evidence than a clean-commit pass; label it.
- One report, one provenance block. Merging numbers from two commits into one table is a false
  claim even when both passes were green.

## Three-state verdicts: pass | fail | blocked

Never collapse everything into two states. A CI timeout, an expired token, or a missing credential is
**blocked**, not failed and not passed.

| Evidence source | Can conclude | Cannot conclude |
|---|---|---|
| Local gate (build/test on this machine) | this checkout builds/tests here | CI or other-OS behaviour |
| Local Docker CI (same image as CI) | close approximation of CI | remote cache, secrets, runner differences |
| Commit with `[skip ci]` | nothing about remote CI | pass or fail |
| Remote CI | authoritative for that commit and workflow | local dev machine parity |

Rules:

- A check whose precondition failed (no token, no network, no browser) is `blocked` with the reason.
- A timeout is `blocked` unless a re-run shows a real failure; never infer failure from a timeout.
- Report counts as `x pass / y fail / z blocked`, and never claim "all green" while `z > 0`.
- A skipped workflow is not a pass. `[skip ci]` means "no remote signal".

## Baseline-diff before attribution

Before blaming a change for failures, measure the clean baseline:

```sh
git worktree add ../repo-baseline HEAD
cd ../repo-baseline && <same build/test command>
```

Compare the failure sets:

- `N dirty-only failures` — caused by uncommitted work (or by the change under review).
- `N baseline-only failures` — pre-existing or flaky; not attributable to this change.
- `N shared failures` — pre-existing; record them separately.

Attribute only the delta. A report that lists 12 failures without saying 9 exist on clean `HEAD`
overstates the damage. Do not use `git stash` on a shared tree to get a clean baseline; use a
worktree.

## Comparator polarity self-test

A comparator with the wrong direction silently reports "0 regressions". Before trusting it, feed it
two known values:

- one **known-worse** metric (e.g. latency 320ms where lower is better),
- one **known-better** metric (e.g. coverage 91% where higher is better).

Assert the comparator flags the worse one and passes the better one. If it doesn't, the direction is
wrong — fix the comparator, not the threshold. Run this once per metric family, and again after any
comparator change.

Record the polarity (`lower-is-better` / `higher-is-better`) next to each metric.

## Units and multiplier transparency

Every number names its **source** and **unit**:

```text
p95 API latency: 214 ms   (source: k6 run 2026-11-24, 500 VUs)
bundle size:     187.4 kB (source: vite build, gzip, dist/assets/index-*.js)
LLM spend:       $3.12    (source: provider ledger, 1,204 requests)
```

- When two systems report the same quantity differently (a meter vs a ledger, provider tokens vs
  billed tokens), show both **side by side** with their multipliers. Don't silently pick one.
- State the formula for any derived metric, e.g. `cost = input_tokens*rate_in + output_tokens*rate_out`
  or `cache_hit_rate = hits / (hits + misses)`.
- A percentage needs its denominator. "99% cached" means nothing without "of 1,204 requests".
- Prefer the raw measured value over a rounded headline; keep precision consistent with the tool.

## Gate-execution proof

A gate is only proven if it actually executes and can fail:

- Capture probe output (HTTP status and a body snippet) showing the gate hit the real target, not a
  mock.
- **Remove or break the fixture and confirm the gate turns red.** A gate that stays green when its
  subject disappears is decorative.
- Include the command and the observed output in the report, not just "gate passed".
- For visual gates, cite image IDs and hashes; for behavioural gates, cite the check name and detail.

## Red triage

Classify every red result before fixing or dismissing it:

| Class | Test | Action |
|---|---|---|
| Product bug | reproduces on a clean run, fails deterministically | fix the product, add a regression check |
| Stale assertion | product behaviour changed intentionally; assertion encodes the old contract | update the test and note the contract change |
| Runner-load flake | passes standalone, fails only under parallel/loaded runs | re-run alone, widen timeout or isolate; mark as flake with evidence |

Evidence for a flake is a standalone re-run (ideally 3×), not a hunch. Re-running until green and
calling it fixed is not triage.

## Windows vs WSL/POSIX parity

Repos tested on POSIX often fail on Windows for environmental reasons. Separate those from real bugs:

- **Use a WSL/Linux mirror** for repos with POSIX-tested scripts (`#!/usr/bin/env bash`, `python3`,
  `rsync`, path assumptions). Run the same command there before declaring a Windows-only failure.
- **Normalize separators** in route/budget checks: `C:\repo\a.ts` and `/repo/a.ts` are the same file.
  Normalize `\` → `/` (or use `path.posix`) before comparing.
- **WinNAT dynamic port collisions**: Windows may reserve a range that swallows a fixed port
  (for example 55432). Check the excluded ranges and move the service rather than retrying:

  ```powershell
  netsh interface ipv4 show excludedportrange protocol=tcp
  ```

  Prefer a port outside the reserved ranges, or reserve it explicitly.
- **Verify hardware assumptions**: GPU/VRAM for local models, DPI/scaling for native window
  captures, available RAM for Docker. A check that assumes a discrete GPU must report `blocked` on a
  machine without one, not `fail`.
- Record which OS actually produced each result. "Tests pass" without an OS is half a fact.

## Layer-attributed deploy and domain verification

Verify each layer in order. Stop at the first failure and record which layer it was — "the site is
down" is not a finding.

```sh
dig +short example.com A              # apex A record
dig +short www.example.com CNAME      # www target
dig +short api.example.com CNAME      # subdomain target
curl -sSI https://example.com         # status + headers
curl -sS  https://example.com/version.json
```

```powershell
Resolve-DnsName example.com -Type A
Resolve-DnsName www.example.com -Type CNAME
curl.exe -sSI https://example.com
```

| Layer | Check | Pass looks like |
|---|---|---|
| DNS | apex `A`, subdomain `CNAME`, `www` present and pointing at the platform | expected targets, no NXDOMAIN |
| TLS | certificate valid, correct hostname, not expired | `openssl s_client` / browser shows valid chain |
| HTTP | status code and a body snippet | `200`, expected HTML/JSON |
| Platform headers | `X-Vercel-Error`, `x-matched-path`, CDN headers | no `DEPLOYMENT_DISABLED` or error header |
| Deployment state | deployment ID/state in the platform API or dashboard | `READY`, matching the tested commit |
| Ownership | domain/DNS zone owned by the expected account | zone and project in the right account |
| Served bytes | `/version.json`, chunk filenames/symbols, service worker cache | matches the built commit, no stale SW |

Notes that cost real time:

- **Verification TXT records live at the apex**, even when verifying a subdomain. Add the TXT at the
  zone root; a TXT on the subdomain is ignored by most providers.
- A `200` from a cached edge can hide a broken deployment. Check a cache-busted URL or a
  commit-stamped asset (`/version.json`, hashed chunk).
- A stale service worker serves old bytes after a successful deploy. Confirm the new chunk symbols
  appear, or force an SW update and re-check.

### Post-deploy collateral audit

After deploying, check what the deploy or its scripts touched:

```sh
git status --porcelain          # stray .gitignore / .env.local mutations
git diff -- .env.local .gitignore
```

- A deploy script that rewrites `.gitignore` or creates `.env.local` is a finding; revert and fix
  the script.
- Check the platform for stray projects/deployments created during setup, and remove them.
- Confirm the deployed commit matches the tested commit; record the deployment ID next to the SHA.

## Completion gates

1. Provenance block present, with commit/branch/dirty/OS/node.
2. Verdicts are three-state; blocked items are visible and counted.
3. Failures attributed against a clean baseline, with the delta stated.
4. Comparator polarity self-tested; every number has a source and unit.
5. Gates show probe output and fail when the fixture is removed.
6. Red results classified as bug / stale assertion / flake with evidence.
7. OS parity stated; Windows-only failures checked against WSL before being called bugs.
8. Deploy evidence covers DNS → TLS → HTTP → platform state → served bytes, plus the collateral audit.
