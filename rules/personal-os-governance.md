# Personal OS Governance Standards

These standards govern repository changes, branch conventions, autonomy laddering, model tiering, proactive maintenance, and per-project standards enforcement across `personal-os`.

## 1. Executive Operator Model & Autonomy Ladder
The human operator is the Executive. The operator directs business and technical goals, reviews major project milestones, and sets priorities across domains. The operator does not maintain `personal-os` or manually execute low-level coding tickets.

### Governance Distinction: Internal OS vs. User-Facing Products
`personal-os` draws a fundamental governance boundary between internal infrastructure and external products:

```mermaid
flowchart TD
    subgraph Internal ["Internal OS (mise) · Full Autonomy"]
        OS["personal-os (OS)\nuserFacing: false · maxAutoLevel: L4"]
        OSAuto["Auto-improve code, rules, skills, lessons\nSelf-resolves mistakes via Dream-RSI & tests"]
        OS --> OSAuto
    end

    subgraph UserFacing ["External Products (EXP, GAME, BIZ) · Capped at L3"]
        EXP["EXP (Expense Tracker)\nuserFacing: true · maxAutoLevel: L3"]
        L3Flow["Auto-branch, code, verify & outcome-review\nCapture lessons/EXP.md"]
        L4Gate["L4 Human Gate\n(Product Decisions & Production Merge)"]
        EXP --> L3Flow --> L4Gate
    end
```

- **`personal-os` (`OS` / `mise` itself)**: Internal-only system operating with **Full Autonomy** (`maxAutoLevel: 'L4'`, `autoImprove: true`). It automatically inspects human and subagent runs, detects mistakes, verifies fixes via `node --test` and Dream-RSI replay, auto-promotes `rule`, `skill`, `agent`, `code`, and `lesson` proposals, and marks mistakes resolved in `.state/mistakes-resolved.json` without operator intervention.
- **`EXP`, `GAME`, `BIZ`**: External user-facing products capped at `L3` (`userFacing: true`, `maxAutoLevel: 'L3'`). Autonomous workers execute ticket branches, run tests, complete mandatory outcome reviews, and record domain lessons (`lessons/<DOMAIN>.md`), but require an explicit `L4` human gate before product scope changes or production merges.

The `personal-os` architecture operates along a 4-tier Outer-Loop Autonomy Ladder:

```mermaid
flowchart TD
    L1["L1: Auto-Observe & Triage\n(Read-only · Gate: none)"] --> L2["L2: Auto-Heal & Sync OS\n(Personal-OS Code/Config · Gate: unit-tests & dream-replay)"]
    L2 --> L3["L3: Auto-Branch, Code, Verify & PR\n(Isolated Topic Branches · Gate: project-standards & outcome-review)"]
    L3 --> L4["L4: Executive Human Gate\n(Production Merge & External Release · Gate: human-approval)"]

    style L1 fill:#e1f5fe,stroke:#0288d1
    style L2 fill:#e8f8f5,stroke:#26a69a
    style L3 fill:#fff9c4,stroke:#fbc02d
    style L4 fill:#ffebee,stroke:#e53935
```

### Autonomy Ladder Specifications
- **`L1` (Auto-Observe & Triage)**:
  - *Blast Radius*: Read-only.
  - *Verification Gate*: None.
  - *Autonomous Action*: Status sweeps, session transcript mining, Linear backlog ingestion.
- **`L2` (Auto-Heal & Sync OS)**:
  - *Blast Radius*: `personal-os` internal configuration and code.
  - *Verification Gate*: Unit tests (`node --test`) and Dream-RSI replay simulator.
  - *Autonomous Action*: Self-healing rule/skill promotions, tool friction adaptations.
- **`L3` (Auto-Branch, Code, Verify & PR)**:
  - *Blast Radius*: Isolated topic branches (`marvenpmanzano/age-<ticket>-<slug>`).
  - *Verification Gate*: Project standards tests (`verifyCommand`) and mandatory `outcome-review`.
  - *Autonomous Action*: Outcome review on open PRs, feature ticket branch coding, test suites, and PR submission.
- **`L4` (Executive Human Gate)**:
  - *Blast Radius*: Production merge to `main`, cloud deployment, public releases, or financial execution.
  - *Verification Gate*: Explicit human approval.
  - *Autonomous Action*: None (halts for operator confirmation).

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

## 3. Model-Tier Pinning and Scaling
Match the model tier to task complexity and autonomy ceiling.

```mermaid
flowchart LR
    Flash["flash Tier\n(Fast Triage & Audit)\nMax: L2"] --> Pro["pro Tier\n(Deep Architecture & Code)\nMax: L3"]
    Pro --> Carbon["carbon Tier\n(Frontier Orchestration)\nMax: L3"]
```

### Carbon Tier (`carbon`)
- *Autonomous Ceiling*: `L3`
- Next-gen frontier reasoning model for full-autonomy multi-repo orchestration, complex architectural refactors, and cross-domain game and economic mechanics.

