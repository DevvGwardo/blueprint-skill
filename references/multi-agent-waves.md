# Multi-agent Blueprint passes

A playbook for running a Blueprint with subagents instead of one long thread. It works for product
passes (UI, capture, report) and platform audits (findings ledger, security, deploy). The goal is
more coverage with the same evidence standard: every claim still comes from a real command or image,
and one coordinator owns the final integrated gate.

Use it when the pass has several independent areas and enough work to justify the coordination.
Small fixes, one-file features, and anything shorter than a wave's setup cost stay in one thread.

## Wave DAG

```text
Wave 1  read-only audits (parallel, no writes)
          ├─ audit A   ├─ audit B   ├─ audit C   ├─ audit D
                        ↓ findings (file:line, evidence, proposed fix)
Wave 2  disjoint-file implementation (parallel within ownership limits)
          ├─ impl 1 (owns files X)   ├─ impl 2 (owns files Y)
          └─ impl 3 launches as soon as its single dependency lands
                        ↓ commits / worktrees / branches
Wave 3  one eval agent + coordinator
          gate: build + tests + capture on the final commit
          coordinator: integrate, resolve cross-file issues, update report
```

### Wave 1 — read-only audits

- Launch 4–8 audits in parallel. Each gets one area, a read-only brief, and a required return shape:
  finding id, severity, evidence `file:line`, impact, proposed fix, effort.
- Audits may read, grep, and inspect git. They must not edit, commit, install, or run builds that
  mutate shared caches. If a check needs a run, mark it for Wave 3.
- A lane that finds nothing returns "no findings in scope" with the paths searched — silence is not
  a result.

### Wave 2 — disjoint-file implementation

- Write an **ownership manifest before launching**: task → files/directories it may touch. No two
  tasks own the same path. Shared files (`package.json`, lockfiles, generated indexes, `SKILL.md`)
  get exactly one owner, usually the coordinator.
- Put the manifest in every brief and repeat the "do not touch" list.
- Express dependencies as artifacts (a commit, a file, a report), not prose. When a task's only
  dependency lands, **launch it immediately** rather than waiting for the rest of the wave.
- Ask each implementer to run its own focused tests and return: files changed, commands run, results,
  and anything it could not finish.

### Wave 3 — gate and integration

- One **eval agent** runs the full integrated gate on the final commit: build, unit/e2e, the
  Blueprint harness, and a capture if the pass is visual. "Each branch was green" is not this gate.
- The **coordinator** merges, resolves cross-file conflicts, confirms the ownership manifest was
  respected, updates the report, and records blocked items. Only the coordinator declares the pass
  done.

## Platform-audit lane splits

### Four-lane operational split

| Lane | Scope | Typical findings |
|---|---|---|
| Branches / PRs / worktrees | stale branches, open PRs, worktree sprawl, merge conflicts, unpushed work | abandoned branches, duplicate PRs, orphan worktrees |
| CI / deploy | pipelines, failing jobs, deploy config, environment parity, release tags | red main, drifted env vars, manual deploy steps |
| Dirty tree + local gates | uncommitted changes, lint/type/test/build, hooks, generated drift | untracked source, failing pre-push, stale lockfile |
| Migrations / security / ops | DB migrations, secrets, dependency CVEs, backups, alerts, runbooks | unsafe migration, committed secret, missing alert |

### Seven-domain product/platform split

| Lane | Scope |
|---|---|
| Plans & flags | entitlements, flag defaults, gating logic, experiment leakage |
| Core | primary domain logic, state, persistence, undo/redo |
| Ecosystem | integrations, importers/exporters, third-party APIs, webhooks |
| LLM cost & caching | token spend, cache hit rate, retries, model routing, prompt size |
| UX & growth | onboarding, empty states, conversion paths, accessibility, copy |
| Comms & MCP | notifications, email, MCP servers/tools, agent-facing contracts |
| Infra & billing | deploy topology, queues, cron, quotas, invoices, usage meters |

Both splits are starting points. Keep lanes disjoint, and give every lane the same findings schema so
the ledger merges cleanly.

## Hard rules

### Dispatch ledger

Never claim agents were launched until real `taskId`s exist. Keep a ledger as you dispatch:

| # | lane | taskId | model/provider | status | attempts | notes |
|---|---|---|---|---|---|---|
| 1 | core audit | `task-…` | … | running | 1 | |
| 2 | CI audit | — | … | failed to launch | 2 | provider timeout; retried |

Log failed attempts and retries in the ledger. "I spawned 6 agents" with one task ID is a false
claim; report what actually ran.

### Parallelize reads, serialize shared resources

- Read-only audits: parallel.
- Browser captures: **one at a time**. One browser, one port, one lab server; concurrent Chromium
  instances skew perf numbers and clobber logs.
- Shared build/test caches: **one at a time**. Two Vitest/Playwright/esbuild runs sharing a cache
  directory corrupt state and produce phantom failures. Give each lane its own cache dir or queue
  the runs.
- The same applies to package installs, codegen, and anything that writes a lockfile.

### Disjoint ownership, and parallel-green ≠ integrated-green

- Enforce the ownership manifest. Overlapping edits are the main source of lost work.
- Each lane's green result only covers its slice. Run **one full integrated gate on the final
  commit** (build + tests + capture), because interfaces, imports, and generated files only meet at
  integration.
- The coordinator owns the merge commit and the final evidence run.

### Shared-tree non-interference

- When agents share one checkout, snapshot `git status --porcelain` before and after each task and
  diff the two. Unexplained entries mean interference.
- **Never** `git stash`, `git checkout -- .`, `git clean`, or reset while another agent works — those
  commands delete someone else's uncommitted work.
- For edits that must conflict (same file, generated output), use `isolation: "worktree"` and merge
  deliberately. Shell-created worktrees do not count as isolation.
- Do not let a lane "clean up" files it does not own, even if they look stray.

### Cross-model verification

- Where a second provider is available, have a different model verify the highest-severity findings
  or review the diff. Same-model self-review repeats the same blind spots.
- Record who verified what: finding id → verifying model/provider → verdict. Disagreement stays
  open, not averaged away.

### Host notes

- **T3 Code:** use `delegate_task` for cross-provider models (for example OpenCode Go / DeepSeek).
  A native subagent type on another provider's model still counts as a delegate.
- **Antigravity:** `/swarm` only accepts models from the Antigravity picker. Its board primitives
  (roles, task cards, merge policy) are Antigravity-specific — never copy them into T3 subagent
  prompts or expect T3 to honor them.
- Give every child a self-contained brief: repo path, base commit, owned files, do-not-touch list,
  acceptance checks, commands to run, and the exact return format. Children start with fresh context.

## Brief template

```text
Objective: <one outcome>
Repo / base: <path> @ <commit>
Owned files: <exact paths>
Do not touch: <paths, and "no stash/clean/reset">
Context: <links to findings, prior runs, contracts>
Acceptance: <commands + expected result>
Return: files changed, commands run, pass/fail, blockers, evidence paths
```

## Integration checklist

1. Ledger shows every launched task and its real id.
2. Ownership manifest respected; `git status --porcelain` diff explained.
3. One integrated gate on the final commit: build, tests, harness, capture.
4. Report cites the final run only; no mixed-run evidence.
5. Blocked items are listed as blocked, not silently dropped.
6. Cross-model verification recorded for top findings where available.
