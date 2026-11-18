---
name: un-spaghetti
description: Universal skill for codebase hygiene, semantic docstrings enrichment, deep-module consolidation, and Branch by Abstraction primitive evolution.
---

# /un-spaghetti Protocol

This skill guides the autonomous `maintainer` worker and engineers through auditing, documenting, deepening, and evolving existing codebases across `personal-os` and its managed domain repositories (`EXP`, `GAME`, `JOB`, `BIZ`).

> **Note on Line Caps (Retired)**: Numeric file line caps (`500L` / `300L`) are retired. Never split a cohesive module merely to reduce line count. For architectural discovery and module deepening, pair this skill with **`codebase-design`** and **`improve-codebase-architecture`**.

```mermaid
flowchart TD
    Audit["1. Audit & Architecture Survey\n(mise maintain / improve-codebase-architecture)"] --> Slicing["2. Digestible Work Slicing\n(Ticketization by Blast Radius)"]
    Slicing --> BatchT["Batch Behavior-Preserving Ticket\n(enrich-docs across files)"]
    Slicing --> IsoT["Isolated Deepening Tickets\n(1 module seam per ticket: deepen / evolve-primitive)"]
    BatchT --> PR1["Batch PR (L2 Autonomy)\nBehavior-preserving, passes build/tests"]
    IsoT --> PR2["Isolated PRs (L3 Autonomy)\nInterface TDD Tests + Stage 5 Live Verification"]
```

---

## 1. High-Level Strategy & Digestible Work Slicing

Remediating brownfield technical debt requires strict risk containment:
- **Never attempt a whole-repo rewrite in a single PR.**
- **Enforce the Digestible Work Slicing Rule (`Ticketization by Blast Radius`)**:
  - **Batch Behavior-Preserving Ticket (`enrich-docs`)**: Group all missing `@purpose` docstrings and comment enrichments across the repository into a single PR. These changes introduce zero runtime behavior risk.
  - **Isolated Structural Tickets (`deepen` / `evolve-primitive`)**: Every module cluster undergoing *Deepening* (via `improve-codebase-architecture` + `codebase-design`) or *Branch by Abstraction* receives its own dedicated Linear ticket and isolated topic branch (`marvenpmanzano/age-<ticket>-<slug>`). Each refactor requires independent TDD tests at the module's **interface** and Stage 5 live verification before merge.

---

## 2. Four Execution Modes

### Mode 1: `audit`
Run read-only docstring and metric scanning:
```bash
node bin/mise.mjs maintain --project <DOMAIN> --mode audit [--json]
```
1. Computes deterministic line metrics (`totalLines`, `codeLines`, `commentAndDocLines`, `blankLines`) for telemetry without enforcing arbitrary line-count caps.
2. Audits module headers and exported symbols for mandatory `@purpose` tags.
3. Automatically generates a `SlicedTicketRoadmap` for batch docstring enrichment passes.

### Mode 2: `enrich-docs`
Enrich missing module and function docstrings using the **Tiered Semantic Docstring Standard**:
- `@purpose` [MANDATORY]: Concise explanation of what the module or function does and why it exists.
- `@primitive` [CONDITIONAL]: The core domain model or entity operated upon.
- `@invariant` [CONDITIONAL]: Non-negotiable domain rules enforced.
- `@sideEffects` [CONDITIONAL]: Database writes, API mutations, disk I/O, or cache modifications.
- `@whyNot` [CONDITIONAL]: Architectural trade-off explanation.

### Mode 3: `deepen` (via `improve-codebase-architecture` & `codebase-design`)
Turn shallow modules or leaky multi-file seams into deep modules:
1. **Depth as Leverage**: Create modules with small, simple **interfaces** that hide substantial internal **implementation** at a clean **seam**, maximizing **leverage** for callers and **locality** for maintainers.
2. **The Deletion Test & Seam Discipline**: Delete shallow pass-through wrappers. Only introduce a port/seam when at least two adapters are justified (e.g., production + test).
3. **The Interface is the Test Surface**: Replace brittle internal unit tests with tests targeting observable outcomes at the deepened module's interface.

### Mode 4: `evolve-primitive`
Safely migrate strained domain primitives using Martin Fowler's 5-step *Branch by Abstraction*:
1. **Introduce Abstraction**: Define a clean, high-level interface at the seam representing the desired domain capability.
2. **Implement Adapter for Legacy**: Wrap existing legacy implementation behind the new interface.
3. **Switch Callers**: Refactor call sites to depend strictly on the interface rather than the legacy primitive.
4. **Implement Modern Engine**: Build the modern implementation behind the seam.
5. **Retire Legacy**: Switch the seam to use the modern implementation and safely remove legacy codepaths.

---

## 3. Prohibited Anti-Patterns (The 4 Deadly Sins)
1. **Shallow Pass-Through Wrappers (Line-Cap Splitting)**: Never split a cohesive module into arbitrary sub-files just to lower file line counts when doing so widens interfaces or scatters locality.
2. **Boolean Mode Flag Proliferation**: Never bolt boolean parameters (`isOpeningBalance?: boolean`, `skipSync?: boolean`) onto existing functions to toggle behavior. Refactor into polymorphic handlers or clean interfaces.
3. **Dual Legacy / Modern Drift**: Never leave dead or un-adapted legacy branches running alongside modern implementations.
4. **Silent Error Swallowing**: Never write empty `catch (e) {}` blocks that hide underlying database or state corruption.
