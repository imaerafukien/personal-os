---
name: proposal-enrichment
description: Stage 2 Research Funnel skill for translating executive decisions into a flash-ready technical specification with exact file paths, schemas, TDD cases, and verification recipes.
---

# Proposal Enrichment Protocol (Stage 2)

This skill guides workers through **Stage 2 (Proposal Enrichment)** of the 6-Stage Research Funnel. It is executed by `pro` tier depth models (`claude-opus-5-5-high` / `gemini-4-neon-high`) with `high` thinking effort to convert high-level executive direction into a bulletproof, flash-ready technical blueprint.

```mermaid
flowchart TD
    Context["01-context-enrichment.md"] --> Decision["Operator Executive Decision\n(Translated by sous)"]
    Decision --> DeepResearch["Targeted Deep Research & Schema Design"]
    DeepResearch --> FlashSpec["Author Flash-Ready Spec\n(02-proposal-spec.md)"]
    FlashSpec --> Tradeoffs{"Has Architectural\nTradeoffs?"}
    Tradeoffs -->|Yes| Gate2["GATE_2_TRADEOFF_SELECTION\n(Executive Tradeoff Gate)"]
    Tradeoffs -->|No| Ready["Advance directly to\nSTAGE_3_IMPLEMENTATION"]
```

---

## High-to-Low Execution Walkthrough

### 1. High-Level User Journey & Operator Constraints
1. **Input Ingestion**: The worker reads both the Stage 1 context artifact (`01-context-enrichment.md`) and the translated operator decisions from `executive-decisions.md`.
2. **Narrowing the Funnel**: Broad explorations from Stage 1 are condensed into concrete technical invariants. Ambiguity is eliminated so that Stage 3 (`flash` tier) can execute without making unauthorized product decisions.
3. **Trade-off Gate Check**: If during detailed technical modeling the worker uncovers a critical trade-off (e.g., storage schema denormalization vs. query cost), the worker flags `hasTradeoffs: true` to request an operator choice at `GATE_2_TRADEOFF_SELECTION`.

---

### 2. Module & Spec Elements

The specification produced must be **Flash-Ready**. A flash-tier implementation worker must not need to guess file paths, function signatures, or edge-case handling.

The specification must define:
1. **Ranged Context Reads**: On files `> 200` lines, locate symbols via `Select-String` / `rg -n` and read only targeted `StartLine` / `EndLine` slices.
2. **Exact File Targets**: Absolute or repo-relative paths for all new or modified files.
3. **Data Models & Types**: Exact TypeScript/JSDoc interfaces, schema validations, and database indexes. When modifying linked Firestore fields, explicitly require paired `field` + `fieldId` cleanup via `deleteField()` and `<= 450`-op `writeBatch` chunking.
4. **Function Signatures**: Exact exported function names, parameter types, return contracts, and error conditions.
5. **Step-by-Step TDD Cases & CSS Offset Assertions**: Specific unit/integration assertions to write first. For UI/CSS specs, mandate CSS media-query cascade-order verification (`@media` after base/mode-modifier rules) and computed offset/bounding-box assertions across Desktop (`1440x900`), Tablet (`768x1024`), and Mobile (`390x844`).
6. **Feature Flag / Shadow Mode**: Precise configuration key and rollout condition.
7. **Verification Recipe**: Explicit command line to verify green status (e.g. `npm run check-all && npm run build`).
8. **Deep Module & Seam Design (`codebase-design`)**: Design modules with small, simple **interfaces** that hide substantial internal **implementation** at clean **seams**, maximizing **leverage** and **locality**. Do **not** enforce numeric file line caps (`500L`) or split cohesive logic into shallow pass-through files; flag `hasTradeoffs: true` for `GATE_2_TRADEOFF_SELECTION` only when genuine architectural seam or data-model trade-offs exist (use `DESIGN-IT-TWICE.md` when comparing competing interface shapes).
9. **Tiered Semantic Docstrings**: Require `@purpose` on every module header and function, with conditional `@primitive`, `@invariant`, `@sideEffects`, and `@whyNot` tags.
10. **Schema Migration & Backward-Compatibility Checklist (`rules/schema-migration-hygiene.md`)**: For any schema-touching change, explicitly specify:
   - **Migration Tier (`M1` / `M2` / `M3`) & Rationale**: Declare `M1` (Lazy Backward Compat), `M2` (M1 + Dry-Run-First Backfill), or `M3` (Read-Only Legacy).
   - **Named Legacy States**: Enumerate every pre-migration vs. post-migration document shape and define additive-only optional fields + deterministic Read/Edit/Delete/Duplicate fallbacks (zero runtime guess-linking).
   - **User-Error Risk Matrix**: Document double-adjustment, silent omission, and UI badge/confirmation mitigations per legacy state, plus mixed-era invariants and security rules/composite indexes.
   - **Legacy Fixture TDD Cases**: Include at least one failing-first test per named legacy shape (omitting all new optional fields) across Read, Edit, Delete, and Duplicate paths, with explicit `strictEqual(..., undefined)` / `=== undefined` / `toBeUndefined()` assertions on omitted modern FK keys (§8).
