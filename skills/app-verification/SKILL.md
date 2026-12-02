---
name: app-verification
description: "Stage 5 Research Funnel skill for multi-source live verification (Chrome DevTools UI, Firestore/backend data state, and self-improving verifier contracts)."
---

# Multi-Source App Verification Protocol (Stage 5)

This skill guides workers through **Stage 5 (Multi-Source Live Verification)** of the 6-Stage Research Funnel. It is executed by a fresh `flash` tier breadth agent (`gemini-4-hydrogen-medium`; Fresh-Eyes Isolation: reviewer/verifier must differ from Stage 3 implementer) with `medium` thinking effort to provide concrete empirical evidence that the implemented change functions correctly in a live runtime environment.

```mermaid
flowchart TD
    Build["Code & Tests Green\n(Passed Stage 4 Review)"] --> Isolation["Fresh-Eyes Check\n(Verifier != Stage 3 Implementer)"]
    Isolation --> Dispatcher{"Target Domain / Job Type"}

    Dispatcher -->|Frontend / UI / PWA| UI["Browser Emulation via Chrome DevTools\n(Viewport, Tap Targets, A11y, Screenshots)"]
    Dispatcher -->|Backend / DB / Rules| Backend["Data State & Rules Audit\n(Firestore Query, Security Rules, REST API)"]
    Dispatcher -->|AI / Voice / Logic| Logic["Lifecycle & Audio Pipeline Verification\n(WebAudio gestures, Token limits)"]

    UI --> Evidence["05-verification-evidence.md"]
    Backend --> Evidence
    Logic --> Evidence

    Evidence --> SelfHeal{"Gap in verifier or\nnew domain invariant?"}
    SelfHeal -->|Yes| Report["mise report --kind lesson / skill\n(Updates .cursor/skills/verify-* or lessons/)"]
    SelfHeal -->|No| PublishProof["Publish Screenshots to PR & Issue\n(mise publish-proof)"]
    Report --> PublishProof
    PublishProof --> Release["Advance to STAGE_6_RELEASE\n(L4 Production Release Gate)"]
```

---

## High-to-Low Execution Walkthrough

### 1. Fresh-Eyes Isolation & Philosophy
- **Objective Ground Truth**: Unit tests prove code does what the author thought it did. Live verification proves the software works as the operator expects in a real environment.
- **Fresh-Eyes Rule**: The verifier agent must **not** be the same agent that wrote the implementation in Stage 3. This prevents shared cognitive blind spots.

---

### 2. Multi-Source Verification Modalities

Depending on the domain and job type, the verifier must collect independent empirical proof:

#### A. Frontend, UI, and Mobile PWA Verification
1. **Local Stack Launch & Daemon Cleanup**:
   - Launch dev/preview/emulator servers via `run_command` with `IsDaemon: true` (`WaitMsBeforeAsync: 500`) and confirm health (`http://localhost:5173` or equivalent).
   - **Mandatory `manage_task(kill)` Cleanup**: As soon as browser/API checks finish, explicitly stop every launched daemon with `manage_task({ Action: 'kill', TaskId })` and confirm via `manage_task({ Action: 'list' })` that no background tasks remain running before ending your turn (prevents `agy.exe` 900s idle hangs).
   - On files `> 200` lines, always use `Select-String` / `rg -n` + ranged `StartLine` / `EndLine` `read_file`.
