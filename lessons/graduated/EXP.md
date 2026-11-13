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

---

## [Graduated] 6. Linked Debt & Receivable Split Accounting & In-Row Grid Invariant

- **Graduated At**: 2026-11-13T00:23:27.978Z
- **Graduated Into (Permanent Lever)**: src/firebase/transactions.ts, src/components/AddTransactionModal.css & test/debtTransactionFlow.test.mjs
- **Issue Reference**: AGE-13 / GitHub #19 & #21
- **Merge / PR Link**: https://github.com/imaerafukien/expense-tracker/pull/20 (commit ef6cad5)

### Original Lesson Content

### High Level Context
In `EXP`, users frequently advance funds or split shared bills (such as groceries) where part of the charge is a personal operating expense and part is an Account Receivable owed by a contact.

### Technical Specifics & Domain Invariant
- **Atomic Subledger & Account Balance Coupling**: Both whole-transaction loans/borrowings (`type: 'debt'`) and split-expense receivable lines (`categorySplits` with `isReceivable: true`) must adjust the chosen leaf account balance and the contact's `debt_records` + `contacts` subledger atomically in a single Firestore `writeBatch`.
- **Operating Expense Exclusion & GAAP Financing Routing**: Principal lending, borrowing, debt settlements, and split receivable portions (`getPersonalExpenseAmount`) are strictly excluded from personal operating expenses (`Total Outflow` and category breakdowns) and routed into Non-Operating Financing cash flows on `/insights`.
- **Settlement Guard on Parent Deletion**: `deleteTransaction` must block deletion of a parent transaction if any linked child `debt_record` already has `paidAmount > 0`, preventing orphaned settlement entries.
- **Deterministic 5-Column Split Row Grid**: In `AddTransactionModal.css`, `.amount-input-wrapper` and `.combobox-control` must be scoped to both `.batch-cell` and `.split-item-row`, and `.split-item-row` must render all 5 grid columns (`Category/Receivable`, `Amount`, `Paid for someone`, `Contact/Personal placeholder`, `Trash`) at a uniform `38px` control height so columns never shift between rows.
