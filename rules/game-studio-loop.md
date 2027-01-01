# Game Studio Checkpoint Loop (`GAME_STUDIO` Lane)

`personal-os` provides three explicit workflow lanes:
1. **`FUNNEL`** (Production Web/Service Delivery — e.g. `EXP`, `BIZ`): Full 6-stage specs, Linear topic branches, PR ceremony, `outcome-reviewer`, `app-verifier`, and `L4` release gate.
2. **`GAME_STUDIO`** (Default for **`GAME` / All of Yrelica**: `rhythm-relic-lab` primary playable base + `D:/dev/yrelica` Godot core + `poc-combat-qa` + sibling Yrelica PoCs): **Lightweight Checkpoint Commits on `main`** — zero 6-stage prose specs and zero Linear topic-branch/PR ceremony, paired with a **mandatory independent critic/reviewer + live video+audio capture + workspace `verifyCommand` gate** before stamping `mise job --verdict PASS`, asking the operator to playtest, or creating a checkpoint commit.
3. **`DISCOVERY`** (Throwaway One-Off Spikes Only): Kept available for ephemeral non-Yrelica exploration spikes; still bans inline repo edits by `sous`.

```mermaid
flowchart TD
    Pre["1. Pre-Flight & Invariants\nAuto-injected [DOMAIN_INVARIANTS_CONTRACT]\n(lessons/GAME.md + priorArt + verifyCommand)"] --> Impl["2. Atomic 1-Block Implementation\n(game-dev-worker / neon-medium-implementer\nNO mega-batching · NO inline edits by sous)"]
    Impl --> Track{"Track A vs Track B?"}
    Track -->|"Track A: Raw Creative / Visual Taste Draft\n($0.07 360p Omni / concept checks)"| OpTaste["Hand Clickable Links Straight to Operator\n(5-Second Gut Check · --operator-approved)"]
    Track -->|"Track B: Playable Mechanic, Sync, Balance,\nShader, Locomotion, or Checkpoint Commit"| Verify["3. Run Sub-Workspace verifyCommand\n(Matched by resolveWorkspaceProfile)"]
    Verify --> Critic["4. Independent Critic / Reviewer\n(gameplay-critic / visual-critic / outcome-reviewer\nNEVER flash browser subagent)"]
    Critic -->|"VERDICT: REJECT\n(< 3 rounds)"| Impl
    Critic -->|"REJECT >= 3 Rounds\nor [RECURRENCE_TRIPWIRE]"| Breaker["CIRCUIT BREAKER\nSTOP Local Patching!\nAudit Root Invariant With Operator"]
    Critic -->|"VERDICT: PASS\n(0 BLOCKERs)"| Stamp["5. Mechanical Verdict Stamp + Checkpoint Commit\nmise job --verdict PASS --verified-by-job <criticJobId>\nLightweight Checkpoint Commit on main -> Operator Playtest"]
```

---

## Workflow Lane Contract (`GAME_STUDIO`)

| Dimension | `GAME_STUDIO` Contract |
|---|---|
| **Scope** | All of Yrelica (`rhythm-relic-lab` primary playable base, `godot-core`, `poc-combat-qa`, `poc-rhythm-combat`, `poc-anime-physics`, plus archived `poc-25d-metroidvania` experiment) |
| **Spec & Branch Ceremony** | **None** (`requiresSpecCeremony: false`, `requiresLinearBranch: false`, `commitCeremony: 'lightweight-checkpoint-main'`) |
| **Execution Path** | Zero inline source edits by `sous` (`allowInlineImplementation: false`). Dispatch pinned workers (`game-dev-worker`, `neon-medium-implementer`, `neon-low-implementer`, `neon-high-implementer`) via `mise dispatch --prompt-file <path>` |
| **Mandatory Independent Gate** | `requiresReviews: true`, `verificationGate: 'independent-critic-and-workspace-verify'`. Every Track B checkpoint requires independent `gameplay-critic`, `visual-critic`, or `outcome-reviewer` (`VERDICT: PASS`) + green sub-workspace `verifyCommand` BEFORE `mise job --verdict PASS` or operator playtest/commit |
| **Mechanical CLI Locks** | 1. Auto-injected `[DOMAIN_INVARIANTS_CONTRACT]` (`lessons/GAME.md` + sub-workspace `verifyCommand` + `criticWorkers` + `priorArt`)<br>2. `mise job --verdict PASS` rejects self-stamps without `--verified-by-job <criticJobId>` (or `--operator-approved` for Track A)<br>3. `[RECURRENCE_TRIPWIRE]` halts a 3rd consecutive unreviewed patch on the same `(domainId, workspaceDir)` within 3h |

---

