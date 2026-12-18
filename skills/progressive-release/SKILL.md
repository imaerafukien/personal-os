---
name: progressive-release
description: Stage 6 Research Funnel skill for progressive safe rollout across staging, dark launches via feature flags, and production verification.
---

# Progressive Safe Release Protocol (Stage 6)

This skill guides workers through **Stage 6 (Progressive Safe Release)** of the 6-Stage Research Funnel. It is executed by `pro` tier models (`neon-high-implementer`, `gemini-4-neon-high`) with `high` thinking effort to ensure deterministic, zero-downtime deployment guarded by the `L4_PRODUCTION_RELEASE_GATE`.

```mermaid
flowchart TD
    Staging["1. Merge & Deploy to Staging"] --> Checks["2. Run CI/CD & Inspect Logs"]
    Checks --> Gate["L4_PRODUCTION_RELEASE_GATE\n(Executive Operator Approval Required)"]
    Gate --> FlagDeploy["3. Merge to Main (Dark Launch)\n(Gated behind Feature Flag / Shadow Mode)"]
    FlagDeploy --> LiveVerify["4. Live Smoke Verification in Production"]
    LiveVerify --> EnableFlag["5. Flip Feature Flag Live (100% Rollout)"]
    EnableFlag --> Done["Release Complete (COMPLETED / MERGED)"]
    Done --> BugCheck{"Bug-Fix Ticket?\n(--bug or bug-signal title)"}
    BugCheck -->|Yes| PostMortem["Auto-Trigger Enforcement-First Post-Mortem\n(self-healer on gemini-4-neon-high)"]
    BugCheck -->|No| Archive["Archive Funnel Journey"]
```

---

## High-to-Low Execution Walkthrough

### 1. High-Level Governance & Blast Radius Control
Direct, ungated deployments to production branches (`main`) are strictly prohibited in `personal-os`.
- **Mandatory Pre-Build & Pre-Deploy Lesson + Script Gate**: Before executing **any** build or deployment in a domain, the operator/agent **MUST** read `lessons/<DOMAIN>.md` in `personal-os` and use the repository's canonical deployment script if present (for `EXP`, always execute `.\deploy.ps1 -Environment staging` or `.\deploy.ps1 -Environment prod`; **never** run raw `npm run build && npx firebase deploy`, which skips Cloud Run MCP and risks baking `.env.local` emulator settings into `dist/`).
- **User-Facing Blast Radius**: User-facing domains (`EXP`, `GAME`, `BIZ`) affect live users and financial/database records.
- **The L4 Human Gate**: Releasing to production requires explicit executive authorization from the human operator.
- **Dark Launch Discipline**: Code merged into `main` must initially run dormant behind a feature flag or in shadow calculation mode, ensuring an immediate rollback path if edge-case regressions occur.

---

### 2. The 5-Step Progressive Release Sequence

#### Step 1: Merge & Deploy to Staging
1. Read `lessons/<DOMAIN>.md` in `personal-os` and confirm the domain's canonical deployment script and environment invariants before building or deploying.
2. Merge the verified topic branch into the `staging` branch:
   ```bash
   git checkout staging && git pull origin staging
   git merge marvenpmanzano/age-<ticket>-<slug> --ff-only
   git push origin staging
   ```
3. Trigger the staging build and deployment via the repository's canonical deployment script if present (for `EXP`, run `.\deploy.ps1 -Environment staging` — never raw `npm run build && npx firebase deploy`).
4. Confirm that Stage 5 Visual Verification Proof comments and links are posted on both the Pull Request and the linked GitHub Issue (`mise publish-proof`). If visual proof is missing for UI changes, block progression until `app-verifier` attaches evidence.

#### Step 2: CI/CD Observation & Log Inspection
1. Confirm automated CI checks pass completely on `staging`.
2. Observe application runtime logs for anomalous warnings or uncaught exceptions during staging boot.

