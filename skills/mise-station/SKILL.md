---
name: mise-station
description: "Prepare workstation state, mine session retrospectives, sync assets to global config, submit worker reports, and promote self-healing proposals."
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

### 6. Session Closeout Protocol (End-of-Day Wrap-Up)
When wrapping up an interactive session, run the 5-step closeout sequence so the workstation starts clean and warm next session:
1. **Task & Job Teardown**: Verify no unintended orphaned background tasks remain (`manage_task({ Action: 'list' })`) and record final job verdicts (`node bin/mise.mjs job --id <jobId> --verdict PASS`).
2. **Graduations & Retrospectives**: Graduate newly codified domain lessons (`node bin/mise.mjs graduate ...`), mine the session transcript (`node bin/mise.mjs retrospect`), and promote any pending proposals (`node bin/mise.mjs promote --all`).
3. **Sync & Test**: Run `node bin/mise.mjs sync` and `node --test test/mise.test.mjs`.
4. **Handoff & Pre-Warm**: Update `.state/handoff.md` with session accomplishments and next-session notes, then run `node bin/mise.mjs --status` to refresh `.state/station.json` and `.state/briefing.md`.
5. **Git Cleanliness**: Commit and push all changes in `personal-os` to `origin/main` and confirm `git status --short` is empty across `personal-os` and domain repositories.

### 7. Dispatch with Intent (`mise dispatch`)
Never prefer UI `invoke_subagent` for delegated work. Always dispatch registered workers through `mise dispatch` with explicit `--intent` and deliberate model/effort selection (and use `--resume <jobId>` to continue warm worker conversations):
```bash
node bin/mise.mjs dispatch \
  --worker hydrogen-xhigh-implementer \
  --intent "Tactile combat prototyping requires hydrogen xhigh thinking effort" \
  --cwd "C:/path/to/repo" \
  --prompt "Implement narrow Stage 3 spec..."
```
