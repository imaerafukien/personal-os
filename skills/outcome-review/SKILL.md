---
name: outcome-review
description: "Review a change against the outcome its originator described, not just the diff. Walks the setup and the user journey literally (including off-script turns), finds unchanged code whose exposure the change increased, finds missing obligations created by new declarations, attacks domain invariants, audits every verification claim against executed proof, and re-checks review-driven fixes. Use for 'outcome review', 'does this deliver the vision', 'review against the issue', 'what did the review miss', or before merging a feature PR that implements a user-facing story."
---

# Outcome Review

Other reviews ask *"is this diff good code?"*. This one asks *"does the outcome the originator described actually happen, every time, in the real environment, for a real first-time user, and is there proof?"*

Most of what this catches is invisible from the diff:
- unchanged code that now runs more often or in new states
- code that should exist but doesn't
- claims that were never executed
- fixes from earlier reviews that undid the vision

Run it alongside `interrogate` / `code-review`, not instead of them. Do NOT auto-apply changes. The deliverable is a report.

## Step 1, Anchor on the originator's words

Collect, in this priority order:
1. The **originating request**: the issue, ticket, spec, or the user's message. Quote the outcome-defining parts **verbatim** (dialogues, "I want to…", acceptance criteria).
2. The change: `git diff <base>...HEAD`, the commit list, the PR body.
3. **What was actually executed**: the conversation transcript, CI logs, test output. Note whether you have this. If you don't, say so; the Evidence lens will be partial.
4. **Whether the stack can be run locally** (dev server, emulators, test harness, verification skill). Record the command. Step 4 depends on it.

The PR description is the author's *claim*, not the intent. If the originating request is missing or vague, ask the user for it before continuing. Without it, this review collapses into a normal code review.

## Step 2, Write the setup walk and the journey script

**Setup walk (before step 1).** List everything that must already be true for the happy path to work: accounts, settings, defaults, permissions, data, install steps, feature flags. For each one, write how a **first-time user** gets there and how they would find out they need to. A happy path that only works after an undiscoverable setup step is a finding.

**Journey script.** From the verbatim outcome, write the journey as numbered **user actions and system responses**, as concretely as a test script, counting every interaction (tap, keystroke, wait, permission prompt).

Then add **off-script branches**. Always consider:
- **Correct**: the user changes a value mid-flow.
- **Cancel / decline**: the user backs out at each step.
- **Repeat / retry**: the same action twice, a double tap, two paths to the same action at once, a network retry.
- **Fail**: denied permission, offline, timeout, empty input, missing setup.
- **Second time / returning user**: state from the previous run is still around.
- **Real environment**: the actual device, browser, install mode, viewport, locale the originator implied.

Keep both. Every lens uses them.

## Step 3, Run the lenses (blind first pass)

Read `references/lenses.md` for the probes behind each lens. Not every lens applies to every change. Say which you skipped and why.

1. **Journey walk**: execute the setup walk and the script against the code. Where does the experience diverge from the verbatim outcome? Count the interactions versus what the originator implied.
2. **Exposure shift**: for every changed condition, default, guard, threshold, or entry point, list the existing code that now runs *more often, in new states, or from new callers*. Re-judge that code's known gaps at the new exposure.
3. **Promise → obligation**: for every new declaration (config flag, manifest/meta entry, schema field, API contract, magic value, permission), list what it obligates elsewhere and search for where that's fulfilled. A missing fulfillment is a finding.
4. **Domain invariants**: state the 1–3 rules this domain must never break (e.g. money: one intent → exactly one record; auth: no privilege without check; data: no silent loss). Try to break each across the off-script branches.
5. **Evidence audit**: list every claim of working behavior (PR body, summaries, comments). Find the executed command and output behind each, and place it on the evidence ladder below. Then ask **where the behavior lives** (prompt/LLM, CSS on a device, DB rules, a third party, the OS) and whether any proof touched that layer. Check that proof was captured **after** the final relevant commit.
6. **Fix regression**: identify changes made *in response to* earlier reviews or feedback. Re-run the journey walk on each one. Review fixes get less scrutiny than original code, and they can quietly undo the vision.
7. **Environment fit**: is every new artifact placed, named, and configured where its runtime discovers and honors it (loader paths, discovery dirs, build inclusion, platform-specific behavior of new runtime surfaces)? For CSS grids/flex layouts with state modifiers (e.g., `.is-edit-mode`), confirm desktop multi-column track rules cannot out-specify mobile `@media` rules and verify responsive `minmax(0, 1fr)` / `box-sizing: border-box` parity across viewport sizes.
8. **Numeric, Duration & Table Consistency Gate**: cross-check that CLI flag inputs (e.g., `--ttl 3h20m`) strictly match rendered outputs (e.g., `~200m`, never `~20m` from naive single-token matching). Verify that duration calculations, unit conversions, and table column numbers align accurately with inputs, and that invalid CLI inputs exit non-zero with an actionable tooltip rather than silently falling back.
9. **Maintainability, Deep Modules & Docstrings Gate (`codebase-design`)**:
   - Audit module design using the `codebase-design` vocabulary (**module**, **interface**, **implementation**, **depth**, **seam**, **adapter**, **leverage**, **locality**). Flag shallow pass-through wrappers or leaky seams, and never penalize cohesive deep modules for file line count.
   - Verify every module header and function adheres to the Tiered Semantic Docstring Standard (`@purpose` mandatory; `@primitive`, `@invariant`, `@sideEffects`, `@whyNot` conditional).
   - **Missing Docstrings Bounce Routing**: Immediately bounce missing `@purpose` docstrings directly back to Stage 3 (`flash-implementer`) via `status: BOUNCED_TO_IMPLEMENTER` without Operator interruption.
