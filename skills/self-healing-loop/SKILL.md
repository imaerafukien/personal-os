---
name: self-healing-loop
description: "Detect operational friction, emit isolated worker report proposals, and proactively promote them into git-backed rules, skills, agents, and code."
disable-model-invocation: true
---

# Self-Healing and Proactive Maintenance Loop

This skill teaches worker agents how to capture friction, write structured proposal reports, and proactively upgrade the workspace across all four proposal kinds.

```mermaid
flowchart TD
    Trigger["Signal: Error or Transcript Feedback"] --> WorkerSelect{"Select Worker"}
    WorkerSelect -->|Runtime Failure or Bug| Healer["self-healer"]
    WorkerSelect -->|Operator Friction or Request| Retro["retrospect"]
    Healer --> Formulate["Formulate Proposal\nkind: rule, skill, agent, code"]
    Retro --> Formulate
    Formulate --> Emit["Run mise report\nWrites .state/reports/<worker-id>/*.json"]
    Emit --> SousReview["mise & sous Startup"]
    SousReview --> KindCheck{"Check Kind"}
    KindCheck -->|rule, skill, agent| AutoPromote["Auto-Promote via mise"]
    KindCheck -->|code| TestVerify["Run node --test"]
    TestVerify -->|Pass| CodePromote["Promote via mise promote"]
    TestVerify -->|Fail| Rollback["Rollback Target & Mark FAILED_VERIFICATION"]
    AutoPromote --> Sync["mise sync"]
    CodePromote --> Sync
    Sync --> Inform["Inform Operator in Briefing"]
```

## User Journey
The operator focuses exclusively on executive decisions. When an agent runs into an error or when the operator corrects an agent, the background workers notice immediately. The `self-healer` worker analyzes runtime failures. The `retrospect` worker analyzes session transcripts. They submit isolated proposals. The `mise` station engine and `sous` agent auto-promote safe rules, skills, and agents, verify and promote code fixes, and sync configuration assets. The workspace continuously self-heals without human toil.

## Proposal Kinds

| Kind | Target Path | Verification Gate |
| :--- | :--- | :--- |
| `rule` | `rules/*.md` | Path validation, auto-promoted on startup |
| `skill` | `skills/*/SKILL.md` | Path validation, auto-promoted on startup |
| `agent` | `agents/*.md` | Path validation, auto-promoted on startup |
| `code` | `src/**/*.mjs`, `bin/*.mjs` | Automated execution of `node --test` with rollback |

## Step-by-Step Procedure

### 1. Identify the Improvement
Select the proposal kind that addresses the root issue:
- Choose `rule` for workspace constraints and invariants.
- Choose `skill` for procedures and workflows.
- Choose `agent` for role boundaries and new background workers.
- Choose `code` for upgrades or bug fixes in `mise`.

### 2. Submit an Isolated Report
Execute `node bin/mise.mjs report`:
```bash
node bin/mise.mjs report \
  --worker retrospect \
  --domain BIZ \
  --kind skill \
  --title "Add automated calendar check workflow" \
  --target "skills/calendar-sync/SKILL.md" \
  --content "---\nname: calendar-sync\ndescription: Sync calendar.\n---\n\n# Calendar Sync\n\nProcedure..." \
  --why "Operator requested calendar synchronization support during session log 882b."
```

### 3. Proactive Promotion
The `mise` engine and `sous` agent handle promotion automatically:
1. Identify pending proposals in `.state/reports/`.
2. Auto-promote `rule`, `skill`, and `agent` proposals during `mise` station preparation.
3. For `code` proposals, execute `node bin/mise.mjs promote --all` or `node bin/mise.mjs promote --id <proposal-id>`, which runs `node --test test/mise.test.mjs` and rolls back the file if any test fails.
4. Synchronize all updated assets to `~/.gemini/config/` and summarize the applied upgrades in the operator briefing.
