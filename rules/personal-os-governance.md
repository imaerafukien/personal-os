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
- Deep engineering, domain modeling, feature coding, unit/integration test suites, and rigorous outcome/gameplay/visual reviews across `gemini-4-neon` (`low` / `medium` / `high`) and `claude-opus-5-5`. Assigned to `sous`, `spec-architect`, `outcome-reviewer`, `gameplay-critic`, `visual-critic`, `maintainer`, `self-healer`, `neon-high-implementer`, `neon-high-researcher`, `neon-medium-implementer`, `game-dev-worker`, `neon-low-implementer`, `neon-low-researcher`, `context-enricher`, `flash-implementer`, `app-verifier`, `flash-scanner`, and `retrospect`.

### Flash Tier (`flash` — Emergency Fallback Only)
- *Autonomous Ceiling*: `L2`
- Reserved strictly as an emergency fallback pool (`gemini-4-hydrogen`) when Neon/Opus quotas are exhausted. All active high-speed bounded operations (repository sweeps, receipt extraction, session mining, funnel Stage 1/3/5 execution, and fast prototyping) default to `gemini-4-neon-low`.

### Always Dispatch with Intent (`mise dispatch`, Browser-Only `invoke_subagent` on `sous`)
- **Browser-Only `invoke_subagent` & Retired `define_subagent`**: Never use `invoke_subagent` for coding, research, or review delegation (`allowOrchestratorDelegationSubagent: false`), and never declare `define_subagent` anywhere (`validateAgentRegistry()` rejects `define_subagent` everywhere and rejects `invoke_subagent` on all headless workers). Interactive Default-agent `sous` retains `invoke_subagent({ TypeName: browser, ... })` strictly for interactive web actuation / smoke checks — Antigravity's built-in `flash` `browser` subagent **NEVER** satisfies independent `gameplay-critic`, `visual-critic`, or `app-verifier` certification (`browserSubagentCertifiesQuality: false`).
- **Dispatch with Intent & Effort Integrity**: Every delegated job runs through `node bin/mise.mjs dispatch --worker <id> --intent "<why model & effort fit>"` (optionally specifying `--slug` / `--model` / `--effort` on non-strict workers, and `--resume <jobId|conversationId>` for warm continuity). Thinking effort and model choice are recorded in `.state/jobs/` and `mise dispatch` refuses to silently downgrade requested effort on `strictPin: true` workers.
- **Ask the Operator When Unsure**: Whenever `sous` is uncertain about task goals, technical tradeoffs, or which model and thinking effort best suit a job, check local facts first and ask the operator concisely with recommended options before proceeding.
- **Define Before Running**: Register any missing specialist profile first via `mise agents define --id <id> --slug <pinnedSlug> --role "..."` and sync to `~/.gemini/config/agents/`.

---

## 4. Per-Project Onboarding and Standards Discovery
Each domain project enforces its own codebase standards and verification commands. Projects are onboarded and managed through `.state/projects.json` via `mise onboard`.

### Domain Standards Matrix
- **`EXP` (Expense Tracker - First Onboarded)**:
  - *Standards*: `CONTRIBUTING.md`, `SPECS.md`, `README.md`, `firestore.rules`.
  - *Verification Command*: `npm run check-all && npm run build`.
- **`GAME` (Yrelica - Onboarded · `GAME_STUDIO`)**:
  - *Standards*: `README.md`, `lessons/GAME.md`.
  - *Verification Command*: Sub-workspace aware via `.state/projects.json` `workspaces[]` (`D:/dev/yrelica`: `node tools/run_evalset.mjs --suite all`; `poc-25d-metroidvania/viewer-threejs`: `npm test && npm run build`; `poc-combat-qa`: `node runner/run_fairness_qa.mjs`).
- **`JOB` (Career & Job Search)**:
  - *Standards*: `RUBRIC.md`, `README.md`.
  - *Verification Command*: `npm test`.
- **`BIZ` (Business & Ventures)**:
  - *Standards*: `VALIDATION.md`, `README.md`.
  - *Verification Command*: `npm test`.