2. **Real Browser Automation (`chrome-devtools-mcp`)**:
   - Navigate page and inspect console logs for runtime exceptions or hydration errors.
   - **Desktop-First Framing (`1440x900`)**: All primary feature verification screenshots (`01`..`N-1`) MUST be captured at a clean Desktop viewport (`1440x900` via `resize_page({ width: 1440, height: 900 })`) so tables, multi-column cards, and modals are wide, legible, and uncramped. Reserve mobile emulation (`390x844` portrait) specifically for the dedicated Mobile Viewport screenshot (e.g. `06-*-mobile-viewport.png` or filenames matching `*mobile*` / `*pwa*` / `*portrait*`). Pure mobile-only feature proofs must pass `--mobile-only`.
   - **Windows Mobile Emulation (`390x844`)**: When verifying mobile viewports (`390x844`) on Windows desktop Chrome via `chrome-devtools-mcp`, use `emulate({ pageId, viewport: '390x844x2,mobile,touch' })` (followed by `emulate({ pageId })` to reset before subsequent desktop captures) instead of `resize_page(390, 844)` alone, because Windows desktop Chrome clamps `resize_page` width at `500px` minimum and only `emulate` activates `touch` / `(pointer: coarse)`.
   - **Active-State & Scroll-Target Framing**:
     - When proving an **inline edit or modal feature** (e.g. Category Inline Edit), take the screenshot **while the inline edit input + color swatches are actively open on screen** (or side-by-side / scrolled to the updated holding pill), NEVER after closing the modal back to the static header.
     - When proving a **table or financial statement section** (e.g. `/insights` Income Statement or Balance Sheet), **scroll the target section into the center of the viewport** before calling `take_screenshot` so the relevant rows (e.g. Operating Expenses breakdown & Investment/Asset rows) are clearly visible in the image.
   - **Chrome DevTools MCP Schema, Dialog & Path Hygiene**:
     - Always call `evaluate_script` with required numeric `pageId` and `function: "() => { ... }"` (never `script` or `expression`).
     - After triggering actions that open a native browser `alert()` / `confirm()` dialog (such as `"Seed Emulator Data"`), immediately call `handle_dialog({ pageId, action: "accept" })` before invoking `emulate`, `resize_page`, `evaluate_script`, or `take_screenshot`.
     - **Workspace-Local Temp Screenshot Staging**: Save screenshots inside workspace-local `.state/pipeline/<ticketId>/screenshots/` (never `/tmp` or outside workspace root) so `read_file` self-inspection and `mise publish-proof` never trigger `Access denied` errors.
   - **Create + Edit State-Matrix Coverage & CSS Cascade-Order Offset Assertions**:
     - Whenever a feature touches a modal, drawer, or shared form styling (e.g. `AddTransactionModal.tsx` / `.css`), verify **both Create (`Add`) and Edit (`Edit`) modes** across Desktop (`1440x900`), Tablet (`768x1024`), and Mobile (`390x844`). Verify `@media` rules are not overridden by later desktop/mode-modifier CSS (e.g. `.is-edit-mode`) and assert computed offsets fit inside container bounds.
   - **Programmatic DOM Layout & Container Overflow Telemetry Gate (Mandatory for UI/CSS)**:
     - Eye-balling screenshots alone misses horizontal clipping near container borders. After opening each key UI/modal state at `1440x900`, `768x1024`, and `390x844`, execute an `evaluate_script` bounding-box audit verifying zero viewport overflow and zero container border escaping:
       ```js
       () => {
         const vw = window.innerWidth;
         const docOverflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
         const modal = document.querySelector('[role="dialog"], .modal-content');
         const container = modal || document.body;
         const cRect = container.getBoundingClientRect();
         const clipped = [];
         for (const el of container.querySelectorAll('input, select, button, textarea, .combobox-control, .repayment-locked-field, .receivable-pill, .batch-tx-row')) {
           const r = el.getBoundingClientRect();
           if (r.width === 0 || r.height === 0) continue;
           if (r.right > cRect.right + 2 || r.left < cRect.left - 2 || r.right > vw + 1 || r.left < -1) {
             clipped.push({ tag: el.tagName, cls: el.className, left: Math.round(r.left), right: Math.round(r.right), cRight: Math.round(cRect.right), vw });
           }
         }
         return { vw, docOverflow, containerWidth: Math.round(cRect.width), clippedCount: clipped.length, clipped: clipped.slice(0, 10) };
       }
       ```
     - **Zero Silent Pass-Through Rule**: Any non-zero `docOverflow > 1` or `clippedCount > 0` (or visible clipping in `read_file` screenshot review) MUST fail Stage 5 immediately — NEVER mark a clipped or overflowing UI screenshot as `PASS` or wave it away as "pre-existing".
   - **Mandatory Visual Self-Inspection**:
     - After taking each screenshot with `take_screenshot`, the verifier MUST call `view_file` (`read_file`) on the saved `.png` file to visually inspect what was actually captured and verify that the target UI element AND its outer container borders are cleanly visible, legible, unclipped, and not cut off before running `mise publish-proof`.
   - Interaction testing: click tap targets, fill input forms, and verify ARIA accessibility (`a11y-debugging`).