10. **Schema Migration & Backward-Compatibility Gate (`rules/schema-migration-hygiene.md`)** *(when persisted schemas change)*:
    - **Legacy Fixture Exit Criterion**: Require at least one passing automated test per named legacy document shape (omitting all new optional fields) across **Read**, **Edit**, **Delete**, and **Duplicate** paths before merge.
    - **Zero Runtime Guess-Linking**: Confirm write, edit, and delete paths never heuristically infer missing foreign keys (no fuzzy `date + amount + note` matching) and instead run deterministic, non-destructive fallbacks.
    - **User-Error & Double-Adjustment Attack**: Attack every named legacy state for double-adjustment (e.g., double-refunding an account across two screens), silent omission, and unambiguous UI badges/confirmations where legacy records behave differently.
    - **Mixed-Era Invariants & Rollout Safety**: Confirm coexisting legacy and modern records conserve domain invariants (`cleanFirestoreData`/`deleteField` hygiene, stale-tab safety, security rules, and composite indexes).

**Blind dispatched passes (`mise dispatch`).** For large changes, split lenses across parallel blind worker dispatches via `node bin/mise.mjs dispatch --worker outcome-reviewer --intent "Blind fresh-eyes outcome lens pass (pro/high)"` (prefer dedicated pinned profiles over UI subagents): (1+6), (2+4), (3+7), (5). Each dispatched worker prompt contains **only**:
- the verbatim anchor
- the setup walk and the journey script
- the lens probes from `references/lenses.md`
- pointers to the diff and the evidence sources

Do **not** put suspected findings, leading questions, or conclusions in the prompts. Phrases like "notice that X is broken" or "does file Y handle Z?!" turn discovery into confirmation and hide what the lenses would have missed.

Write your own hypotheses down separately **before** the dispatched blind passes report. After they report, check each hypothesis yourself, and record which ones the blind pass found independently. That ratio tells you how well the lenses are working.

## Step 4, Prove the top finding

If Step 1 found a runnable stack, raise **at least the highest-severity finding** (or the core outcome claim, if no P1 exists) to evidence level 4. Write the smallest script or test that drives the real code at the layer where the behavior lives, for example a two-turn API conversation that asserts exactly one record. Run it and paste the output. If you can't, say why and leave the finding at its current level.

## Evidence ladder

Rate each claim and each finding by how far down it got:

1. **Asserted**: someone said so. Worth nothing alone.
2. **Pointed**: a real `file:line`.
3. **Traced**: the execution path walked step by step.
4. **Executed**: a test or script that runs the real code at the layer where the behavior lives.
5. **Reproduced**: observed in the running system, in the originator's environment.

A claim with no matching command or output is **unverified**, whatever the summary says. A unit test proving a layer below where the behavior lives is level 2–3 for that behavior, not 4.

## Step 5, Judgment

- **Compare to current behavior.** Every finding must state what users get *today* on the base branch or in production. A finding counts only if the change makes the outcome worse than today, fails to deliver what the anchor asked for, exposes existing broken code on a user path this change ships (`Edit Transaction` modal overflow, broken responsive layout on touched screens), or puts existing code on a path where its old gaps now matter (Lens 2). Unrelated untouched behavior identical to today is **Noted**, not a finding — **never mark a broken visual layout on the screen under review as passing**.
- **Severity:**
  - **P1**: blocks the anchored outcome, breaks a domain invariant, fires on every happy-path run on a platform the anchor names, **or the core outcome is unproven** (its main-journey claim is below level 4 and no runnable proof exists in the change).
  - **P2**: degrades the outcome on the main journey, or blocks an off-script branch.
  - **P3**: fit and finish.
- **"Unchanged file" is never a dismissal reason on its own.** Dismiss only after showing the change doesn't alter that code's exposure.
- **A single-source finding that breaks a domain invariant is not down-weighted** for lack of consensus.
- Prefer findings with a concrete journey step and a concrete execution path over hypotheticals. Trace before reporting.
- Name what is good. If the outcome is delivered and proven, say so plainly. Don't pad the report.

## Output format

### Anchor
> Verbatim outcome quote(s), with the source.

### Setup and Journey
- A setup table: **Precondition | How a first-time user gets there | Discoverable? ✅ / ⚠️ / ❌**
- A journey table with one row per step: **Step | Expected (from the anchor) | Actual | Today (base branch) | Status ✅ / ⚠️ / ❌ | Interactions**, plus the off-script rows that matter.

### Findings
Group as **P1**, **P2**, **P3**. For each: lens, journey step, `file:line`, behavior today vs. after the change, evidence level, why it was easy to miss, and the cheapest fix or proof.

### Proof
The Step 4 script, the command, and its output. Or why it couldn't run.

### Evidence gaps
Each claim → its evidence level → the cheapest command that would raise it to level 4. Unproven core-outcome claims also appear under Findings as P1.

### Blind-pass calibration
The lead's hypotheses written before the dispatched blind passes reported → found independently? (yes / partial / no). New findings the lead hadn't hypothesized.

### Process notes
Which earlier review or verification step should have caught each P1/P2, and the one-line rule change that would have caught it. Feed these back into the relevant skill or rule.
