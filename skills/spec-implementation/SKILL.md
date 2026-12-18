---
name: spec-implementation
description: Stage 3 Research Funnel skill for flash-tier narrow execution of technical specifications using TDD and strict upward bounce enforcement.
---

# Spec Implementation Protocol (Stage 3)

This skill guides workers through **Stage 3 (Spec Implementation)** of the 6-Stage Research Funnel. It is executed by fast, high-focus Neon implementation workers (`gemini-4-neon-low` via `flash-implementer` / `neon-low-implementer`, or `gemini-4-neon-medium` via `neon-medium-implementer`) on an isolated topic branch.

```mermaid
flowchart TD
    Spec["Read 02-proposal-spec.md"] --> Branch["Checkout Topic Branch\nmarvenpmanzano/age-<num>-<slug>"]
    Branch --> TDD["Write Failing Test (Red)"]
    TDD --> Implement["Implement Code (Green)"]
    Implement --> InScope{"Touches only files\nspecified in spec?"}
    InScope -->|No / Missing Contract| Bounce["UPWARD BOUNCE\n(status: BOUNCED_TO_SPEC)"]
    Bounce --> BackToSpec["Return to STAGE_2_SPEC\n(Do NOT improvise workarounds)"]
    InScope -->|Yes| Verify["Run Verification Command"]
    Verify --> Gate35["Stage 3.5 Pre-Handoff Gate\n(mise maintain, §8 undefined, preview=commit)"]
    Gate35 --> Review["Advance to STAGE_4_REVIEW\n(Different Agent Required)"]
```

---

## High-to-Low Execution Walkthrough

### 1. High-Level Role & Constraints
Stage 3 workers are high-speed, precision executors. They are **not** system architects or product managers.
- **Strict Boundary**: The worker's scope is strictly bounded by `02-proposal-spec.md`.
- **Zero Hallucination / Improvisation**: If an interface does not match, a dependency is missing, or files outside the specification need modification, the worker must not improvise undocumented architectural workarounds.
- **The Upward Bounce Rule**: The worker halts implementation and immediately bounces the ticket back to `STAGE_2_SPEC` with a clear explanation of what specification detail is missing.

---

### 2. Branch & Execution Discipline

1. **Active Branch Check**: Confirm you are on `marvenpmanzano/age-<ticket_number>-<slug>`. Never commit directly to `main` or untracked branches.
2. **Test-Driven Development (TDD)**:
   - Step 1: Write a failing unit or integration test matching the spec's test plan.
   - Step 2: Implement the minimal code required to turn the test green.
   - Step 3: Refactor cleanly without changing public behavior.
3. **Spec Hygiene, Maintainability & Persistence Verification**:
   - On files `> 200` lines, run `Select-String` / `rg -n` first and call `read_file` with `StartLine` / `EndLine`.
   - Run the project's exact verification command (e.g. `npm run check-all && npm run build` or `npm test`) with `WaitMsBeforeAsync: 10000` so fast commands finish synchronously.
   - **Pre-Commit Maintainability Audit**: Before committing, run `node C:/Users/marve/.antigravity/projects/personal-os/bin/mise.mjs maintain --domain <DOMAIN> --json` to verify `@purpose` docstrings and zero maintainability regressions.
   - **CSS & Firestore Invariants**: For UI CSS edits, ensure `@media` overrides sit after desktop/mode-modifier rules and assert bounding-box offsets. For Firestore edits, clear paired `field` + `fieldId` with `deleteField()` and chunk `writeBatch` to `<= 450` ops per batch.
   - If tests fail or type checks fail, iterate until 100% green.
4. **Tiered Semantic Docstrings**:
   - Every created or modified module header and function (internal or exported) must include `@purpose` (mandatory).
   - Include conditional tags (`@primitive`, `@invariant`, `@sideEffects`, `@whyNot`) whenever domain models, invariants, side-effects, or trade-offs are present.

---

### 3. Upward Bounce Protocol

If any of the following occur during implementation:
- A new file outside `02-proposal-spec.md` must be modified or created.
- An existing database contract or API interface conflicts with the specification.
- A technical requirement is ambiguous or self-contradictory.

**DO NOT** invent a solution or widen the scope silently. Execute an Upward Bounce immediately:

- **Missing spec contract or architectural conflict**:
```bash
node bin/mise.mjs pipeline --ticket <TICKET_ID> --stage STAGE_3_IMPLEMENTATION --status BOUNCED_TO_SPEC --bounced-reason "Missing contract in spec: User collection lacks activeTenantId field required for multi-tenant isolation"
```

This returns the ticket to `STAGE_2_SPEC` so the architect agent can resolve the specification deficit.

---

### 3.5. Stage 3.5 Pre-Handoff Verification Gate (Mandatory Before Advancing)

Before advancing `STAGE_3_IMPLEMENTATION` to `STAGE_4_REVIEW`, execute this deterministic self-gate to prevent avoidable Stage 4 Round-1 bounces:

1. **Governance Scanner Check (`mise maintain`)**:
   Run `node C:/Users/marve/.antigravity/projects/personal-os/bin/mise.mjs maintain --domain <DOMAIN> --json` and inspect:
   - `docstringGaps`: zero missing `@purpose` docstrings on any created or modified file.
   - `archSunsetWarnings`: check whether any modified source file hit `>= 3` active legacy fallback branches (`[ARCH-SUNSET]`, `Pass 2`, `Legacy fallback`); if triggered, document the `[ARCH-SUNSET]` Dual-Audit follow-up in `03-implementation-log.md` (or upward-bounce to `STAGE_2_SPEC` if adding an unapproved legacy branch).
   - `migrationTestWarnings`: must be **0** on all modified and newly created test files.
2. **Schema Migration §8 Legacy Test Assertion Audit**:
   Confirm **every modified and newly created** legacy fixture test file (containing `legacy`, `L1`–`L4`, `P2`, `P3`, `itemizedBreakdown`, or `Pass-2` fixtures) explicitly asserts `omittedFk === undefined` (`assert.strictEqual(fixture.omittedFk, undefined)`, `=== undefined`, or `toBeUndefined()`) so Pass-2 / fallback tests cannot silently pass through Pass-1 matchers.
3. **Single-Source UI Preview-to-Commit Parity**:
   Verify that every displayed financial preview total, CTA button label, validation badge, or category chip derives from the **exact same pure calculation/view-model helper** that constructs the commit/persistence payload—never duplicate rounding or filter math inline in JSX.

---

### 4. Stage Completion Protocol

When all tests pass, the build succeeds, and the changes strictly conform to `02-proposal-spec.md`:
1. Record `03-implementation-log.md` in `.state/pipeline/<ticketId>/` detailing files modified, tests executed, and commit hashes.
2. Advance the stage:
   ```bash
   node bin/mise.mjs pipeline --ticket <TICKET_ID> --stage STAGE_3_IMPLEMENTATION --summary "Implemented spec with passing unit and build tests" --agent <AGENT_ID>
   ```

*Note: The agent ID is recorded to enforce the Fresh-Eyes Isolation Rule in Stages 4 and 5.*
