---
name: mise-station
description: "Prepare workstation state, sync assets to global config, submit worker reports, and promote self-healing proposals."
disable-model-invocation: true
---

# Station Preparation Skill (`mise`)

This skill teaches agents how to prepare workstation state, synchronize configuration assets, submit worker reports, and promote self-healing proposals.

```mermaid
flowchart TD
    subgraph Preparation ["Station Prep"]
        A["mise --status"] --> B["Read Briefing stdout"]
        C["mise sync"] --> D["Sync rules, agents, skills to ~/.gemini/config/"]
    end
    subgraph Execution ["Worker Reporting"]
        E["mise report"] --> F["Write isolated envelope in .state/reports/"]
    end
    subgraph Promotion ["Governance"]
        G["mise promote --id"] --> H["Write Asset + Archive Report + Optional PR"]
    end
```

## Commands and Usage

### 1. Check Station Status
Run a non-interactive station check to view repository health, open pull requests, and Linear issues:
```bash
node bin/mise.mjs --status
```
The command builds the station snapshot, writes `.state/station.json` and `.state/briefing.md`, prints the briefing to standard output, and exits with code 0.

### 2. Synchronize Assets
Synchronize local rules, agents, and skills to `~/.gemini/config/`:
```bash
node bin/mise.mjs sync
```
The syncer compares SHA-256 hashes of source and destination files. It writes updates through atomic temporary file renames.

### 3. Submit a Worker Report
Background workers submit isolated reports without mutating shared state:
```bash
node bin/mise.mjs report \
  --worker pro-coder \
  --domain EXP \
  --kind rule \
  --title "Guard currency rounding" \
  --target "rules/currency-rounding.md" \
  --content "# Currency Rule" \
  --why "Satisfies precision invariant for AGE-6."
```
The report saves to `.state/reports/<worker-id>/<report-id>.json`.

### 4. Promote a Proposal
Promote an approved self-healing proposal into git-backed assets:
```bash
node bin/mise.mjs promote --id <proposal-id>
```
The promotion workflow writes the proposal content to the specified target path and moves the report to `.state/archive/`.