11. **Entry-Point Parity Matrix & Primitive Evolution Blast-Radius Check**:
   - Whenever a Stage 2 spec upgrades or introduces a canonical domain primitive (e.g., `ModalDialog`, `Combobox` / `ExpenseCategoryCombobox`, `categorySplits[]`, `transactionDetails`, `RESERVED_NON_OPERATING_CATEGORIES`, `parseLocalDateInput`), audit **all** domain entry surfaces from the repository's Entry-Point Registry (for `EXP`: `AddTransactionModal`, `ReceiptScannerModal`, `EscrowModals`, `InvestmentLogModal`, `DebtFormModals`, and `AiChatDrawer` / MCP staging).
   - Explicitly declare for every entry surface one of: **(a) Upgraded in this PR**, **(b) Linked Follow-Up Ticket** (with ticket ID/scope), or **(c) N/A with justification**. Never silently leave a sibling surface on a deprecated primitive or parallel schema.
12. **Cross-Tier Mirror Map (Multi-Tier Repositories)**:
   - For multi-tier repositories (such as `EXP` Web `src/` vs. Copilot `mcp-server/src/`), whenever a spec modifies accounting, escrow, category, or persistence logic (e.g., `src/utils/categoryAggregation.ts` ↔ `mcp-server/src/analytics/engine.ts`, `src/utils/escrowAccounting.ts` ↔ `mcp-server/src/tools/transactionReversalHelpers.ts`, `src/utils/receiptToSplitsMapper.ts` / `src/firebase/transactions.ts` ↔ `mcp-server/src/tools/index.ts`), include **every paired cross-tier file** in the File Modification Matrix (until consolidated into a shared kernel).
   - Require a **full-stack Verification Command** in §7 covering all tiers (e.g., for `EXP`: `npm run check-all && npm test && npm --prefix mcp-server run test:unit && npm run build`, or unified `npm run check-all && npm run build` once `npm test` runs both `test:web` and `test:mcp`).

---

### 3. Output Specification (`02-proposal-spec.md` — `<= 20 KB` Budget)

- **Compact Structured Budget (`<= 20 KB`)**: Keep `02-proposal-spec.md` `<= 20 KB` using compact markdown tables (File Modification Matrix, Function Contracts, TDD Cases) and `file#Lstart-Lend` references—never paste whole source files or multi-hundred-line code blocks.

The worker writes `.state/pipeline/<ticketId>/02-proposal-spec.md` structured as follows:

```markdown
# Technical Specification: <Ticket ID> - <Title>

## 1. Executive Direction Summary
- Summary of operator decision and translated technical constraints.

## 2. File Modification Matrix & Cross-Tier Mirror Map
| File Path | Action (Create/Modify) | Cross-Tier Pair (if multi-tier) | Purpose |
|---|---|---|---|
| `src/modules/investments/service.mjs` | Create | `mcp-server/src/...` (or `N/A`) | Core ROI calculations and dividend schedule |
| `test/investments.test.mjs` | Create | `mcp-server/test/...` (or `N/A`) | TDD unit test suite |

## 2b. Entry-Point Parity Matrix (Primitive Evolution Blast-Radius Check)
| Entry Surface | Status (`Upgraded` / `Linked Follow-Up Ticket` / `N/A`) | Justification / Ticket Ref |
|---|---|---|
| Primary entry surface | Upgraded | Consumes updated canonical primitive |
| Sibling entry surface(s) | Linked Follow-Up Ticket / N/A | Exact rationale or follow-up Linear ID |

## 3. Schema & Data Models
- Exact data shape (additive optional fields only), Firestore rules/indexes, and validation invariants.
- **Migration Tier (`M1` / `M2` / `M3`) & Rationale** (per `rules/schema-migration-hygiene.md`).
- **Named Legacy States & Fallbacks**: Enumerate pre-migration vs. post-migration shapes + deterministic Read/Edit/Delete/Duplicate fallbacks (zero runtime guess-linking).
- **User-Error Risk Matrix**: Double-adjustment, silent omission, and UI badge/confirmation safeguards per legacy state.

## 4. Function Signatures & API Contracts
- Exported functions, inputs, outputs, exceptions.

## 5. TDD Test Plan (Red-Green-Refactor)
1. Failing test asserting X.
2. Failing test asserting boundary condition Y.
3. Legacy fixture tests per named legacy shape (omitting all new optional fields) across Read, Edit, Delete, and Duplicate paths.
4. Integration assertion Z.

## 6. Feature Flag & Progressive Rollout
- Flag name: `FEATURE_FLAG_<NAME>`.
- Default: `false` in production, `true` in staging.

## 7. Verification Command
- Full-stack verification (all tiers): e.g., `npm run check-all && npm test && npm --prefix mcp-server run test:unit && npm run build` (plus `node C:/Users/marve/.antigravity/projects/personal-os/bin/mise.mjs maintain --domain <DOMAIN> --json`).
```

---

### 4. Gate Advancement Protocol

When the specification is complete, advance via `mise`:

- **Without unresolved tradeoffs**:
  ```bash
  node bin/mise.mjs pipeline --ticket <TICKET_ID> --stage STAGE_2_SPEC --summary "Flash-ready specification complete"
  ```
  *(Advances directly to `STAGE_3_IMPLEMENTATION`)*

- **With unresolved tradeoffs**:
  ```bash
  node bin/mise.mjs pipeline --ticket <TICKET_ID> --stage STAGE_2_SPEC --tradeoffs --summary "Spec requires operator choice on data model tradeoffs"
  ```
  *(Halts at `GATE_2_TRADEOFF_SELECTION` for `sous` to review with the operator)*