#### B. Backend, Data Store, and Security Rules Verification
1. **Database Assertions**:
   - Query Firestore or database collections using MCP tools (`firestore_query_collection`) to verify documents and subcollections conform strictly to the schema.
   - Verify security rules allow intended user operations and strictly deny unauthorized cross-tenant reads or writes.
2. **API & Server Health**:
   - Verify network request status codes (`list_network_requests`), response payloads, and latency headers.
3. **Mixed Legacy + Modern Schema Verification (`rules/schema-migration-hygiene.md`)** *(when persisted schemas change)*:
   - Seed **mixed legacy** (omitting all new optional fields) **+ modern** fixtures in the emulator/database and verify **Read**, **Edit**, **Delete**, and **Duplicate** flows end-to-end.
   - Confirm unambiguous UI badges/confirmations for legacy records, mixed-era invariant conservation, and updated security rules / composite indexes.

#### C. AI & Multimodal Invariants
1. **Audio & Voice**: Verify WebAudio gestures (`primeMicrophoneStream()`) comply with browser auto-play policies.
2. **Context & Token Hygiene**: Confirm LLM calls maintain token limits and handle structured output schema validation.

#### D. Numeric, Duration & Table Consistency Gate
1. **Input vs Rendered Alignment**:
   - Cross-check that CLI flag inputs (e.g., `--ttl 3h20m`) strictly match rendered outputs in status tables, briefings, and summaries (e.g., `~200m`, never `~20m` from naive single-token matching).
2. **Invalid Input Guardrails**:
   - Verify that invalid CLI inputs, flags, or durations exit non-zero with an actionable tooltip rather than silently falling back to defaults.
3. **Table & Schema Precision**:
   - Ensure table columns, percentages, and timestamps accurately reflect underlying runtime state.

---

### 3. Universal Execution & Visual Verification Completeness + Unverifiable Gap Self-Improvement Loop

1. **Verify Everything Verifiable (Safe + Fast)**:
   - Every change that can be verified through actual execution testing or visual browser inspection—including post-Stage-5 UI/CSS polish commits, CLI flags, or database mutations—MUST undergo live execution/visual verification before advancing to `STAGE_6_RELEASE` or presenting `L4_PRODUCTION_RELEASE_GATE`.
2. **Explicit Unverifiable Gap Accounting & Best-Effort Surrogates**:
   - Whenever an aspect of a change cannot be verified directly in the local runtime (e.g., third-party production webhook callbacks, hardware-only sensors, external cloud IAM policies), the verifier MUST:
     a) Explicitly document the gap under `## 3. Unverifiable Gaps, Best-Effort Surrogates & Verifier Self-Improvement` in `05-verification-evidence.md` (never silently skip it).
     b) Construct and run the strongest **best-effort surrogate verification** available (e.g., local mock payload replay, contract test, or emulator rule simulation).
     c) Trigger the **Self-Improvement Loop** via `mise report` to add a deterministic verification harness or alternative verification method for future runs.

### 3.1 Self-Improving Verifier Contract

When live verification discovers a runtime failure, an unexpected edge-case, or a blind spot in the project's verifier script (e.g. `.cursor/skills/verify-expense-tracker/SKILL.md`), the worker has an obligation to heal the station:
1. File a report using the `mise` CLI:
   ```bash
   node bin/mise.mjs report --worker app-verifier --domain <DOMAIN> --kind lesson --title "Domain Invariant: <Title>" --target "lessons/<DOMAIN>.md" --content "<Details>" --why "<Root Cause>"
   ```
2. Or update the domain verification skill to include this test in future automated sweeps.

