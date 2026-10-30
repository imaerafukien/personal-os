# Architecture Rationale: Personal OS (`mise` + `sous`)

## Problem

A developer managing personal projects (`EXP` Expense Tracker, `GAME` Game Dev, `JOB` Career, `BIZ` Business) across Windows PowerShell and Git Bash faces context fragmentation between GitHub repositories (`imaerafukien/expense-tracker`, `imaerafukien/personal-os`), Linear issues (`agentic-akaera`, team `AGE`), and global Antigravity configurations (`~/.gemini/config/`). Background worker agents also need a way to propose new rules and skills when they encounter bugs or drift, without mutating shared files concurrently.

## Usage (caller's view)

```powershell
# Full station prep: syncs assets to ~/.gemini/config/, collects Git + GitHub + Linear + worker reports, writes snapshot, launches sous
mise

# Deterministic status check (prints station briefing and exits 0 without launching agy)
mise --status
mise --dry-run

# Standalone idempotent asset sync from personal-os repo to ~/.gemini/config/
mise sync

# Submit an isolated worker self-healing proposal
mise report --worker flash-scanner --domain EXP --kind rule --title "Guard currency rounding" --target rules/currency-rounding.md --content "# Currency Rule..." --why "Observed cent drift in split bills"

# Promote a pending proposal into git-tracked rules/skills (creates branch, commits, opens GitHub PR, archives report)
mise promote --id <proposal-id>
```

```javascript
import {
  DOMAIN_REGISTRY,
  syncAssetsToGlobal,
  buildStationSnapshot,
  renderBriefingMarkdown,
  writeWorkerReport,
  promoteProposal,
} from './src/index.mjs';

const sync = await syncAssetsToGlobal();
const snapshot = await buildStationSnapshot();
const briefing = renderBriefingMarkdown(snapshot);
```

## Shape

```mermaid
flowchart LR
    CLI["bin/mise.mjs"] --> Sync["src/sync/asset-syncer.mjs\n(SHA-256 idempotent projection)"]
    CLI --> Collect["src/collectors/\n(git, gh, linear, reports)"]
    Collect --> Reduce["src/engine/snapshot.mjs\n(Pure reduceStationSnapshot & renderBriefingMarkdown)"]
    Reduce --> State[".state/station.json & .state/briefing.md"]
    CLI --> Promote["src/sync/promoter.mjs\n(Branch + Commit + PR + Archive)"]
    State --> Sous["agy --agent sous -i <briefing>"]
```

- **Data structures first** (`per principle-model-the-domain` and `per principle-type-system-discipline`): `DOMAIN_REGISTRY` is a frozen lookup table keyed by `DomainId` (`EXP`, `GAME`, `JOB`, `BIZ`), binding each domain to its Linear project ID (`P-AGE-1`..`P-AGE-4`), GitHub repo coordinates, local checkout path, and default model tier (`pro` vs `flash`).
- **Interface depth** (`per principle-laziness-protocol` and `per principle-minimize-reader-load`): Six pure/functional entrypoints exported from `src/index.mjs` replace the 9 stateful wrapper classes considered in Candidate 2.
- **State separation** (`per principle-separate-before-serializing-shared-state`): Workers never write to a shared file. Each worker writes isolated JSON envelopes to `.state/reports/<worker-id>/<report-id>.json`.
- **Idempotency** (`per principle-make-operations-idempotent`): `syncAssetsToGlobal` hashes source and destination files with SHA-256 and writes via atomic temp-file rename only when digests differ. `promoteProposal` moves promoted report files to `.state/archive/<worker-id>/<report-id>.json` so repeat runs do not re-apply them.
- **Boundary discipline** (`per principle-boundary-discipline`): Subprocess execution (`git`, `gh`) and filesystem reads live strictly in `src/collectors/` and `src/sync/`. `reduceStationSnapshot` and `renderBriefingMarkdown` in `src/engine/snapshot.mjs` are pure functions with zero I/O.

## Synthesis decision

- **Base**: Candidate 1 (`pro`, scored `24.5 / 25` by the `flash` cross-judge). Selected for its functional core, zero class-wrapper ceremony, stateless SHA-256 file projection, and per-worker report directory isolation.
- **Grafts from Candidate 2 (`flash`)**:
  1. Added `linearProjectId` (`P-AGE-1`..`P-AGE-4`), `defaultModelTier`, and `requiredSkills` directly to each `DOMAIN_REGISTRY` record.
  2. Added the standalone `mise sync` subcommand and `--id <proposal-id>` flag on `mise promote`.
  3. Added report archival (`.state/archive/<worker-id>/<report-id>.json`) upon promotion.
- **Rejected**: Candidate 2's 9-class hierarchy and mutable `.gemini/sync-manifest.json` file, which introduced split state ownership.

## Tradeoffs accepted

- We accept spawning `gh` and `git` subprocesses at the collector boundary in exchange for zero npm runtime dependencies and automatic reuse of existing OS keyring authentication.
- We accept content-hash file projection into `~/.gemini/config/` instead of OS symlinks in exchange for working on Windows without elevated Developer Mode privileges.

## Alternatives considered

- **Object-oriented collector/compiler classes with a sync manifest file (Candidate 2)**: Lost (`15.0 / 25`) because shallow classes add reader load without hiding complexity, and a separate manifest file can drift from the actual files in `~/.gemini/config/`.
- **Single shared `reports.json` file with lockfiles**: Lost because concurrent worker subagents would contend on write locks and leave stale locks on crash.

## Open questions and risks

- When running offline or when `gh` cannot reach GitHub, should `collectGitHubStatus` fail the station build or degrade gracefully with an `offline` status badge in the briefing? Resolved in design: degrade gracefully with a recorded error field so local git and report work continues uninterrupted.

## Next implementation step

Build the domain registry (`src/domain/registry.mjs`), idempotent asset syncer (`src/sync/asset-syncer.mjs`), collectors (`src/collectors/`), pure snapshot reducer (`src/engine/snapshot.mjs`), CLI (`bin/mise.mjs`), declarative agents/skills, and verification test suite (`test/mise.test.mjs`).
