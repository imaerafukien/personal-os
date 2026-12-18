---
name: context-enrichment
description: Stage 1 Research Funnel skill for broad context scoping, external documentation crawling, domain lessons distillation, and executive alignment briefing.
---

# Context Enrichment Protocol (Stage 1)

This skill guides workers through **Stage 1 (Context Enrichment)** of the 6-Stage Research Funnel. It is executed by Neon breadth models (`gemini-4-neon-low` for fast scoping, or `neon-high-researcher` on `gemini-4-neon-high` for deep frontier architecture teardowns) to explore broad context before any technical design or code is written.

```mermaid
flowchart TD
    Ticket["Linear / GitHub Ticket"] --> Scoping["1. Broad Scoping & Invariant Review"]
    Scoping --> Crawl["2. Domain Docs & SWE Best Practices Crawl"]
    Crawl --> Brief["3. Synthesize 3-Pillar Executive Brief"]
    Brief --> Gate["GATE_1_EXECUTIVE_ALIGNMENT\n(sous presents to Operator)"]

    subgraph Pillars ["3 Executive Brief Pillars (01-context-enrichment.md)"]
        P1["1. The Issue\n(High-Level Context & Impact)"]
        P2["2. Initial Planned Changes\n(First-Principles Approaches)"]
        P3["3. Potential Pitfalls\n(Blast Radius & Invariants)"]
    end

    Brief --> Pillars
```

---

## High-to-Low Execution Walkthrough

### 1. User Journey & Strategic Context
Before diving into technical code or schemas, an autonomous worker must understand the operator's end goal and the user experience implications of the ticket. The worker operates from the outer loop:
1. **User Impact**: What user capability, system reliability, or business goal does this ticket serve?
2. **First-Principles Alignment**: Why does this need to be built now, and what are the simplest foundational assumptions?
3. **Executive Check**: Provide the operator with clear visibility and high-level decision forks before committing engineering resources.

---

### 2. Module & Data Sources

Workers must systematically review five primary sources:
1. **Repository & Architecture (Ranged Reads)**:
   - Inspect existing domain code and standards (`CONTRIBUTING.md`, `SPECS.md`, `README.md`, `firestore.rules`).
   - On files `> 200` lines, run `Select-String` / `rg -n` first and use ranged `StartLine` / `EndLine` `read_file` calls (`<= 150` lines per read) instead of reading entire files.
2. **Domain Lesson Memory**:
   - Read `lessons/<DOMAIN>.md` (e.g. `lessons/EXP.md` for Leaf-Account Default Invariants, WebAudio prime gestures, and Spec hygiene).
3. **External Documentation**:
   - Crawl and reference official platform documentation defined in `DOMAIN_REGISTRY.externalDocs` (e.g., `https://adk.dev` and `https://firebase.google.com/docs` for `EXP`).
4. **Modern Software Engineering Standards**:
   - Evaluate maintainability, loose coupling, strict typing, and runtime predictability.
5. **Empirical Local CLI & Runtime Probe Gate**:
   - Whenever a ticket integrates with a local CLI binary, SDK, or runtime tool (such as `agy`, `firebase`, `gh`, `node`, etc.), the worker MUST execute `<cli> --help`, inspect subcommands and flags (`--output-format json`, `--json`, `/usage`, etc.), and run safe read-only empirical probes locally BEFORE concluding from external web documentation that a capability does not exist.
6. **Primitive Straining Audit & Branch by Abstraction**:
   - Audit whether the requested capability forces existing domain primitives (entities, state models, schemas) beyond their semantic boundaries by adding boolean mode flags or polymorphic workarounds. If strained, scope a *Branch by Abstraction* evolution instead of bolting on temporary flags.

---

### 3. Output Specification (`01-context-enrichment.md` — `<= 8 KB` Budget)

- **Compact Handoff Budget (`<= 8 KB`)**: Keep `01-context-enrichment.md` concise (`<= 8 KB`) using bullet points, structured markdown tables, and `path#Lstart-Lend` pointers instead of pasting raw code dumps or multi-paragraph prose.

The worker writes `.state/pipeline/<ticketId>/01-context-enrichment.md` with the following mandatory sections:

#### Pillar 1: The Issue (High-Level Context & Impact)
- Plain English explanation of the problem or opportunity.
- Scope of the problem: who is affected and when.
- Quantitative or qualitative impact on the product or station.

#### Pillar 2: Initial Planned Change(s) (Approaches & First-Principles Rationale)
- Two or three viable high-level approaches (e.g. client-side computation vs. cloud functions vs. offline cache).
- First-principles trade-off analysis: pros, cons, and performance implications.
- Recommended path with technical justification.

#### Pillar 3: Potential Pitfalls & Blast Radius
- Relevant domain invariants from `lessons/<DOMAIN>.md`.
- Blast radius: which collections, stores, components, or sibling domains could be impacted.
- Migration risks, security implications, or external dependency failures.

### Empirical CLI & Runtime Probes Executed
- When local CLIs, SDKs, or runtimes are in scope (e.g. `agy`, `firebase`, `gh`, `node`), include an explicit section listing the exact commands run locally, flags discovered (e.g. `--output-format json`, `--json`, `/usage`), and observed outputs or output schemas.
- Documents empirical proof of runtime capabilities discovered before finalizing approaches.

#### Executive Alignment Questions for `sous`
- Concise, non-technical decision questions that `sous` can present directly to the Operator (e.g. *"Do you prefer instant optimistic UI updates with eventual rollback, or a blocking modal during financial reconciliations?"*).

---

### 4. Gate Advancement Protocol

When research and the artifact are complete, advance the pipeline stage using `mise`:

```bash
node bin/mise.mjs pipeline --ticket <TICKET_ID> --domain <DOMAIN> --stage STAGE_1_CONTEXT --summary "Completed broad context scoping and 3-pillar executive brief"
```

This halts the ticket at `GATE_1_EXECUTIVE_ALIGNMENT` until `sous` records the operator's decision.