---

### 4. Output Specification (`05-verification-evidence.md`)

The worker writes `.state/pipeline/<ticketId>/05-verification-evidence.md`:

```markdown
# Live Verification Evidence: <Ticket ID>

## 1. Environment & Setup
- Local Server URL: `http://localhost:5173`
- Verifier Agent ID: `agent-verifier-002` (Verified != `agent-impl-001`)

## 2. Multi-Source Verification Results
### UI / Browser Automation
- [x] Responsive layout verified at 375x812 (iPhone) and 1440x900 (Desktop).
- [x] Zero uncaught exceptions in console logs.
- [x] Screenshots captured: `.state/pipeline/<ticketId>/screenshots/mobile-view.png`.

### Backend & Data State
- [x] Firestore collection queried: Document ID `xyz` validated with expected schema.
- [x] Security rule boundaries confirmed for unauthenticated caller.

## 3. Discovered Lessons or Verifier Improvements
- None (or link to `mise report` filed).
```

---

### 5. Visual Proof Publication to GitHub PR & Issue (`mise publish-proof`)

Whenever Stage 5 verification captures UI screenshots or visual artifacts:
1. **Conditional Ownership (`PR exists` vs `PR not yet created`)**:
   - **If a GitHub PR already exists** (`prNumber` known/open): `app-verifier` publishes directly using `node bin/mise.mjs publish-proof` (which uploads to orphan branch `verification-assets`, posts/upserts PR + Issue comments, and stamps `proofPublished` into `.state/pipeline/<ticketId>/manifest.json`).
   - **If no PR exists yet**: `app-verifier` stages all validated `.png` screenshots in workspace-local `.state/pipeline/<ticketId>/screenshots/`, documents them in `05-verification-evidence.md`, and hands off cleanly to `sous` so `sous` executes `gh pr create -> node bin/mise.mjs publish-proof -> L4_PRODUCTION_RELEASE_GATE` (advancing Stage 5 without `proofPublished` emits a `[PROOF GATE]` warning reminding `sous`).
2. **Automated Quality & Duplicate Guardrails**:
   - `mise publish-proof` executes `validateProofImages` to enforce hard invariants:
     - **No Duplicate Screenshots**: Rejects identical SHA-256 digests across proof images. Every screenshot must prove a distinct UI state.
     - **Minimum Viewport Dimensions**: Rejects broken or tiny crops (`width < 320` or `height < 480`).
     - **Desktop-First Primary Invariant**: Non-mobile-named screenshots must have `width >= 1024` unless `--mobile-only` is explicitly specified for mobile-only features. Mobile viewport screenshots (`390x844` or filenames matching `*mobile*` / `*pwa*` / `*portrait*`) are first-class and accepted.
3. **Idempotent Comment Upsert Support**:
   - `publish-proof` checks existing PR/Issue comments. If a comment starting with `## 📸 Live Verification Proof (${ticketId})` already exists, it updates the comment in-place via GitHub API `PATCH /repos/:owner/:repo/issues/comments/:id` instead of polluting threads with duplicate comments.
4. The verification proof command:
   ```bash
   node bin/mise.mjs publish-proof --domain <DOMAIN> --ticket <TICKET_ID> --images-dir <PATH_TO_SCREENSHOTS> --pr <PR_NUMBER> --issue-number <ISSUE_NUMBER> --summary "<Detailed description of what the screenshots prove>"
   ```
5. Verify that the visual gallery table and full-resolution images render cleanly on both GitHub pages when published directly, or confirm `[PROOF GATE]` handoff to `sous` in `05-verification-evidence.md`.

---

### 6. Gate Advancement Protocol

Advance the stage upon complete evidence gathering:

```bash
node bin/mise.mjs pipeline --ticket <TICKET_ID> --stage STAGE_5_VERIFICATION --summary "Completed empirical multi-source verification" --agent <VERIFIER_AGENT_ID>
```

This automatically transitions the ticket to `STAGE_6_RELEASE` and triggers `L4_PRODUCTION_RELEASE_GATE`.
