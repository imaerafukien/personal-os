# Personal OS Governance Standards

These standards govern repository changes, branch conventions, model tiering, and agent state isolation across `personal-os`.

## 1. Linear-First Branch Naming
All feature, bug fix, and documentation branches must map to an active Linear ticket in team `AGE` (`agentic-akaera`).

Format:
`marvenpmanzano/age-<ticket_number>-<slug>`

Examples:
- `marvenpmanzano/age-6-expense-mobile-pwa`
- `marvenpmanzano/age-8-vertical-slice-gdd`
- `marvenpmanzano/age-9-cv-format-refresh`

Never commit directly to `main`. Never create unlinked branches.

---

## 2. Model-Tier Pinning
Match the model tier to the task complexity. Never inflate model tiers for routine scans.

### Pro Tier (`pro`)
Use for tasks requiring deep reasoning, structural design, and multi-file coherence:
- Domain modeling and architectural RFCs.
- Feature coding and test suite authoring (`pro-coder`).
- Mathematical simulations and game engine mechanics.
- Career strategy and business venture documentation.

### Flash Tier (`flash`)
Use for high-speed, bounded tasks:
- Git status sweeps and GitHub pull request checks (`flash-scanner`).
- Receipt text validation and data hygiene.
- Linear backlog categorization.
- Failure audits and rule proposal generation (`self-healer`).

---

## 3. Isolated Worker State
Concurrent agents must never write to shared mutable files.

```mermaid
flowchart LR
    WorkerA["Worker A"] --> FileA[".state/reports/worker-a/rep-1.json"]
    WorkerB["Worker B"] --> FileB[".state/reports/worker-b/rep-2.json"]
    FileA --> Promoter["mise promote"]
    FileB --> Promoter
    Promoter --> Target["rules/ or skills/"]
    Promoter --> Archive[".state/archive/"]
```

1. Workers write reports strictly to:
   `.state/reports/<worker-id>/<report-id>.json`
2. Workers never modify `.state/station.json` or `.state/briefing.md` directly.
3. Only the `mise` command modifies shared station state.

---

## 4. Self-Healing Promotion Gate
No worker may write directly to global configuration directories (`~/.gemini/config/`) or committed project rule directories.

To promote a proposal:
1. Worker submits a report via `mise report`.
2. `sous` presents the proposal to the operator.
3. Operator gives explicit approval.
4. `mise promote --id <proposal-id>` writes the target file, archives the report to `.state/archive/`, and supports branching and PR creation.
