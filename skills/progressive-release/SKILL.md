---
name: progressive-release
description: Stage 6 Research Funnel skill for progressive safe rollout across staging, dark launches via feature flags, and production verification.
---

# Progressive Safe Release Protocol (Stage 6)

This skill guides workers through **Stage 6 (Progressive Safe Release)** of the 6-Stage Research Funnel. It is executed by `pro` tier models with `medium` thinking effort to ensure deterministic, zero-downtime deployment guarded by the `L4_PRODUCTION_RELEASE_GATE`.

```mermaid
flowchart TD
    Staging["1. Merge & Deploy to Staging"] --> Checks["2. Run CI/CD & Inspect Logs"]
    Checks --> Gate["L4_PRODUCTION_RELEASE_GATE\n(Executive Operator Approval Required)"]
    Gate --> FlagDeploy["3. Merge to Main (Dark Launch)\n(Gated behind Feature Flag / Shadow Mode)"]
    FlagDeploy --> LiveVerify["4. Live Smoke Verification in Production"]
    LiveVerify --> EnableFlag["5. Flip Feature Flag Live (100% Rollout)"]
    EnableFlag --> Done["Release Complete (COMPLETED)"]
```

---

## High-to-Low Execution Walkthrough

### 1. High-Level Governance & Blast Radius Control
Direct, ungated deployments to production branches (`main`) are strictly prohibited in `personal-os`.
- **User-Facing Blast Radius**: User-facing domains (`EXP`, `GAME`, `BIZ`) affect live users and financial/database records.
- **The L4 Human Gate**: Releasing to production requires explicit executive authorization from the human operator.
- **Dark Launch Discipline**: Code merged into `main` must initially run dormant behind a feature flag or in shadow calculation mode, ensuring an immediate rollback path if edge-case regressions occur.

---

### 2. The 5-Step Progressive Release Sequence

#### Step 1: Merge & Deploy to Staging
1. Merge the verified topic branch into the `staging` branch:
   ```bash
   git checkout staging && git pull origin staging
   git merge marvenpmanzano/age-<ticket>-<slug> --ff-only
   git push origin staging
   ```
2. Trigger the automated staging build and preview deployment.
3. Confirm that Stage 5 Visual Verification Proof comments and links are posted on both the Pull Request and the linked GitHub Issue (`mise publish-proof`). If visual proof is missing for UI changes, block progression until `app-verifier` attaches evidence.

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
2. Squash-and-merge into `main` with the feature flag initially disabled.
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
- Rollback Command: `git revert HEAD` or toggle feature flag to `false`.

## 4. Executive Sign-Off
- Status: Awaiting Operator Decision at `L4_PRODUCTION_RELEASE_GATE`.
```

---

### 4. Gate Completion Protocol

When the release sequence is authorized and live verification succeeds, the worker marks the pipeline finished:

```bash
node bin/mise.mjs pipeline --ticket <TICKET_ID> --stage STAGE_6_RELEASE --summary "Successfully released to production behind feature flag"
```

The manifest transitions to `COMPLETED`, archiving the ticket's research funnel journey.