### Dynamic Standards Discovery
When workers prepare to branch or code, `collectProjectProfile` dynamically discovers which standards files are present on disk and confirms the verification command from `package.json`. No worker commits or creates a PR without green verification gates.

---

## 5. Tri-Lane Workflow: Production Funnel, Game Studio Checkpoint Loop & Throwaway Discovery (`FUNNEL` vs. `GAME_STUDIO` vs. `DISCOVERY`)
`personal-os` supports three explicit workflow lanes configured per domain via `mise onboard --lane <funnel|game_studio|discovery>`:
- **`GAME_STUDIO` (Default for `GAME` / All of Yrelica)**: Lightweight checkpoint commits on `main` (zero 6-stage prose specs and zero Linear topic-branch/PR ceremony) paired with a **mandatory independent critic/reviewer (`gameplay-critic`, `visual-critic`, or `outcome-reviewer`) + sub-workspace `verifyCommand` gate** before `mise job --verdict PASS` (`--verified-by-job <criticJobId>`) or operator playtest/commit. Inline edits by `sous` are banned (`allowInlineImplementation: false`). See [game-studio-loop.md](./game-studio-loop.md).
- **`DISCOVERY` (Throwaway One-Off Spikes)**: Kept available for ephemeral exploration spikes outside Yrelica. Bypasses Stage 1/2 specs and PR ceremony while still banning inline edits by `sous` (`allowInlineImplementation: false`). See [discovery-fast-loop.md](./discovery-fast-loop.md).
- **`FUNNEL` (6-Stage Research Funnel & Staged Delivery Pipeline)**: Default for production codebases (`EXP`, `BIZ`, production `GAME` repos). To eliminate scope drift, context hallucinations, and undocumented workarounds, all production feature tickets and complex GitHub issues traverse the deterministic 6-Stage Research Funnel:

```mermaid
flowchart TD
    subgraph Funnel ["6-Stage Research Funnel & Delivery Pipeline"]
        S1["Stage 1: Context Enrichment\n(flash · high effort · 01-context-enrichment.md)"]
        G1["GATE 1: Executive Alignment\n(sous presents 3-pillar brief to Operator)"]
        S2["Stage 2: Proposal Enrichment\n(pro · high effort · 02-proposal-spec.md)"]
        G2["GATE 2: Tradeoff Selection\n(Conditional operator tradeoff gate)"]
        S3["Stage 3: Spec Implementation\n(flash · high effort · 03-implementation-log.md)"]
        S4["Stage 4: Multi-Axis Outcome Review\n(pro · high effort · Fresh Eyes)"]
        S5["Stage 5: Live App Verification\n(flash · high effort · Chrome DevTools & DB)"]
        S6["Stage 6: Progressive Release\n(pro · staging -> feature flag -> main)"]
        G3["GATE L4: Production Release\n(Operator Authorization)"]
    end

    S1 --> G1 --> S2
    S2 -->|hasTradeoffs| G2 --> S3
    S2 -->|no tradeoffs| S3
    S3 -->|Missing Contract / Scope Violation| S2
    S3 -->|Green Tests & Spec Adherence| S4
    S4 --> S5 --> G3 --> S6
```

### The 6 Pipeline Stages
1. **`STAGE_1_CONTEXT` (Context Enrichment)**: Broad scoping. The worker inspects the repo, reviews `lessons/<DOMAIN>.md`, crawls domain documentation (`DOMAIN_REGISTRY.externalDocs`), and synthesizes the **3-Pillar Executive Brief** (`01-context-enrichment.md`):
   - **Pillar 1: The Issue**: High-level context, user impact, and business rationale.
   - **Pillar 2: Initial Planned Changes**: Candidate approaches and first-principles trade-offs.
   - **Pillar 3: Potential Pitfalls**: Domain invariants, migration risks, and blast radius.
   - Halts at `GATE_1_EXECUTIVE_ALIGNMENT` for `sous` to ask the operator high-level decision questions.
