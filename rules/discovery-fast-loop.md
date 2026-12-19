# Discovery & Vibe-Coding Fast-Iteration Lane

`personal-os` separates **Production Delivery (`FUNNEL`)** from **Exploratory Discovery (`DISCOVERY`)**. Use the 6-Stage Research Funnel for production codebases (`EXP`, `BIZ`, or onboarded production game repos), and use `DISCOVERY` for rapid research, game-feel sandboxes (`~/.gemini/antigravity/scratch/*`), and fast vibe-coding iteration.

## Workflow Lane Contract

| Dimension | `FUNNEL` (Production) | `DISCOVERY` (Fast Iteration Lab) |
|---|---|---|
| **Goal** | Zero-drift, reviewed production PRs | Maximum speed to playable feel & learning |
| **Stages & Reviews** | `STAGE_1_CONTEXT` -> `STAGE_6_RELEASE`, Fresh-Eyes `outcome-reviewer`, `app-verifier` | **None** for code ceremony (skip Stage 1/2 specs & Stage 4/5 code reviews), **EXCEPT mandatory `Writer != Visual Critic` gate on `GAME` visual/animation/character/camera work** |
| **Execution Path** | `mise dispatch` to pinned stage workers | `sous` orchestrates `neon-low-implementer` / `neon-low-researcher` (default `gemini-4-neon-low`), `neon-medium-implementer` / `game-dev-worker` (`gemini-4-neon-medium`), or `neon-high-implementer` / `neon-high-researcher` (`gemini-4-neon-high`) via `mise dispatch` (no inline coding), plus blind `visual-critic` (`gemini-4-neon-high`) for `GAME` visual sign-off |
| **Git Ceremony** | Linear-first `marvenpmanzano/age-<id>-<slug>` branches | Direct sandbox iteration (commit only at clean checkpoints) |
| **Verification Guard** | Full standards, outcome review, browser & DB verification | Fast local `verifyCommand` (`npm test && npm run build`) + **blind `visual-critic` `VERDICT: PASS` for `GAME` visual/animation work** + operator playtest |

## Rules for `DISCOVERY` Execution
1. **Opt In Cleanly**: Configure any domain or prototype sandbox into discovery mode via:
   `node bin/mise.mjs onboard --domain GAME --lane discovery --path <sandboxDir> --verify "npm test && npm run build"`
2. **No Code-Review Overhead**: Do not generate `01-context-enrichment.md`, `02-proposal-spec.md`, or dispatch separate `outcome-reviewer` / `app-verifier` code-review workers while `workflowLane === 'DISCOVERY'`.
3. **Mandatory `GAME` `Writer != Visual Critic` Gate (Visual, Animation, Character, Rigging & Camera Work)**:
   - Even in `DISCOVERY`, visual and animation work MUST NEVER be self-graded by the author (`game-dev-worker`) or certified solely by internal numeric tests or HUD-stamped screenshots.
   - **Clean Uniform Capture Requirement**: `game-dev-worker` MUST render HUD-free, uniformly sampled contact sheets, filmstrips, keyframes, or videos (`--clean-hud --contact-sheet`) covering full motion cycles and angles—no cherry-picked hero frames and no HUD overlays, debug gizmos, or PASS/FAIL badges.
   - **Multi-Angle Perspective Coverage**: Side-view-only replay videos and contact sheets miss front/back/3-4 defects (knee valgus, leg crossing, torso twist, foot roll, back clipping). Visual evaluation captures and contact sheets MUST include multiple camera angles (side profile + 3/4 front + rear/back or orbital sweep) before review by `visual-critic` or the operator.
   - **Blind Fresh-Eyes Dispatch**: Before declaring any `GAME` visual, animation, character, rigging, or camera iteration done to the operator, `sous` MUST dispatch the strictly pinned, read-only `visual-critic` (`gemini-4-neon-high`) via `mise dispatch` with **zero source code, zero diffs, zero implementation notes, and zero quantitative pass/fail metrics**—passing ONLY explicit file paths to the clean captures (plus optional reference media) and the plain-language motion intent.
   - **Binary Gate**: Only `VERDICT: PASS` (0 `BLOCKER` defects across the 6-axis rubric) clears visual work for operator presentation. Any `VERDICT: REJECT` loops directly back to `game-dev-worker` with the enumerated visual defect list for fixes and fresh clean captures.
   - **Operator >= 3 Critic Rounds Circuit Breaker**: If blind `visual-critic` rejects a `GAME` visual iteration 3 times (`>= 3` rounds without `PASS`), STOP code-tuning immediately and step back with the operator to audit tooling, motion-source, rig, or pipeline gaps instead of continuing blind trial-and-error.
4. **Protect Core Invariants Cheaply**: Keep `verifyCommand` (`npm test && npm run build`) passing after edits so domain invariants in `lessons/<DOMAIN>.md` (such as `t_heard` clock truth and world-space ground-truth animation checks in `GAME`) never silently regress during rapid vibe coding.
5. **Clean Graduation**: When a prototype graduates to a production repository (`imaerafukien/game-dev`), switch back via `node bin/mise.mjs onboard --domain GAME --lane funnel --path <repoDir>`.
