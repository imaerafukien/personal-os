# EXP Domain Technical Lessons & Invariants

This document captures architectural invariants, hard-won debugging lessons, and domain standards for `EXP` (`expense-tracker`), distilled from feature pull requests, outcome reviews, and issue delivery (notably PR #11 / Linear `AGE-6` / GitHub #10 and PR #18 / Linear `AGE-7` / GitHub #12).

```mermaid
flowchart TD
    UserTap["1. User Tap Voice Record Bar"] --> Prime["primeMicrophoneStream() (Sync Gesture)"]
    Prime --> Drawer["Open AiChatDrawer & Connect Gemini Live"]
    Drawer --> ParsedTx["Gemini Parses Spoken Expense"]
    ParsedTx --> Staging["Staging Screen (Review & Edit)"]
    Staging --> DefaultLeaf{"Target Account Selected?"}
    DefaultLeaf -->|No| FallbackLeaf["Auto-select isDefault Leaf Account\n(Never Parent Group Header)"]
    DefaultLeaf -->|Yes| ValidLeaf["Confirm Account is Leaf Node"]
    FallbackLeaf --> Commit["Commit Transaction to Firestore"]
    ValidLeaf --> Commit
```

---

## 1. Leaf-Account Default Invariant

### High Level Context
In `EXP`, accounts are organized hierarchically: Parent Group Headers (e.g., `Cash`, `Banks`, `Credit Cards`, `Investments`) contain one or more individual Leaf Accounts (e.g., `Wallet`, `BPI Checking`, `UnionBank Miles`, `MP2 Savings`). 

### Technical Specifics & Domain Invariant
- Setting `isDefault: true` is strictly forbidden on parent group headers.
- Only a **leaf account** (an account holding transactions and an actual balance) can be marked as default.
- If a user triggers a 1-tap voice expense without explicitly selecting an account, the transaction engine resolves the active default leaf account. If an account group header is mistakenly selected or flagged as default, balance rollups and double-entry bookkeeping corrupt account trees.
- **Rule**: Validation schema and Firestore security rules must enforce `isDefault === false` for any account object with `isGroupHeader: true` or `parentAccountId` adjacency (legacy `children[]` checks were deleted in AGE-60).

---

## 2. Mobile WebAudio Gesture Invariant

### High Level Context
Mobile web browsers (iOS Safari, Android Chrome, and installed PWAs) strictly gate access to the microphone and WebAudio context behind explicit, synchronous human gestures.

### Technical Specifics & Latency Optimization
- Asynchronous delays (such as `await fetch()`, `setTimeout()`, or asynchronous component mounting) disconnect the user gesture token from the browser security sandbox.
- When the user taps the floating 1-tap voice record bar, `primeMicrophoneStream()` must run **synchronously** within the direct pointer event handler before opening `AiChatDrawer` or initiating WebSocket handshakes.
- Once the audio stream is primed, audio chunks are streamed to Gemini Live API without triggering browser audio permissions re-prompts or silent stream dropouts.

---

## 3. Spec Hygiene & Documentation Alignment

### High Level Context
As an external user-facing product, `EXP` maintains user-facing product specs in `SPECS.md` and contribution rules in `CONTRIBUTING.md`.

### Technical Specifics & Autonomy Boundaries
- Whenever a new feature story is implemented (such as `F14: Mobile App & 1-Tap Voice Flow`), `SPECS.md` must be updated alongside code changes to document functional behaviors, audio flow guarantees, and staging state machines.
- Because `EXP` is `userFacing: true`, autonomous workers can draft branches, write tests, and run `outcome-review`, but merging to production requires an explicit `L4` human gate.

---

## 4. Full-Stack Production & Staging Deployment Invariant (`deploy.ps1`)

### High Level Context
`EXP` (`expense-tracker`) is a dual-tier application consisting of a React/Vite frontend on Firebase Hosting (`https://meowie-accounts-b85ee.web.app`) and an Express/ADK MCP backend on Google Cloud Run (`expense-tracker-mcp` / `expense-tracker-mcp-staging`), with local development `.env.local` pointing to local emulators (`VITE_USE_FIREBASE_EMULATOR=true`, `VITE_MCP_SERVER_URL=http://localhost:8080`).

### Technical Specifics & Domain Invariant
- Never deploy `EXP` using bare `npm run build && npx firebase deploy --only hosting`. A bare build/deploy skips the Cloud Run MCP backend (`mcp-server`) and risks baking `.env.local` development variables into `dist/` if `.env.production` is out of sync.
- **Mandatory Deployment Commands**:
  - **Staging**: `.\deploy.ps1 -Environment staging` (deploys `expense-tracker-mcp-staging` to Cloud Run, temporarily swaps `.env.local` with staging config during `npm run build` and restores `.env.local`, deploys `firestore:rules` & `firestore:indexes`, and deploys to the `staging` Firebase Hosting channel).
  - **Production**: `.\deploy.ps1 -Environment prod` (deploys `expense-tracker-mcp` to Cloud Run, swaps `.env.local` with production config during `npm run build` and restores `.env.local`, deploys `firestore:rules` & `firestore:indexes`, and deploys to `live` Firebase Hosting).

---

## 5. Verification Commands & Quality Gates
- **Project Verification**: `npm run check-all && npm run build` (runs linting, TypeScript compiler, and Vite production bundle).
- **Investment & Debt Unit Tests**: `npm test` (proportional share allocation, crypto fractions, XIRR bounds, trailing 12m dividend yield, linked debt/receivable balance deltas, and Shopwise split receivable reconciliation).
- **Mandatory Review**: Run `outcome-review` against user journey, off-script flows, and leaf account invariants before PR sign-off.

---

## 6. Responsive CSS Mode-Parity & DOM Overflow Verification Gate

### High Level Context
Modals and forms that share desktop grid markup with state modifiers (such as `.batch-table.is-edit-mode .batch-tx-row` in `AddTransactionModal.css`) silently break mobile and tablet viewports if high-specificity desktop column rules override lower-specificity `@media` overrides. Pure screenshot visual checks miss right-edge clipping unless backed by DOM bounding-box assertions.

### Technical Specifics & Prevention Rules
- **CSS Specificity Parity**: Scope multi-column desktop CSS Grid rules inside `@media (min-width: 961px)` (or override identical modifier specificity inside every breakpoint) and use `minmax(0, 1fr)` track sizing plus `width: 100%; max-width: 100%; box-sizing: border-box;` on mobile modals (never `width: 100vw` inside padded overlays).
- **Create + Edit State Matrix**: Always test both Create (`Add`) and Edit (`Edit`) modal states across Desktop (`1440x900`), Tablet (`768x1024`), and Mobile (`390x844`).
- **Programmatic DOM Overflow Telemetry**: Every Stage 5 verification run must assert `document.documentElement.scrollWidth <= window.innerWidth + 1` and verify via `getBoundingClientRect()` that zero controls escape their parent card/modal container before marking any UI check passing.

---

## 7. Desktop CSS Grid Min-Track Sum & SOA Badge Containment Invariant

### High Level Context
Expanding column minimums inside desktop CSS Grid modals or rendering long transfer/category badge labels inside fixed-width ledger tables can silently push controls past container boundaries (for example, Create Mode grid tracks overflowing the `1062px` inner modal width, or unbounded badges widening Statement of Accounts columns).

### Technical Specifics & Domain Invariant
- **Desktop Grid Min-Track Budget (`<= 1062px`)**: Inside `@media (min-width: 961px)` in `src/components/AddTransactionModal.css`, `.batch-tx-row` column track minimums plus `gap` totals (`7 * 0.65rem = 72.8px` across 8 Create Mode columns) must remain `<= 1062px` (`modal-content.batch-modal-content` inner width, enforced by **Test 9** in `test/modalCssLayout.test.mjs`).
- **SOA Badge & Wrapper Containment**: Inside `src/components/SheetLedger.css`, `.account-badge` and `.category-badge` inside `SheetLedger` must keep `max-width: 100%` (with ellipsis truncation) alongside `.sheet-grid-wrapper` (`position: relative`), `.sheet-sr-only` (`left: 0`), and `.sheet-table` (`table-layout: fixed`) so long labels truncate cleanly within their column bounds (enforced by **Test 8** in `test/modalCssLayout.test.mjs`).

---

## Unique Asset/Liability Group Header Keys in Account Comboboxes

In buildAccountSelectOptions (src/utils/accountHierarchy.ts:233,259), prefix Liquid Asset vs. Liability parent group header IDs distinctly (e.g., account-group-asset-... and account-group-liability-...) so a parent account group spanning both asset and credit-card children never produces duplicate React keys when Combobox Browse Mode renders all sections together.

---

## Windows Mobile Emulate and Multi-Timezone Clock Verification Invariant

On Windows Chrome DevTools MCP, resize_page clamps viewport width near 500px; always use emulate(viewport='390x844x2,mobile,touch') for 390x844 mobile verification and clear via emulate() + resize_page(1440, 900) before desktop capture. For non-local timezone boundary testing (e.g., UTC midnight rollover), pair live local runtime verification with TZ/injected-Date unit tests in test/accountingPeriod.test.mjs.

---

## Vertical Modal Overflow and Combobox Popover Containment Gate

Modals containing Combobox dropdowns must scroll on the overlay (.inv-modal-overlay overflow-y: auto) with overflow: visible and margin: auto on the modal card (matching AddTransactionModal.css), and mobile @media (max-width: 540px) padding/gaps must fit modal action buttons cleanly above MobileBottomNav (y < 780px on 390x844). Stage 5 DOM telemetry must assert vertical unclipped submit buttons (submitRect.bottom <= modalRect.bottom) and unclipped open [role='listbox'] popovers in addition to horizontal bounds.

---

## Direct Production Rollout After Stage 5 Verification Gate

For EXP (small active user base), rely primarily on the Stage 5 multi-source live verification gate (Firebase Emulators + Chrome DevTools Desktop/Tablet/Mobile + programmatic DOM telemetry) rather than mandatory Staging deploys. At L4_PRODUCTION_RELEASE_GATE, default directly to squash-merging verified PRs to main and running .\deploy.ps1 -Environment prod (keeping .\deploy.ps1 -Environment staging optional on explicit operator request).

---

## EXP Verification Stack Port-Collision Isolation (--vite-port Fallback)

When another local workspace already binds Vite default port 5173, verify-stack.mjs launch exits 1 rather than colliding. Support an optional --vite-port <port> (or launch Firebase Emulators + MCP Server + Vite on an alternate free port such as 5174) so Stage 5 verification never interrupts concurrent dev servers on 5173.

---

## FormulaBar URL-Synced Input Typing Invariant (press_key vs Rapid fill/type_text)

In src/pages/Dashboard.tsx, FormulaBar filterQuery is controlled directly from React Router useSearchParams (searchParams.get('q')) and updated synchronously via setSearchParams(..., { replace: true }) on every onChange. Rapid 0ms Chrome DevTools MCP fill() or type_text() drops intermediate characters down to the final character ('g'/'s'). When automating FormulaBar live tests, use sequential press_key events (or navigate_page to /?q=...) and consider adding local input state / debounced URL sync in a future polish pass.

---

## Portal Popover Timing During CSS Modal slideUp Animation on autoFocus

When a portal popover (MathNumericInput) positions via getBoundingClientRect() on mount inside an autoFocus modal with a CSS transform animation (e.g. AddTransactionModal.css @keyframes slideUp translateY(16px) over 300ms), t=0ms coordinates reflect the mid-animation transform (~12px lower) until the next value change, scroll, or resize. Listen for animationend on closest('.modal-content, .modal-card') or schedule a post-animation reposition check.

---

## Firestore REST Backfill Scripts: Use `documents:commit` Instead of `PATCH` Query Preconditions

- Firestore REST backfill/admin scripts targeting both the local Firestore Emulator and Production MUST use `POST .../documents:commit` with JSON `writes[].currentDocument` preconditions — never `PATCH ?currentDocument.updateTime=...`, which fails with `400 FAILED_PRECONDITION` on the local Firestore Emulator (proven in AGE-61 S5-1).

---

## Modal-Combobox Interaction Seam Contract (Escape & onCreate Throw)

Every modal mounting shared <Combobox> MUST: (1) bind its document Escape listener with !e.defaultPrevented && !isSubmitting (and any active save/analyze/purge flags) so 1st Escape closes the Combobox listbox via e.preventDefault() and 2nd Escape closes the modal safely without mid-submit dismissal; and (2) throw an Error from onCreate on validation, reserved-category, or Firestore failures (never return undefined after setError), because Combobox treats non-throwing undefined as success and selects the raw formatted label. Pair with source-contract assertions in the feature test suite (AGE-63 P2-1/P2-2, AGE-64 P2-3).

---

## Secondary-Modal Primitive Parity (Combobox & Canonical categorySplits)

Secondary entry modals (e.g., PoolFormModal, PayPoolBillModal, ReceiptScannerModal) MUST reuse shared canonical primitives — hierarchical expense <Combobox> (blank-on-Create default, Parent > Leaf, reserved-category filter) and canonical categorySplits[] with cent-exact reconciliation — rather than local plain-text inputs, legacy flat CategoryPicker pills, or parallel itemizedBreakdown schemas. Any footer preview total MUST derive from the same canonical calculation as the commit payload (AGE-63 #79, AGE-64 #73 P2-2).

---

## Web vs. MCP Analytics GAAP Conservation Parity Gate

Any change to categorySplits or legacy itemizedBreakdown receivable exclusion/reconciliation in web analytics (src/utils/categoryAggregation.ts) MUST be mirrored in mcp-server/src/analytics/engine.ts#getCategoryAmounts() (subtracting receivableTotal from tx.amount before discrepancy reconciliation so skipped friend receivables are never re-added into personal operating spend) and verified with mixed-era (modern categorySplits + legacy L2/L3 itemizedBreakdown + all-receivable) unit tests via npm --prefix mcp-server run test:unit (AGE-64 P1-1).
