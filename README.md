# Personal OS (`mise` + `sous`)

A git-backed multi-agent Chief of Staff, 6-stage delivery pipeline, and self-healing engineering orchestrator built with zero-dependency Node.js ESM and integrated with **Linear**, **GitHub**, **Chrome DevTools**, and **Antigravity**.

> **Live proof of work:** This orchestrator drives day-to-day feature delivery, automated visual PR verification, and architectural maintenance on [`imaerafukien/expense-tracker`](https://github.com/imaerafukien/expense-tracker).

```mermaid
flowchart TD
    Operator(["Operator"]) --> MiseCLI["mise CLI (bin/mise.mjs)"]
    MiseCLI --> Sync["SHA-256 Asset Sync\nagents / skills / rules -> ~/.gemini/config/"]
    MiseCLI --> Collectors["State Collectors\nGit + GitHub + Linear + Transcripts"]
    Collectors --> Snapshot["Snapshot Engine\n.state/station.json & briefing.md"]
    Snapshot --> Sous["sous (Chief of Staff)\nInteractive Session"]

    Sous --> Funnel["6-Stage Research Funnel\n(mise dispatch / mise pipeline)"]
    Funnel --> S1["1. context-enricher\n(gemini-4-neon-low)"]
    S1 --> S2["2. spec-architect\n(gemini-4-neon-high)"]
    S2 --> S3["3. flash-implementer\n(gemini-4-neon-low · TDD)"]
    S3 --> S4["4. outcome-reviewer\n(gemini-4-neon-high)"]
    S4 --> S5["5. app-verifier\n(Chrome DevTools + DB Proof)"]
    S5 --> Proof["mise publish-proof\nPR Screenshot Gallery"]
    Proof --> S6["6. neon-high-implementer\n(Release & Merge)"]

    Sous --> Ops["Self-Healing & Maintenance\nretrospect · self-healer · maintainer"]
    Ops --> Promote["mise report -> mise promote\nGraduate Lessons into Rules & Skills"]
```

---

## Key Capabilities

- **6-Stage Research Funnel (`mise pipeline` + `mise dispatch`):** Structured progression from broad context scoping → technical spec → TDD implementation → multi-axis outcome review → live browser/DB verification → progressive release, with explicit human approval gates.
- **Automated Visual PR Proof (`mise publish-proof`):** An isolated verifier agent (`app-verifier`) boots the live app in Chrome DevTools across desktop and mobile (`390x844`) viewports, checks zero console errors and persisted database state, and publishes screenshot proof galleries directly onto GitHub PRs before human review.
- **Pinned Workers & Quota-Aware Model Routing (`mise models` + `mise agents`):** 15 built-in + custom domain specialists with strict Gemini 4 Neon model/reasoning-effort pins (`gemini-4-neon-high`, `gemini-4-neon-medium`, `gemini-4-neon-low`), live quota probing, cooldown fallbacks, and warm session resumption (`--resume`) with stale-context guards.
- **Protected Policy Lock & Decision Ledger (`mise policy` + `mise decisions`):** Prevents silent drift in agent definitions, model pools, or tool permissions by requiring sealed operator decision IDs before approving `config/policy-lock.json` diffs.
- **Self-Healing Retrospective & Lesson Graduation (`mise retrospect` / `promote` / `graduate`):** Mines agent session transcripts for friction and recurring mistakes, turning them into isolated proposals that promote into git-tracked rules, skills, and domain lessons (`lessons/`).
- **Codebase Maintainability Auditing (`mise maintain`):** Audits semantic `@purpose` docstrings, deep-module boundaries, `[ARCH-SUNSET]` active legacy branch thresholds (`>= 3`), and Schema Migration §8 legacy test `undefined` assertions across managed repositories.

---

## Agent Roster (15 Built-in Workers + Custom Specialists)

| Worker | Role / Stage | Default Model Pin |
| :--- | :--- | :--- |
| `sous` | Interactive Chief of Staff, orchestrator & Browser Subagent coordinator | `gemini-4-neon-high` |
| `context-enricher` | Stage 1 — Broad context scoping, codebase & docs research | `gemini-4-neon-low` |
| `spec-architect` | Stage 2 — Proposal enrichment & implementation-ready specs | `gemini-4-neon-high` |
| `flash-implementer` | Stage 3 — Narrow spec implementation with TDD & upward bounce | `gemini-4-neon-low` |
| `outcome-reviewer` | Stage 4 — Fresh-eyes multi-axis code & outcome review | `gemini-4-neon-high` |
| `app-verifier` | Stage 5 — Live Chrome DevTools UI + Firestore/backend verification | `gemini-4-neon-low` |
| `neon-high-implementer` | Stage 6 — Complex features, OS upgrades & progressive release | `gemini-4-neon-high` |
| `neon-medium-implementer` | Dedicated strict-pinned balanced sweet-spot implementer | `gemini-4-neon-medium` |
| `neon-high-researcher` | Dedicated strict-pinned deep frontier researcher & architecture teardowns | `gemini-4-neon-high` |
| `neon-low-implementer` | Dedicated strict-pinned fast implementer | `gemini-4-neon-low` |
| `neon-low-researcher` | Dedicated strict-pinned fast researcher | `gemini-4-neon-low` |
| `maintainer` | Deep-module architecture & anti-spaghetti auditor | `claude-opus-5-5-medium` (fallback `gemini-4-neon-high`) |
| `flash-scanner` | Repository triage, backlog hygiene & receipt scanning | `gemini-4-neon-low` |
| `self-healer` | Enforcement-first post-mortems, runtime failure audits & guardrail proposals | `gemini-4-neon-high` |
| `retrospect` | Session transcript mining & OS evolution proposals | `gemini-4-neon-low` |
| `game-dev-worker` *(Custom)* | Godot 4.7 & Blender MCP Game Dev Implementer (`GAME` / Yrelica) | `gemini-4-neon-medium` |

---

## Managed Domains

Managed via a frozen registry in [`src/domain/registry.mjs`](./src/domain/registry.mjs) and synced with Linear team `AGE`:

| Domain | ID | Linear Project | Repository | Primary Focus |
| :--- | :--- | :--- | :--- | :--- |
| Expense Tracker | `EXP` | `P-AGE-1` | [`imaerafukien/expense-tracker`](https://github.com/imaerafukien/expense-tracker) | Production finance PWA, dual-ledger accounting, MCP copilot |
| Game Development | `GAME` | `P-AGE-2` | `yrelica` | Rhythm combat prototype, feel lab, look-dev tooling |
| Career | `JOB` | `P-AGE-3` | Career workspace | Portfolio, applications, career workflows |
| Business | `BIZ` | `P-AGE-4` | Business workspace | Commercial strategy, roadmaps, validation |

---

## CLI Command Reference (`bin/mise.mjs`)

| Command | Purpose |
| :--- | :--- |
| `node bin/mise.mjs` | Sync assets, collect Git/GitHub/Linear/transcript state, render `.state/briefing.md`, and launch `sous` |
| `node bin/mise.mjs --status` | Deterministic station inspection without launching an interactive session |
| `node bin/mise.mjs sync` | Idempotent SHA-256 sync of `agents/`, `skills/`, and `rules/` to `~/.gemini/config/` |
| `node bin/mise.mjs dispatch --worker <id> --intent "..." --prompt "..."` | Dispatch a background worker with enforced model/effort pin, intent logging, and optional `--resume` |
| `node bin/mise.mjs job --id <jobId> [--verdict PASS\|FAIL]` | Inspect dispatched jobs or record verification verdicts |
| `node bin/mise.mjs pipeline ...` | Track and advance tickets across the 6-stage Research Funnel |
| `node bin/mise.mjs publish-proof ...` | Publish Stage 5 verification screenshots to a PR proof branch and comment gallery |
| `node bin/mise.mjs models` | Inspect worker model resolution, live quota pools, fallback chains, and cooldowns |
| `node bin/mise.mjs agents check` | Validate all built-in and custom agent definitions against registry & tool policies |
| `node bin/mise.mjs policy check \| approve` | Detect drift against `config/policy-lock.json` or approve changes with a sealed `--decision <id>` |
| `node bin/mise.mjs decisions` | Inspect immutable operator decision records in `.state/decisions/` |
| `node bin/mise.mjs maintain --domain <ID> --json` | Audit repository maintainability, module size budgets, and docstring coverage |
| `node bin/mise.mjs retrospect` / `dream` | Mine recent session transcripts for friction patterns and replay-based improvements |
| `node bin/mise.mjs report` / `promote` / `graduate` | Submit isolated worker proposals, promote approved upgrades, and graduate domain lessons |
| `node bin/mise.mjs onboard` | Discover and register a repository's standards and domain metadata |

---

## Testing & Verification

Zero external npm runtime dependencies — runs directly on Node.js native test runner:

```bash
node --test test/mise.test.mjs
```

Currently verified at **135 passing tests across 30 suites** covering asset sync, snapshot reduction, model routing & quota cooldowns, worker registry enforcement, policy-lock & decision-ID verification, proof publishing, Stage 6 bug post-mortem triggers, and maintainability governance scanners (`[ARCH-SUNSET]` & Schema Migration §8).

---

## Directory Structure

```text
personal-os/
├── AGENTS.md                  # Workspace governance and kitchen architecture
├── README.md                  # System overview, roster, and CLI reference
├── bin/
│   └── mise.mjs               # Zero-dependency CLI entry point
├── agents/                    # 15 pinned specialist agent definitions
├── skills/                    # 15 domain, funnel, and engineering workflow skills
├── rules/                     # 6 governance, routing, and hygiene rules
├── lessons/                   # Active and graduated domain lessons (EXP, GAME)
├── config/
│   └── policy-lock.json       # Sealed policy lock guarding models, tools & agents
├── docs/
│   └── architecture.md        # Architecture and deep-module design notes
├── src/
│   ├── domain/                # Frozen domain, stage, and worker registries
│   ├── collectors/            # Git, GitHub, Linear, report & transcript collectors
│   ├── engine/                # Dispatch, model resolver, policy lock, pipeline, proof publisher
│   └── sync/                  # SHA-256 asset syncer and proposal promoter
├── test/
│   └── mise.test.mjs          # 135-test / 30-suite verification suite
└── .state/                    # Gitignored runtime state (snapshots, briefings, jobs, decisions)
```
