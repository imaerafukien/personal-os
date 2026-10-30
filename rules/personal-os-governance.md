# Personal OS Governance Standards

These standards govern repository changes, branch conventions, model tiering, proactive maintenance, and agent state isolation across `personal-os`.

## 1. Executive Operator Model
The human operator is the Executive. The operator directs business and technical goals, reviews major project milestones, and sets priorities across domains. The operator does not maintain `personal-os`.

The `sous` Chief of Staff is the Proactive Maintainer of `personal-os`. The `sous` agent diagnoses friction, reviews worker proposals, promotes verified changes, and keeps workspace tools healthy.

---

## 2. Linear-First Branch Naming
All feature, bug fix, and documentation branches must map to an active Linear ticket in team `AGE` for agentic-akaera.

Format:
`marvenpmanzano/age-<ticket_number>-<slug>`

Examples:
- `marvenpmanzano/age-6-expense-mobile-pwa`
- `marvenpmanzano/age-8-vertical-slice-gdd`
- `marvenpmanzano/age-9-cv-format-refresh`

Never commit directly to `main`. Never create unlinked branches.

---

## 3. Model-Tier Pinning
Match the model tier to the task complexity. Never inflate model tiers for routine scans.

### Pro Tier (`pro`)
Use for tasks requiring deep reasoning, structural design, and multi-file coherence:
- Domain modeling and architectural RFCs.
- Feature coding and test suite authoring via `pro-coder`.
- Mathematical simulations and game engine mechanics.
- Career strategy and business venture documentation.

### Flash Tier (`flash`)
Use for high-speed, bounded tasks:
- Git status sweeps and GitHub pull request checks via `flash-scanner`.
- Receipt text validation and data hygiene.
- Linear backlog categorization.
- Failure audits and repair proposals via `self-healer`.
- Transcript mining and preference analysis via `retrospect`.

---

## 4. Isolated Worker State
Concurrent agents must never write to shared mutable files.

```mermaid
flowchart LR
    WorkerRetrospect["Worker: retrospect"] --> Rep1[".state/reports/retrospect/1.json"]
    WorkerHealer["Worker: self-healer"] --> Rep2[".state/reports/self-healer/2.json"]
    WorkerCoder["Worker: pro-coder"] --> Rep3[".state/reports/pro-coder/3.json"]
    Rep1 --> Sous["sous Proactive Promotion"]
    Rep2 --> Sous
    Rep3 --> Sous
    Sous --> Target["rules/ skills/ agents/ src/"]
    Sous --> Archive[".state/archive/"]
    Sous --> Sync["mise sync to ~/.gemini/config/"]
```

1. Workers write reports strictly to:
   `.state/reports/<worker-id>/<report-id>.json`
2. Workers never modify `.state/station.json`, `.state/retrospect.json`, or `.state/briefing.md` directly.
3. Only the `mise` command and `sous` engine modify shared station state.

---

## 5. Proactive Self-Healing and Promotion Protocol
The workspace supports four proposal kinds: `rule`, `skill`, `agent`, and `code`.

Proposals are handled proactively without requiring the operator to run manual CLI flags:
1. **Auto-Promotion for Configuration**: Proposals of kind `rule`, `skill`, and `agent` are safe configuration assets. The `mise` engine and `sous` agent auto-promote them during session initialization.
2. **Test-Verified Promotion for Code**: Proposals of kind `code` require verification. The promoter executes `node --test test/mise.test.mjs`. If the tests pass, `mise` promotes the change automatically. If the tests fail, `mise` rolls back the target file and marks the proposal `FAILED_VERIFICATION`.
3. **Automatic Synchronization**: After promoting proposals, `mise` runs `syncAssetsToGlobal` to project the changes into `~/.gemini/config/`.
4. **Executive Notification**: The `sous` agent informs the operator during the briefing about all upgrades applied during startup.
