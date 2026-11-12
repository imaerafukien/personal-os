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
- **Rule**: Validation schema and Firestore security rules must enforce `isDefault === false` for any account object with `isGroupHeader: true` or `children.length > 0`.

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

## 4. Investment Financing Classification & 30-Day XIRR Guard Invariant

### High Level Context
In `EXP`, investment portfolio operations (`/investments`) interact directly with double-entry leaf accounts and periodic financial statements (`/insights`).

### Technical Specifics & Mathematical Bounds
- **Capital Event Sync & Non-Operating Financing Classification**: When capital contributions are logged against a leaf bank/cash account, the synchronized ledger transaction in `transactions` must be classified under non-operating financing flows (`category: "Investments"`). This ensures the GAAP Income Statement on `/insights` does NOT treat investment principal deposits as operating living expenses.
- **30-Day XIRR Guard**: True annualized compound rate of return (money-weighted XIRR via Newton-Raphson) becomes mathematically volatile or diverges when holding duration is short (< 30 days). The engine strictly returns `null` and the UI renders a protective countdown badge (`"XIRR in 30d"`) to prevent misleading annualized figures.
- **Atomic Category Cascade**: Renaming or recoloring an asset category in `investment_categories` atomically cascades `categoryName` to all associated holding documents in `investments` via Firestore batch write.

---

## 5. Verification Commands & Quality Gates
- **Project Verification**: `npm run check-all && npm run build` (runs linting, TypeScript compiler, and Vite production bundle).
- **Investment Calculator Tests**: `npx tsx --test test/roiCalculator.test.mjs` (proportional share allocation, crypto fractions, XIRR bounds, trailing 12m dividend yield).
- **Mandatory Review**: Run `outcome-review` against user journey, off-script flows, and leaf account invariants before PR sign-off.
