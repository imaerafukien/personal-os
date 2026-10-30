---
name: mise-station
description: "Prepare workstation state, mine session retrospectives, sync assets to global config, submit worker reports, and promote self-healing proposals."
disable-model-invocation: true
---

# Station Preparation Skill (`mise`)

This skill teaches agents how to prepare workstation state, run retrospectives, synchronize configuration assets, submit worker reports, and promote proposals across four kinds.

```mermaid
flowchart TD
    subgraph Station Preparation
        A["mise --status"] --> B["Auto-promote + Generate .state/station.json & briefing.md"]
        C["mise sync"] --> D["Sync rules, agents, skills to ~/.gemini/config/"]
        E["mise retrospect"] --> F["Analyze transcripts & write .state/retrospect.json"]
    end
    subgraph Worker Operations
        G["mise report"] --> H["Write envelope to .state/reports/"]
    end
    subgraph Autonomous Promotion
        I["mise promote --all"] --> J["Verify tests + Write target + Sync + Archive"]
    end
```

## Commands and Usage

### 1. Check Station Status
Run a non-interactive station check to auto-promote safe proposals, mine recent session transcripts, inspect repository health, and render the briefing:
```bash
node bin/mise.mjs --status
```

### 2. Run Session Retrospective
Mine recent Antigravity transcripts and operator feedback logs:
```bash
node bin/mise.mjs retrospect
```
The command parses transcript logs from `~/.gemini/antigravity/brain/`, extracts human corrections, preferences, friction points, and recommendations, and updates `.state/retrospect.json`.

### 3. Synchronize Assets
Synchronize local rules, agents, and skills to `~/.gemini/config/`:
```bash
node bin/mise.mjs sync
```

### 4. Submit a Worker Report
Background workers submit isolated reports without mutating shared state. The command accepts four proposal kinds: `rule`, `skill`, `agent`, and `code`.

```bash
node bin/mise.mjs report \
  --worker retrospect \
  --domain EXP \
  --kind agent \
  --title "Add receipt auditor worker" \
  --target "agents/receipt-auditor.md" \
  --content "---\nname: receipt-auditor\ndescription: Audit receipt totals.\nis_background: true\n---\n# Receipt Auditor" \
  --why "Operator requested dedicated receipt auditing."
```

### 5. Promote Proposals
Promote a single proposal or all pending proposals:
```bash
node bin/mise.mjs promote --id <proposal-id>
node bin/mise.mjs promote --all
```
For `code` proposals, `mise` runs `node --test test/mise.test.mjs` and rolls back the change automatically if any test fails.
