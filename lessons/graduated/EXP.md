# Graduated Lessons & Codified Invariants: EXP

This archive records domain lessons and invariants that have been permanently codified into automated tests, type definitions, rules, or core modules. They have graduated out of active prompt memory into machine-enforced levers.
---

## [Graduated] 4. Investment Financing Classification & 30-Day XIRR Guard Invariant

- **Graduated At**: 2026-11-12T19:23:50.918Z
- **Graduated Into (Permanent Lever)**: src/utils/roiCalculator.ts, src/pages/InsightsPage.tsx & test/roiCalculator.test.mjs
- **Issue Reference**: AGE-7 / GitHub #12
- **Merge / PR Link**: https://github.com/imaerafukien/expense-tracker/pull/18 (commit 202b2df)

### Original Lesson Content

### High Level Context
In `EXP`, investment portfolio operations (`/investments`) interact directly with double-entry leaf accounts and periodic financial statements (`/insights`).

### Technical Specifics & Mathematical Bounds
- **Capital Event Sync & Non-Operating Financing Classification**: When capital contributions are logged against a leaf bank/cash account, the synchronized ledger transaction in `transactions` must be classified under non-operating financing flows (`category: "Investments"`). This ensures the GAAP Income Statement on `/insights` does NOT treat investment principal deposits as operating living expenses.
- **30-Day XIRR Guard**: True annualized compound rate of return (money-weighted XIRR via Newton-Raphson) becomes mathematically volatile or diverges when holding duration is short (< 30 days). The engine strictly returns `null` and the UI renders a protective countdown badge (`"XIRR in 30d"`) to prevent misleading annualized figures.
- **Atomic Category Cascade**: Renaming or recoloring an asset category in `investment_categories` atomically cascades `categoryName` to all associated holding documents in `investments` via Firestore batch write.
