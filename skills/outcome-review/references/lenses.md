# Lens Probes

Each lens lists the questions to ask, the searches to run, and a calibration case.

The calibration cases are **deliberately from unrelated domains**. They illustrate the *shape* of a miss. Never treat them as a checklist of bugs to look for in the change under review, and never copy them into subagent prompts.

## 0. Setup walk (feeds Lens 1)

- List every precondition the happy path silently assumes: a configured default, a connected account, a granted permission, seeded data, an installed app, a feature flag, a role.
- For each one: where does a first-time user set it? Would they know they need to? What does the system do if it's missing? Does it guide them, or just quietly take the slower path?
- Check that the "missing setup" branch eventually leads the user to the setup, rather than repeating the fallback forever.
- **Calibration (checkout):** "one-click reorder" worked only if a saved card was marked primary. The only way to mark it was a small icon on a settings page, and the reorder flow never offered to save one. New users always fell into the slow path and never learned why.

## 1. Journey walk

- Count interactions for the happy path. Does that match what the originator implied ("one tap", "just say it", "instantly")? Every extra tap, wait, scroll, or tiny target is a finding when the outcome promised speed.
- For multi-turn flows (chat, wizards, voice, multi-page forms), walk **every turn**, not just the first. Turn 2 and later often lose the special handling turn 1 got: autofocus, prefill, auto-advance, mode.
- At each step, ask "how does the user end this step?" (stop, submit, dismiss, next). Is that control reachable, visible, and big enough to hit in the real environment (≈44 px for touch)?
- Off-script: correct, cancel, repeat, fail, returning user. Write what the system shows the user at each one.
- **Calibration (onboarding wizard):** step 1 auto-advanced on a valid entry. Step 2 lost auto-advance and hid the Next button below the fold on small phones. The "60-second signup" took several minutes on the target device.

## 2. Exposure shift

- For each changed `if`, default, threshold, feature flag, routing rule, or trigger: what ran *rarely* before and now runs *routinely*? What now runs for *new callers* or in *new states*?
- Revisit known gaps in that downstream code (TODOs, "acceptable because rare" decisions, TTL-based cleanup, loose matching heuristics, missing locks). Rare-path shortcuts become hot-path bugs.
- Searches: callers of any function whose guard changed; consumers of any queue, collection, table, or event the change now writes to more often; UI state that mirrors the server state of that path.
- **Calibration (fraud review):** manual review used to apply only to orders above a high value, so its "approve all matching" bulk action was rarely used. A change sent every first-time order to review. That bulk action, which matched on amount alone, began approving unrelated orders every day.

## 3. Promise → obligation

Each declaration creates duties elsewhere. Search for whether each duty is fulfilled.

| Declaration | Typical obligations |
|---|---|
| Full-screen / install / edge-to-edge display settings | Safe-area insets on top and bottom bars; in-app navigation replacing browser chrome; handling for offline and external links |
| New optional schema field or flag | Every writer sets it correctly; every reader treats absent = default; uniqueness or exclusivity enforced; cleanup when the entity's role changes or it's deleted |
| Magic value (`'default'`, `'*'`, `0`, `-1`) | Collision with real user data; documentation; every parser honors it |
| New permission or capability request | Denied / revoked / re-prompt paths; per-platform persistence differences; timeouts while the prompt is open |
| New API or contract semantic ("`false` now means X") | Every caller and client (including external ones) updated; docs, tool descriptions, and UI labels agree; tests at the contract boundary |
| A confirmation or preview shown to the user | It shows every value that will actually be committed (amount, target, account, recipient) |
| New config, skill, or plugin file | Placed in a directory the loader actually scans; named per the loader's convention |

- **Calibration (email):** a "send later" field was added to drafts. Nothing cleared it when the user hit "send now", and the confirmation toast didn't show the scheduled time, so messages silently went out twice.

## 4. Domain invariants

Pick invariants from the domain, not the code:
- **Money / ledger:** one intent → exactly one record; balances move only with a record; amounts positive; reversals are explicit.
- **Messaging / notifications:** delivered at most once (or at least once, as specified); no cross-user leakage.
- **Auth / permissions:** no action without a check at the boundary; least privilege; revocation takes effect.
- **Data:** no silent loss or truncation; edits are attributable; deletes are intentional.
- **AI agents:** model output can't bypass a policy the system promises; destructive actions need confirmation enforced in code, not only in the prompt.

Attack each one with: retries, **two paths to the same action** (button *and* text command, web *and* mobile), corrections mid-flow, concurrent sessions, stale UI state, TTL expiry.

- **Calibration (subscriptions):** "Cancel" existed both as a button and as a support-chat command. Doing both within a few seconds issued two prorated refunds.

## 5. Evidence audit

- Build a table: **claim → source of the claim → command/output found → ladder level → captured before or after the final relevant commit**.
- Search transcripts and CI logs for the literal command (e.g. the eval, e2e, or integration script name). Absent = unverified.
- **Where does the behavior live?**
  - Prompt / LLM behavior → needs evals or a recorded agent turn, not unit tests of helpers.
  - Visual or device behavior → needs a screenshot **plus programmatic DOM bounding-box / overflow telemetry (`scrollWidth <= clientWidth` and child controls within container bounds)** at Desktop (`1440x900`), Tablet (`768x1024`), and Mobile (`390x844`) across **all exercised modes** (e.g. both Create and Edit). Static unit tests or desktop-only screenshots do not prove responsive layout.
  - DB rules / security → needs an emulator or rules test.
  - Third-party or OS behavior → needs docs cited or a real-device check.
- Check that verification reached the **outcome** (the end state the anchor describes), not the first observable step.
- An unproven core-outcome claim is a **P1 finding**, not only an evidence-gap row.
- **Calibration (search):** a PR claimed "relevance unchanged" and cited a benchmark suite by name. The suite was never run; only tokenizer unit tests were. The ranking change lived in a config the tests never loaded.

## 6. Fix regression

- From the transcript or commit messages, list changes made "per review", "address feedback", or "fix findings".
- For each one: what local problem did it solve, and which journey step does it touch? Re-walk that step and every later turn.
- Watch for fixes that make behavior "less surprising" in the abstract but contradict the specific outcome (e.g. removing a sticky mode, auto-action, or default the outcome depends on).
- **Calibration (editor):** a reviewer called "autosave stays on after the first save" surprising, so the fix turned it off after one save. The originator's "never lose work" promise broke on every later edit.

## 7. Environment fit

- New files: is the directory scanned by the runtime that should load it? Is it included in the build or deploy? Is it ignored by `.gitignore` or the bundler?
- New runtime surface (installed web app, mobile webview, CLI, worker, edge function): list its known differences from the dev environment (permission persistence, storage, lifecycle, viewport, network, input method) and check each one the change relies on.
- **Deploy order:** does the change require backend and frontend (or schema and code) to ship together? What happens in the mixed-version window? **Compare to today**: if old-backend-plus-new-frontend behaves exactly like current production, it's Noted, not a finding.
- **Calibration (CLI plugin):** a plugin manifest was committed under a directory the host CLI never scans. All its tests passed because they imported the module directly, and in real use the plugin never loaded.
