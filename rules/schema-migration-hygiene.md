# Schema Migration & Backward-Compatibility Hygiene

All schema-touching changes across `personal-os` and domain repositories (`EXP`, `GAME`, `JOB`, `BIZ`) must remain backward-compatible with persisted legacy documents, stale client tabs, and mixed-era datasets. Zero silent data corruption, zero heuristic mutation guessing, and zero unverified schema merges.

## High-Level Overview & Decision Flow

```mermaid
flowchart TD
    Change["Schema-Touching Change\n(Stage 2 Spec)"] --> Additive{"Purely Additive\nOptional Fields?"}
    Additive -->|No| Staged["Reject In-Place Rename/Re-Type\nRequire Staged Migration"]
    Staged --> Tier
    Additive -->|Yes| Enum["Name & Enumerate All\nLegacy vs Modern Shapes"]
    Enum --> Tier{"Select Migration Tier"}

    Tier -->|M1| M1["M1: Lazy Backward Compat\n(Optional fields + deterministic fallbacks)"]
    Tier -->|M2| M2["M2: M1 + Dry-Run-First\nIdempotent Backfill Script"]
    Tier -->|M3| M3["M3: Read-Only Legacy\n(Locked legacy mutations + UI badge)"]

    M1 --> Risk["Assess User-Error & Double-Adjustment Risk\n+ Verify Mixed-Era Invariants"]
    M2 --> Risk
    M3 --> Risk

    Risk --> S4["Stage 4 Outcome Review\n(Legacy Fixture Tests across R/E/D/Dup)"]
    S4 --> S5["Stage 5 App Verification\n(Mixed Legacy + Modern Seeded Fixtures)"]
```

---

## Binding Principles

### 1. Additive-Only Default
- New persisted fields MUST be strictly optional (`field?: T`) with explicit runtime fallbacks when `undefined` (Branch by Abstraction).
- Never rename, re-type, remove, or make required an existing persisted field in-place without a staged migration.

### 2. Named Legacy States (Glossary / ADR)
- Every schema-touching Stage 2 Spec (`02-proposal-spec.md`) and domain type module MUST explicitly name and enumerate every pre-migration vs. post-migration document shape (e.g., `Holding Only`, `Legacy Linked`, `Bidirectionally Linked`).
- Domain code and specs must reference these canonical state names rather than ad-hoc null-check descriptions.

### 3. No Runtime Guess-Linking
- Missing foreign keys across collections MUST never be heuristically inferred at write, edit, or delete time (e.g., no fuzzy `date + amount + note` matching in live mutation paths).
- Define deterministic, non-destructive fallback behavior explicitly across **Read**, **Edit**, **Delete**, and **Duplicate** paths when optional links or fields are absent.

### 4. Explicit Migration Tier (`M1` / `M2` / `M3`)
- Every schema-touching Stage 2 Spec MUST declare one migration tier and record its rationale:
  - **`M1` (Lazy Backward Compat)**: New optional fields with runtime fallbacks; legacy records remain functional without backfill.
  - **`M2` (M1 + Dry-Run-First Backfill Script)**: `M1` runtime safety plus an idempotent, dry-run-first backfill script verified before live execution.
  - **`M3` (Read-Only Legacy)**: Legacy records render safely with restricted or read-only mutation behavior while new writes use the modern schema.

### 5. User-Error and System-Misunderstanding Risk Assessment
- For every named legacy state, Stage 2 Spec and Stage 4 Outcome Review MUST verify human-in-the-loop safety:
  - Prevent accidental **double-adjustment** (e.g., double-refunding or double-debiting an account across two screens or two mutation paths) and **silent omission**.
  - Require unambiguous UI badges, hints, or explicit confirmations whenever legacy records behave differently from modern records.

### 6. Mixed-Era Invariant Conservation
- Legacy and modern documents coexisting in the same account, holding, or reporting period MUST strictly preserve domain and financial invariants:
  - Double-entry conservation, non-negative clamps, and float/rounding precision.
  - Firestore payload hygiene (`cleanFirestoreData` stripping `undefined`, explicit `deleteField()` only when clearing existing fields intentionally).

