---
name: un-spaghetti
description: Universal skill for codebase hygiene, semantic docstrings enrichment, God-file decomposition, and Branch by Abstraction primitive evolution.
---

# /un-spaghetti Protocol

This skill guides the autonomous `maintainer` worker and engineers through auditing, documenting, decomposing, and evolving existing codebases across `personal-os` and its managed domain repositories (`EXP`, `GAME`, `JOB`, `BIZ`).

```mermaid
flowchart TD
    Audit["1. Audit Mode\n(Scan totalLines, codeLines, docstrings)"] --> Slicing["2. Digestible Work Slicing\n(Ticketization by Blast Radius)"]
    Slicing --> BatchT["Batch Behavior-Preserving Ticket\n(enrich-docs across files)"]
    Slicing --> IsoT["Isolated Structural Tickets\n(1 God-file per ticket: decompose / evolve-primitive)"]
    BatchT --> PR1["Batch PR (L2 Autonomy)\nBehavior-preserving, passes build/tests"]
    IsoT --> PR2["Isolated PRs (L3 Autonomy)\nTDD Unit Tests + Stage 5 Live Verification"]
```

---

## 1. High-Level Strategy & Digestible Work Slicing

Remediating brownfield technical debt requires strict risk containment:
- **Never attempt a whole-repo rewrite in a single PR.**
- **Enforce the Digestible Work Slicing Rule (`Ticketization by Blast Radius`)**:
  - **Batch Behavior-Preserving Ticket (`enrich-docs`)**: Group all missing `@purpose` docstrings and comment enrichments across the repository into a single PR. These changes introduce zero runtime behavior risk.
  - **Isolated Structural Tickets (`decompose` / `evolve-primitive`)**: Every God-file exceeding 500 executable code lines (or primitive undergoing *Branch by Abstraction*) receives its own dedicated Linear ticket and isolated topic branch (`marvenpmanzano/age-<ticket>-<slug>`). Each decomposition requires independent TDD unit tests and Stage 5 live verification before merge.

---

## 2. Four Execution Modes

### Mode 1: `audit`
Run read-only maintainability scanning and ticket slicing:
```bash
node bin/mise.mjs maintain --project <DOMAIN> --mode audit [--json]
```
1. Computes deterministic line metrics (`totalLines`, `codeLines`, `commentAndDocLines`, `blankLines`).
   - Strictly ignores docstrings (`/** ... */`), single-line comments (`// ...`), and blank lines from the 500 executable code line soft cap.
2. Audits module headers and exported symbols for mandatory `@purpose` tags.
3. Automatically generates a structured `SlicedTicketRoadmap` separating batch doc passes from isolated decomposition tickets.

### Mode 2: `enrich-docs`
Enrich missing module and function docstrings using the **Tiered Semantic Docstring Standard**:
- `@purpose` [MANDATORY]: Concise explanation of what the module or function does and why it exists.
- `@primitive` [CONDITIONAL]: The core domain model or entity operated upon.
- `@invariant` [CONDITIONAL]: Non-negotiable domain rules enforced.
- `@sideEffects` [CONDITIONAL]: Database writes, API mutations, disk I/O, or cache modifications.
- `@whyNot` [CONDITIONAL]: Architectural trade-off explanation.

### Mode 3: `decompose`
Extract sub-components, modals, or engines from God-files (>500 code lines) into cohesive deep submodules:
1. **Ousterhout Deep Module Design**: Create modules with simple, narrow interfaces that hide substantial internal complexity.
2. **Preserve Public API**: Keep parent entry points intact by re-exporting or composing extracted submodules.
3. **Verify Zero Regressions**: Run unit tests and Stage 5 live visual/execution verification on an isolated topic branch.

### Mode 4: `evolve-primitive`
Safely migrate strained domain primitives using Martin Fowler's 5-step *Branch by Abstraction*:
1. **Introduce Abstraction**: Define a clean, high-level interface representing the desired domain capability.
2. **Implement Adapter for Legacy**: Wrap existing legacy implementation behind the new abstraction.
3. **Switch Callers**: Refactor call sites to depend strictly on the abstraction rather than the legacy primitive.
4. **Implement Modern Engine**: Build the modern engine implementing the abstraction.
5. **Retire Legacy**: Switch the abstraction to use the modern engine and safely remove legacy codepaths.

---

## 3. Prohibited Anti-Patterns (The 3 Deadly Sins)
1. **Boolean Mode Flag Proliferation**: Never bolt boolean parameters (`isOpeningBalance?: boolean`, `skipSync?: boolean`) onto existing functions to toggle behavior. Refactor into polymorphic handlers.
2. **Dual Legacy / Modern Drift**: Never leave dead or un-adapted legacy branches running alongside modern implementations.
3. **Silent Error Swallowing**: Never write empty `catch (e) {}` blocks that hide underlying database or state corruption.