2. **`STAGE_2_SPEC` (Proposal Enrichment)**: Narrowing the research funnel. `sous` translates high-level operator choices into concrete technical constraints. An architect worker authoring `02-proposal-spec.md` provides a **Flash-Ready Spec** (exact file paths, interfaces, function signatures, TDD cases, feature flag config, and verification command). If unresolved UX/architectural trade-offs exist, flags `hasTradeoffs: true` for `GATE_2_TRADEOFF_SELECTION`.
3. **`STAGE_3_IMPLEMENTATION` (Spec Implementation)**: High-speed, focused execution on topic branch `marvenpmanzano/age-<ticket>-<slug>` using TDD. The worker strictly adheres to the files and signatures in the spec.
4. **`STAGE_4_REVIEW` (Multi-Axis Outcome Review)**: Evaluates code standards and user outcome delivery against the spec. Enforces **Fresh-Eyes Isolation**: reviewer agent must differ from the Stage 3 implementer.
5. **`STAGE_5_VERIFICATION` (Multi-Source Live Verification)**: Empirical runtime verification using `chrome-devtools-mcp` browser emulation, backend data store state queries, and network log audits. Also enforces Fresh-Eyes Isolation. If new edge-cases or verifier gaps are found, emits self-healing lessons.
6. **`STAGE_6_RELEASE` (Progressive Safe Release)**: Staged rollout (Staging merge -> CI/CD verification -> Operator authorization at `L4_PRODUCTION_RELEASE_GATE` -> Dark launch on `main` behind feature flag -> 100% live rollout).

### The 4 Anti-Drift Mechanisms
1. **Executive Alignment Protocol**: Stage 1 must clearly frame the Issue, Planned Changes, and Potential Pitfalls before any code or low-level spec is generated.
2. **`sous` Translation**: The operator communicates high-level goals; `sous` translates them into binding low-level technical constraints (`recordExecutiveDecision`).
3. **Fresh-Eyes Isolation (`Writer != Reviewer != Verifier`)**: The agent that implements code in Stage 3 is strictly barred from reviewing in Stage 4 or verifying in Stage 5.
4. **The Upward Bounce Rule**: If Stage 3 implementation discovers a missing contract, unexpected dependency, or out-of-scope file edit, it must **never** improvise. It immediately issues an upward bounce back to `STAGE_2_SPEC` (`status: BOUNCED_TO_SPEC`).

---

## 6. Unified GitHub + Linear Auto-Dispatch Queue
During session initialization, `mise` constructs an prioritized outer-loop dispatch queue combining:
1. **Open Pull Requests**: Immediate `OUTCOME_REVIEW_PR` dispatch for open PRs (e.g. `EXP` PR #11 mapped to `AGE-6`).
2. **Active Linear Issues**: Dispatched according to their current Funnel Stage (`STAGE_1_CONTEXT`, `GATE_1_EXECUTIVE_ALIGNMENT`, `STAGE_2_SPEC`, `STAGE_3_IMPLEMENTATION`, `STAGE_4_REVIEW`, `STAGE_5_VERIFICATION`, `STAGE_6_RELEASE`).
3. **Unlinked GitHub Issues**: Dispatched into the research funnel starting at `STAGE_1_CONTEXT`.
4. **Un-onboarded Domains**: Dispatched to `BOOTSTRAP_DOMAIN_WORKSPACE`.

---

## 6. Isolated Worker State
Concurrent agents must never write to shared mutable files.

```mermaid
flowchart LR
    WorkerRetrospect["Worker: retrospect"] --> Rep1[".state/reports/retrospect/1.json"]
    WorkerHealer["Worker: self-healer"] --> Rep2[".state/reports/self-healer/2.json"]
    WorkerCoder["Worker: neon-high-implementer"] --> Rep3[".state/reports/neon-high-implementer/3.json"]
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

1. **Subagent & Worker Error Mining**: Background workers (`neon-high-implementer`, `neon-medium-implementer`, `neon-low-implementer`, `flash-scanner`, `self-healer`) execute asynchronously without direct user input. `collectSessionRetrospect()` mines step errors (`step.status === 'ERROR'`) across **both** `human` and `subagent` runs, assigning deterministic mistake IDs (`err:<session-id>:<step-index>`).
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
