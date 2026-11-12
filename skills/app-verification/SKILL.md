---
name: app-verification
description: Stage 5 Research Funnel skill for multi-source live verification (Chrome DevTools UI, Firestore/backend data state, and self-improving verifier contracts).
---

# Multi-Source App Verification Protocol (Stage 5)

This skill guides workers through **Stage 5 (Multi-Source Live Verification)** of the 6-Stage Research Funnel. It is executed by a fresh `pro` tier agent (Fresh-Eyes Isolation: reviewer/verifier must differ from Stage 3 implementer) with `high` thinking effort to provide concrete empirical evidence that the implemented change functions correctly in a live runtime environment.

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
1. **Local Stack Launch**: Confirm the local preview or dev server is healthy (`http://localhost:5173` or equivalent).
2. **Real Browser Automation (`chrome-devtools-mcp`)**:
   - Navigate page and inspect console logs for runtime exceptions or hydration errors.
   - Mobile and Desktop emulation: test responsive breakpoints (375px mobile vs 1280px desktop).
   - Capture snapshots: take DOM snapshots (`take_snapshot`) and visual screenshots (`take_screenshot`).
   - Interaction testing: click tap targets, fill input forms, and verify ARIA accessibility (`a11y-debugging`).

#### B. Backend, Data Store, and Security Rules Verification
1. **Database Assertions**:
   - Query Firestore or database collections using MCP tools (`firestore_query_collection`) to verify documents and subcollections conform strictly to the schema.
   - Verify security rules allow intended user operations and strictly deny unauthorized cross-tenant reads or writes.
2. **API & Server Health**:
   - Verify network request status codes (`list_network_requests`), response payloads, and latency headers.

#### C. AI & Multimodal Invariants
1. **Audio & Voice**: Verify WebAudio gestures (`primeMicrophoneStream()`) comply with browser auto-play policies.
2. **Context & Token Hygiene**: Confirm LLM calls maintain token limits and handle structured output schema validation.

---

### 3. Self-Improving Verifier Contract

When live verification discovers a runtime failure, an unexpected edge-case, or a blind spot in the project's verifier script (e.g. `.cursor/skills/verify-expense-tracker/SKILL.md`), the worker has an obligation to heal the station:
1. File a report using the `mise` CLI:
   ```bash
   node bin/mise.mjs report --worker pro-coder --domain <DOMAIN> --kind lesson --title "Domain Invariant: <Title>" --target "lessons/<DOMAIN>.md" --content "<Details>" --why "<Root Cause>"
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

Whenever Stage 5 verification captures UI screenshots or visual artifacts, `app-verifier` must publish them directly to GitHub:
1. Proof screenshots must be uploaded to the dedicated orphan git branch `verification-assets` via `mise publish-proof`. This ensures the assets are permanent, publicly viewable, and rendered inline without polluting the working tree or commit history of `main`/`staging`.
2. The verification proof comment must be posted on both the active Pull Request and the linked GitHub Issue:
   ```bash
   node bin/mise.mjs publish-proof --domain <DOMAIN> --ticket <TICKET_ID> --images-dir <PATH_TO_SCREENSHOTS> --pr <PR_NUMBER> --issue-number <ISSUE_NUMBER> --summary "<Detailed description of what the screenshots prove>"
   ```
3. Verify that the visual gallery table and full-resolution images render cleanly on both GitHub pages before advancing to Stage 6.

---

### 6. Gate Advancement Protocol

Advance the stage upon complete evidence gathering:

```bash
node bin/mise.mjs pipeline --ticket <TICKET_ID> --stage STAGE_5_VERIFICATION --summary "Completed empirical multi-source verification" --agent <VERIFIER_AGENT_ID>
```

This automatically transitions the ticket to `STAGE_6_RELEASE` and triggers `L4_PRODUCTION_RELEASE_GATE`.