### 7. Mixed-Client Rollout and Rollback Safety
- Additive writes MUST remain safe for open/stale client tabs during deploys and safe if the PR is rolled back (old clients ignore unknown optional fields; new clients handle absent optional fields).
- Verify Firestore security rules (`firestore.rules`) and composite indexes (`firestore.indexes.json`) explicitly before release whenever fields or query predicates change.

### 8. Legacy Fixture Tests (Mandatory Exit Criterion)
- **Stage 4 Outcome Review**: Requires at least one automated test per named legacy document shape (omitting all new optional fields) across **Read**, **Edit**, **Delete**, and **Duplicate** paths passing before merge.
- **Legacy Fallback Fixture Assertion**: Any legacy test targeting a Pass-2 or fallback matcher MUST explicitly assert the omitted FK key `=== undefined` on the persisted input fixture (e.g., `expect(fixture.linkedTransactionId).toBeUndefined()` / `assert.strictEqual(doc.fkField, undefined)`) so tests cannot silently pass through the Pass-1 primary matcher.
- **Stage 5 App Verification**: Requires live/emulator verification against **mixed legacy + modern seeded fixtures** whenever persisted schemas change.

### 9. 3-Branch Rewrite/Sunset Rule (`[ARCH-SUNSET]`)
- **Separate Passive M1 Defaults from Active Legacy Logic**:
  - *Passive `M1` optional-field defaults* (e.g., `doc.optionalField ?? defaultValue` for purely additive fields) are low-risk and do **not** count toward the branch threshold.
  - *Active multi-path / heuristic legacy logic* (e.g., Pass-2/fallback matchers, divergent legacy state machines, dual-write shims, or era-conditional mutation cascades) **does** count.
- **Threshold (`>= 3` Active Branches)**: Whenever a module accumulates **`>= 3` active legacy/workaround branches**, stop layering additional compatibility workarounds. Flag the module for a bounded **`[ARCH-SUNSET]`** data-first backfill-and-delete pass or clean module rewrite behind a deep seam.

### 10. Dual-Audit Gate for Prod Backfills & Dead-Compat Deletions
- Before executing any production backfill script or deleting legacy fallback/compatibility code, require an **independent second-opinion `pro` (`maintainer` / `gemini-4-neon-medium`) read-only verification** of:
  1. **Production data counts** across every named legacy state (confirming zero remaining legacy docs for dead-compat deletions, or exact enumerated target doc IDs for bounded backfills).
  2. **Exhaustive caller sites** across web clients, backend services, MCP tools, and tests confirming no live path depends on the deleted fallback or pre-backfill shape.
- Never run a live prod backfill or remove dead-compat code based on a single-pass audit alone.

---

## Stage Enforcement Matrix

| Funnel Stage | Mandatory Deliverable / Check |
|---|---|
| **Stage 2 (`proposal-enrichment`)** | Declare `M1`/`M2`/`M3` + rationale, Named Legacy States table, deterministic R/E/D/Dup fallbacks (zero guess-linking), User-Error Risk Matrix, Legacy Fixture TDD cases (with explicit `omittedFk === undefined` assertions for Pass-2/fallback tests), active legacy branch count (`>= 3` triggers `[ARCH-SUNSET]`), and Dual-Audit Gate requirement for prod backfills / dead-compat deletions in `02-proposal-spec.md`. |
| **Stage 4 (`outcome-review`)** | Verify Legacy Fixture tests pass across R/E/D/Dup per named state and explicitly assert omitted FK key `=== undefined` on persisted Pass-2/fallback fixtures; audit against runtime guess-linking; flag modules with `>= 3` active legacy branches for `[ARCH-SUNSET]`; verify Dual-Audit (`maintainer` / `gemini-4-neon-medium`) read-only sign-off for prod backfills or dead-compat deletions; confirm mixed-era invariants + rules/indexes. |
| **Stage 5 (`app-verification`)** | Seed mixed legacy + modern fixtures and empirically verify Read/Edit/Delete/Duplicate behavior, legacy UI badges/confirmations, data state, and security rules/indexes. |