## Track A vs. Track B Rules

1. **Track A — Raw Creative / Visual Taste Drafts (Zero Critic Delay)**:
   - Applies strictly to raw visual style exploration (e.g., 4-variant `360p` `gemini-omni-1.2-flash` motion drafts, Nano Banana concept turnarounds, raw `~10s` `probe_case.mjs` exploration previews).
   - Hand clickable media links + concise factual metadata straight to the operator for a 5-second gut check. If stamping a Track A job `PASS` after operator confirmation, pass `--operator-approved "<operator confirmation>"`.
2. **Track B — Any Playable Mechanic, Clock/Sync, Combat Balance, Shader, Rig, Locomotion, or Checkpoint Commit**:
   - **Never** ask the operator to playtest unreviewed mechanic/sync/balance changes and **never** commit to `main` until:
     1. The matched sub-workspace `verifyCommand` (from `.state/projects.json` `workspaces[]`) passes green.
     2. An independent read-only critic (`gameplay-critic` for gameplay/rhythm/combat/PoCs, `visual-critic` for 3D anatomy/animation/rig/arena visuals, `outcome-reviewer` for code/spec parity) completes with `VERDICT: PASS` (`0 BLOCKER`s).
     3. The implementation job is stamped via `node bin/mise.mjs job --id <implJobId> --verdict PASS --verified-by-job <criticJobId> --notes "<evidence summary>"`.
   - **Live Video+Audio Gate & No-Curve-Grading Shipped-Game Standard**:
     - Headless unit tests (`npm test`, `blood test`, `run_fairness_qa.mjs`) are **necessary but NEVER sufficient** to pass `gameplay-critic`.
     - Every `GAME` playable build checkpoint MUST supply a real rendered browser/engine video+audio clip (`>= 10s` of active movement + combat + audio) for `gameplay-critic` to inspect directly via `read_file({ VideoOptions: { ContentLayers: ['frames', 'audio'], FPS: 3..6, MediaResolution: 'medium' } })` anchored against real shipped indie/AA benchmarks (*Hollow Knight*, *Nine Sols*, *Hi-Fi Rush*, *Katana ZERO*; **`>= 7.0/10`** default `VERDICT: PASS` bar). Missing live video+audio capture forces automatic `VERDICT: REJECT` (`MISSING_LIVE_VIDEO_AUDIO_EVIDENCE`).
     - **Zero Graybox Flattery**: `.state/calibration/game/floor_nov2026_lab_timing_only.mp4` is strictly a **`3–4/10` Timing/Readability Minimum Floor ONLY** (NOT a gold standard, NEVER praised as shipped quality). Geometric programmer grayboxes MUST receive **`VERDICT: REJECT`** (`3–4/10`) on the default Real Shipped-Game Bar; only explicit **`MODE: TIMING_FLOOR_CHECK`** may emit `VERDICT: PASS` for mechanical clock/sync/capture plumbing while still printing `Shipped-Game Quality Score: 3–4/10 (GRAYBOX — NOT SHIPPED QUALITY)`.
     - **Blind Calibration Eval Law**: Whenever `gameplay-critic`'s rubric changes, run a **Blind Calibration Eval** using neutral filenames against `.state/calibration/game/reject_2027_01_02_poc25d.mp4` (must output `VERDICT: REJECT`, `1–2/10`) and `.state/calibration/game/floor_nov2026_lab_timing_only.mp4` (must output `VERDICT: REJECT`, `3–4/10` on the default Real Shipped-Game Bar; `VERDICT: PASS` ONLY under explicit `MODE: TIMING_FLOOR_CHECK` with the `GRAYBOX — NOT SHIPPED QUALITY` banner) so the critic never curve-grades grayboxes as shipped games.
   - **Browser Subagent Exclusion**: Antigravity's built-in `flash` `browser` subagent (`invoke_subagent({ TypeName: browser, ... })`) is strictly for interactive web actuation / smoke checks (HTTP 200, console errors, OAuth/download flows) and **NEVER** satisfies independent `gameplay-critic`, `visual-critic`, or `app-verifier` certification.
3. **Atomic Single-Block Focus & Hard Circuit Breakers**:
   - Target **1 focused atomic behavior/case** per dispatch (ban mega-batching).
   - Respect both the **`>= 3` critic-round circuit breaker** and the mechanical **`[RECURRENCE_TRIPWIRE]`** (2 unreviewed defect patches -> halt and dispatch an independent critic before any 3rd patch).
4. **Lightweight Checkpoint Commits on `main`**:
   - Once Track B passes `verifyCommand` + independent critic `VERDICT: PASS`, create a clean checkpoint commit directly on `main` with a concise message citing the verified invariant and critic `jobId`.
