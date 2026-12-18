# Discovery & Vibe-Coding Fast-Iteration Lane

`personal-os` separates **Production Delivery (`FUNNEL`)** from **Exploratory Discovery (`DISCOVERY`)**. Use the 6-Stage Research Funnel for production codebases (`EXP`, `BIZ`, or onboarded production game repos), and use `DISCOVERY` for rapid research, game-feel sandboxes (`~/.gemini/antigravity/scratch/*`), and fast vibe-coding iteration.

## Workflow Lane Contract

| Dimension | `FUNNEL` (Production) | `DISCOVERY` (Fast Iteration Lab) |
|---|---|---|
| **Goal** | Zero-drift, reviewed production PRs | Maximum speed to playable feel & learning |
| **Stages & Reviews** | `STAGE_1_CONTEXT` -> `STAGE_6_RELEASE`, Fresh-Eyes `outcome-reviewer`, `app-verifier` | **None** (skip Stage 1/2 specs & Stage 4/5 reviews) |
| **Execution Path** | `mise dispatch` to pinned stage workers | `sous` orchestrates `neon-low-implementer` / `neon-low-researcher` (default `gemini-4-neon-low`), `neon-medium-implementer` / `game-dev-worker` (`gemini-4-neon-medium`), or `neon-high-implementer` / `neon-high-researcher` (`gemini-4-neon-high`) via `mise dispatch` (no inline coding) |
| **Git Ceremony** | Linear-first `marvenpmanzano/age-<id>-<slug>` branches | Direct sandbox iteration (commit only at clean checkpoints) |
| **Verification Guard** | Full standards, outcome review, browser & DB verification | Fast local `verifyCommand` (`npm test && npm run build`) + operator playtest |

## Rules for `DISCOVERY` Execution
1. **Opt In Cleanly**: Configure any domain or prototype sandbox into discovery mode via:
   `node bin/mise.mjs onboard --domain GAME --lane discovery --path <sandboxDir> --verify "npm test && npm run build"`
2. **No Review Overhead**: Do not generate `01-context-enrichment.md`, `02-proposal-spec.md`, or dispatch separate `outcome-reviewer` / `app-verifier` workers while `workflowLane === 'DISCOVERY'`.
3. **Protect Core Invariants Cheaply**: Keep `verifyCommand` (`npm test && npm run build`) passing after edits so domain invariants in `lessons/<DOMAIN>.md` (such as `t_heard` clock truth in `GAME`) never silently regress during rapid vibe coding.
4. **Clean Graduation**: When a prototype graduates to a production repository (`imaerafukien/game-dev`), switch back via `node bin/mise.mjs onboard --domain GAME --lane funnel --path <repoDir>`.