### Pro Tier (`pro`)
- *Autonomous Ceiling*: `L3`
- Deep engineering, domain modeling, feature coding, unit/integration test suites, and rigorous outcome reviews. Assigned to `pro-coder` and `sous`.

### Flash Tier (`flash`)
- *Autonomous Ceiling*: `L2`
- High-speed bounded operations: repository sweeps, receipt extraction, session mining, friction auditing via `flash-scanner`, `self-healer`, and `retrospect`.

---

## 4. Per-Project Onboarding and Standards Discovery
Each domain project enforces its own codebase standards and verification commands. Projects are onboarded and managed through `.state/projects.json` via `mise onboard`.

### Domain Standards Matrix
- **`EXP` (Expense Tracker - First Onboarded)**:
  - *Standards*: `CONTRIBUTING.md`, `SPECS.md`, `README.md`, `firestore.rules`.
  - *Verification Command*: `npm run check-all && npm run build`.
- **`GAME` (Game Dev - Next Onboarded)**:
  - *Standards*: `GDD.md`, `CONTRIBUTING.md`, `README.md`.
  - *Verification Command*: `npm test`.
- **`JOB` (Career & Job Search)**:
  - *Standards*: `RUBRIC.md`, `README.md`.
  - *Verification Command*: `npm test`.
- **`BIZ` (Business & Ventures)**:
  - *Standards*: `VALIDATION.md`, `README.md`.
  - *Verification Command*: `npm test`.

### Dynamic Standards Discovery
When workers prepare to branch or code, `collectProjectProfile` dynamically discovers which standards files are present on disk and confirms the verification command from `package.json`. No worker commits or creates a PR without green verification gates.

---

## 5. Unified GitHub + Linear Auto-Dispatch Queue
During session initialization, `mise` constructs an prioritized `L3` dispatch queue combining:
1. **Open Pull Requests**: Immediate `OUTCOME_REVIEW_PR` dispatch for open PRs (e.g. `EXP` PR #11 mapped to `AGE-6`).
2. **Active Linear Issues**: `IMPLEMENT_TICKET_BRANCH_PR` on onboarded domains or `BOOTSTRAP_DOMAIN_WORKSPACE` on pending domains.
3. **Unlinked GitHub Issues**: `TRIAGE_OR_IMPLEMENT_GH_ISSUE` for untracked issues on onboarded repos.

---

## 6. Isolated Worker State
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

## 7. Closed-Loop Retrospect & Mistake-Learning Protocol
The system enforces closed-loop learning from runtime errors and operator corrections across both interactive human turns and background subagents:

```mermaid
flowchart LR
    Transcripts["Transcripts\n(Human & Subagents)"] --> Retro["collectSessionRetrospect()"]
    Retro --> Ledger["Unresolved Mistakes Ledger\n(err:... & sig:...)"]
    Ledger --> Proposal["Worker Proposal\n(--resolves <ids>)"]
    Proposal --> Promoter["promoteProposal()\n(Verified by Tests & Replay)"]
    Promoter --> Resolved[".state/mistakes-resolved.json\n(Marked Resolved + Audit Link)"]
```

1. **Subagent & Worker Error Mining**: Background workers (`pro-coder`, `flash-scanner`, `self-healer`) execute asynchronously without direct user input. `collectSessionRetrospect()` mines step errors (`step.status === 'ERROR'`) across **both** `human` and `subagent` runs, assigning deterministic mistake IDs (`err:<session-id>:<step-index>`).
2. **Mistake Resolution Ledger**: The workspace tracks resolved issues in `.state/mistakes-resolved.json`. Proposals that fix known failures declare `resolves: ['err:...', 'sig:...']`.
3. **Automatic Audit Linkage**: When a proposal is promoted, `promoteProposal()` automatically records the resolution in `.state/mistakes-resolved.json` with the proposal ID and timestamp, closing the mistake loop.
4. **Per-Project Lesson Memory**: Project-specific invariants and lessons are recorded in `lessons/<DOMAIN>.md` (such as `lessons/EXP.md`). Proposals with `kind: 'lesson'` auto-promote into the codebase and are indexed by `collectProjectProfile()` and `buildAutoDispatchQueue()`.

---

## 8. Proactive Self-Healing and Promotion Protocol
The workspace supports five proposal kinds: `rule`, `skill`, `agent`, `code`, and `lesson`.

1. **Auto-Promotion for Configuration & Lessons**: Proposals of kind `rule`, `skill`, `agent`, and `lesson` are safe declarative assets. The `mise` engine and `sous` agent auto-promote them during session initialization.
2. **Test-Verified Promotion for Code**: Proposals of kind `code` require verification. The promoter executes `node --test test/mise.test.mjs` and Dream-RSI replay check. If the checks pass, `mise` promotes the change automatically. If the checks fail, `mise` rolls back the target file and marks the proposal `FAILED_VERIFICATION`.
3. **Automatic Synchronization**: After promoting proposals, `mise` runs `syncAssetsToGlobal` to project the changes into `~/.gemini/config/`.
4. **Executive Notification**: The `sous` agent informs the operator during the briefing about all upgrades applied and mistakes resolved during startup.