#### Step 3: Executive Approval at L4 Gate
1. Present the release checklist (`06-release-checklist.md`) to `sous` and the operator.
2. Confirm the feature flag name and default status (`false`).
3. The operator records the release authorization:
   ```bash
   node bin/mise.mjs pipeline --ticket <TICKET_ID> --decision "Approved production deployment with feature flag off"
   ```

#### Step 4: Dark Launch to Production
1. Confirm visual verification proof comment and screenshot links are verified on PR and linked GitHub Issue.
2. Re-verify `lessons/<DOMAIN>.md` pre-deploy invariants, squash-and-merge into `main` with the feature flag initially disabled, and run the repository's canonical production deployment script if present (for `EXP`, execute `.\deploy.ps1 -Environment prod` — never raw `npm run build && npx firebase deploy`).
3. Verify production build succeeds and the existing application remains 100% functional (zero downtime).

#### Step 5: Live Verification & Feature Flag Enablement
1. Verify live runtime health using smoke checks.
2. Enable the feature flag for internal/admin accounts, verify expected behavior, and then enable globally (100% rollout).

---

### 3. Output Specification (`06-release-checklist.md`)

The worker writes `.state/pipeline/<ticketId>/06-release-checklist.md`:

```markdown
# Progressive Release Checklist: <Ticket ID> - <Title>

## 1. Staging Verification
- [x] Read `lessons/<DOMAIN>.md` and executed canonical deployment script (for `EXP`: `.\deploy.ps1 -Environment staging`).
- [x] Merged to `staging` (Commit: `abcdef1`).
- [x] Automated CI/CD build: Succeeded.
- [x] Staging URL smoke test: Healthy.
- [x] Visual verification proof comment and screenshot links verified on PR and linked GitHub Issue.

## 2. Feature Flag Configuration
- Flag Identifier: `FEATURE_INVESTMENT_ANALYTICS`
- Default State: `false`
- Rollout Strategy: Staged (Admins first -> All users).

## 3. Production Deployment Plan
- Target Branch: `main`
- Canonical Production Deploy Command: Use repository deploy script if present (for `EXP`: `.\deploy.ps1 -Environment prod`; never raw `npm run build && npx firebase deploy`).
- Rollback Command: `git revert HEAD` or toggle feature flag to `false`.

## 4. Executive Sign-Off
- Status: Awaiting Operator Decision at `L4_PRODUCTION_RELEASE_GATE`.
```

---

### 4. Gate Completion Protocol & Automatic Bug Post-Mortem Trigger

When the release sequence is authorized and live verification succeeds, the worker marks the pipeline finished (passing `--bug` or `--title "<ticket title>"` for bug-fix tickets):

```bash
node bin/mise.mjs pipeline --ticket <TICKET_ID> --stage STAGE_6_RELEASE [--status MERGED] [--bug] [--title "<Ticket Title>"] --summary "Successfully released to production behind feature flag"
```

The manifest transitions to `COMPLETED` (or `MERGED`), archiving the ticket's research funnel journey.

#### Automatic Enforcement-First Post-Mortem Hook (Bug Tickets)
Whenever a ticket reaches `STAGE_6_RELEASE` or `MERGED` and represents a user-reported bug fix (flagged via `--bug` or detected from bug-signal heuristics such as `fix`, `bug`, `broken`, `regression`, `ghost`, `locked`, `corruption` in the title, summary, or Stage 1/2 headings), `mise pipeline` automatically stamps:
- `postMortemRequired: true`
- `postMortemReason` (explicit `--bug` or matched heuristic tokens)
- `postMortemHook`: a ready-to-run `node bin/mise.mjs dispatch --worker self-healer ...` command

`sous` checks `manifest.postMortemRequired` at release/closeout and automatically dispatches `self-healer` (`gemini-4-neon-high`) using `manifest.postMortemHook` so root causes are converted into Tier 1–2 structural/automated enforcement gates instead of recurring as sibling bugs.
