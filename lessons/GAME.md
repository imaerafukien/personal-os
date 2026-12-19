# GAME Domain Technical Lessons & Invariants

This document captures foundational architectural invariants and greenfield engineering lessons for the `GAME` domain, distilled from building and re-architecting `Rhythm Relic Feel-Lab` (`AGE-29`, `v0.1 -> v0.3 Option 2`).

> Revised `2026-11-16` after a transcript review. The first draft credited "research first" and "instrument first." In fact, Stage 1 research named the right invariant before any code was written, but nothing enforced it, and the telemetry ran on the same broken clock. The decisive reframe came from the operator. Full retrospective: [GREENFIELD-LESSONS.md](file:///C:/Users/marve/.gemini/antigravity/scratch/rhythm-relic-lab/docs/GREENFIELD-LESSONS.md).

```mermaid
flowchart LR
    A["1. Name the one invariant\nthe experience depends on"] --> B["2. Make it an executable\ntest before features"]
    B --> C["3. Build the thinnest slice\nthat proves it"]
    C --> D["4. Check against a reference\noutside the system"]
    D --> E{"Same class of\nbug twice?"}
    E -->|Yes| A
    E -->|No| F["Widen: presets,\ncontent, polish"]
```

---

## 0. Root Invariant: One Frame of Reference, One Authority

### High Level Context
A hit judgment is only valid when the press and the target are measured in the same frame, by one authority. That's why hitboxes work. In `v0.1`/`v0.2` every subsystem (backing audio, SFX, input, beat↔ms math, visuals, telemetry, calibrator) computed "now" its own way. That single gap produced four separate bugs: `+20515ms` pause drift, "no inputs after slow-mo," the `+389ms` cliff (*created* by a window-widening patch), and synthesis lagging `heardBeat` in the `v0.3` draft.

### Technical Specifics & Domain Invariant
- **Invariant before features**: Before building option matrices (presets, modes, weapons), state the experience-critical invariant and encode it as an executable test. For rhythm combat: *a press at heard beat `b` scores `|deltaMs| < 1 quantum`, and a press at a known offset `k` scores `deltaMs ≈ k`, across a latency sweep × tempo changes × slow-mo entry/exit*.
- **Research is not enforcement**: An invariant named in a Stage 1 brief must become a named test in the Stage 2 spec. Stage 4 reviewers check that the test exists and covers the stress conditions.
- **Recurrence tripwire**: If a second bug of the same class (timing/clock/sync/frame) appears on a ticket, stop local patching. Re-derive the invariant first. Never "fix" a timing symptom by widening windows or silently ignoring inputs.
- **Instruments need an independent reference**: Telemetry and calibrators must not share the code path they measure. If a reading doesn't change when the input changes, suspect the instrument. The operator's playtest is the final reference. Self-consistency metrics (`maxErrMs: 0`) are not proof of feel.
- **Transfer invariants, not implementations**: When borrowing from a solved domain, ask *why* it works (shared space + single authority), not *how* it's coded.
- **New input surfaces = new frame**: Controller / 8-directional input must be proven to land in the `t_heard` frame, with direction judged in the same space as attack vectors, before features build on it.
- **Known gap**: [coupledClockSync.test.ts](file:///C:/Users/marve/.gemini/antigravity/scratch/rhythm-relic-lab/test/coupledClockSync.test.ts) taps only at beats `8.0`/`16.0`, at two latency points (30ms, 180ms), on-beat only. Post-slow-mo counters (`32.0–53.0`) are uncovered.

---

## 1. Unified Audio-First Clock Truth (Zero Clock Splitting)

### High Level Context
In rhythm-action combat, audio playback (speakers), canvas animations (`requestAnimationFrame`), and OS input polling (`keydown`) operate on distinct clocks separated by audio buffer latency (WASAPI `~10–40ms`, Bluetooth `~150–250ms`) and frame intervals (`~16.7ms`). Splitting synthesis lookahead shifts (`+latencySec`), SFX immediate triggers, or double-subtracting hardware latency guarantees desync between what players see, hear, and input.

### Technical Specifics & Domain Invariant
- **Single Offset Rule**: Measure speaker arrival using smoothed `AudioContext.getOutputTimestamp()` (rejecting `{0,0}` cold-start frames and `>5s` clock skew spikes) combined with `KeyboardEvent.timeStamp`, subtracting `userOffsetSec` **once**:
  `t_heard = perfToAudioSec(event.timeStamp) - userOffsetSec`
- **Never Lag Synthesis Behind `heardBeat`**: Tempo transitions (`82 -> 164 BPM`) and `0.5x` slow-mo dilations must occur deterministically on **synthesis beat/time** inside the DSP thread (`AudioWorklet` / FMOD `getDSPClock()`) and match the exact piecewise-linear `BeatTimeline` segments—never scheduled off lagged `heardBeat` frames or smoothed with divergent exponential phase slews.
- **No Global Slow-Mo Clocks**: Slow-motion affects combat entity motion, filter sweeps, or dilated chart segments (`timeDilation = 0.5x`) and weapon **hitstop** (`45ms`/`90ms`) freezes only local character pose/camera—**never** pause or distort the master musical `t_heard` clock.

---

## 2. Visual Hitboxes Must Equal Temporal Windows

### High Level Context
Clamping incoming attacks visually at target center (`Math.min(1.0, progress)`) or hardcoding static target ring radii hides late timing drift and breaks sight-reading whenever tempo or `timeDilation` changes.

### Technical Specifics & Domain Invariant
- **Unclamped Trajectories**: Cues sweep cleanly past center along their direction vector rather than freezing on arrival.
- **Velocity-Coupled Ring Geometry**: Target rings scale directly from instantaneous cue pixel velocity: `PERFECT_RADIUS = pxPerMs * 60` and `GOOD_RADIUS = pxPerMs * 135`.
- **Honest Immediate Diagnostics**: Classify early presses (`EARLY_MISS`), `WRONG_KEY`, and `WRONG_FACING` immediately upon input rather than dropping whiffs silently and letting unresolved cues expire at a fixed `+380ms` cliff.
- **Vector-Ready Kinematics**: Use engine-agnostic direction vectors (`DirectionVector`) internally even when initial prototype controls bind discrete `'LEFT' | 'RIGHT'` keys (`A`/`D`), leaving clean extensibility for 8-directional controller / `W+A` combat inputs.

---

## 3. Pure Simulation Core & Feel-Lab Telemetry Discipline

### High Level Context
Web/TypeScript prototypes validate combat feel rapidly while targeting future native production in Godot 4 (`GDExtension` / `fmod-gdextension`). Mixing rendering, DOM, or Web Audio assumptions into gameplay math destroys portability and makes timing bugs nearly impossible to isolate.

### Technical Specifics & Domain Invariant
- **Zero-Adapter `src/core/`**: Simulation modules (`BeatTimeline`, `SweptHitbox`, `CombatEngine`, `HarmonicEngine`) enforce zero DOM, PixiJS, or Web Audio imports, communicating strictly across immutable `ITransportSnapshot` structs.
- **Testable Under Hostile Hardware Conditions**: Every transport/timing refactor must include coupled multi-module integration tests simulating both wired (`30ms`) and Bluetooth (`180ms`) latency, `R` restart `runId` epoch filtering, pause/resume hold invariants, and `SUMMARY` modal teardown guards.
- **Research Feeds Invariants, Tests Enforce Them**: For non-trivial feel/DSP/physics problems, use grounded primary research (`docs/RESEARCH-*.md`) to *name* invariants, then enforce them with executable tests (see §0). Research alone did not prevent `v0.1`/`v0.2`.
- **Calibrate on the Gameplay Path**: Calibration UI measures through the exact gameplay clock path (`3 · 2 · 1` pre-countdown, zero early visual offset bias, key-repeat guard, live `±5ms` offset nudging).

---

## 4. Generative Video Dormancy & Real-Engine Combat Feel Authority

### High Level Context
Empirical evaluation of `gemini-omni-1.2-flash` for cel-shaded combat choreography showed that generative video cannot guarantee rigid-body contact physics, recoil impulse, or deterministic hitstop timing across chained action shots.

### Technical Specifics & Domain Invariant
- **Omni 1.2 Flash Is Dormant for Combat Choreography**: Stage 2 generative video (`gemini-omni-1.2-flash`) in [lookdev-rhythm-video](file:///C:/Users/marve/.antigravity/projects/personal-os/skills/lookdev-rhythm-video/SKILL.md) is **DORMANT** and must not be used for combat motion prototyping until Google video generation reaches Seedance-tier combat physics.
- **Real Engine Code Over Video Interpolation**: Implement and tune combat feel directly in engine code—deterministic **hitstop**, `TimeScale` slow-mo (preserving the unified `t_heard` musical clock), **FOV punch**, directional **camera shake**, and **audio bus ducking**—combining **ZZZ 5-stage parry feel** with the **Yrelica rhythm core**.
- **Active 5-Stage Vertical-Slice Pipeline**: Pair real engine slices (`Godot` / `Unity` / custom engine) with **Nano Banana** concept art / character turnarounds, 3D modeling & rigging, sliced level design, **Lyria 3** ADC music (`$10/mo` budget ledger + FFmpeg beat/SFX prototyping), and multimodal reference-video teardowns.

---

## 5. Blind Fresh-Eyes Visual Critique & World-Space Ground-Truth Metrics

### High Level Context
During Yrelica character locomotion and stair-IK tuning (`2026-12-19`), a classic Goodhart's Law and self-grading failure occurred: an automated test harness reported `24/24 GREEN`, and author-selected screenshots stamped with green HUD status banners were self-certified as passing—even though direct human inspection immediately exposed twisted/hyper-bent ankles, cramped crab-squat legs, waist mesh pinching, and stiff plank-like scarf geometry. Measuring internal controller variables (`current_spine_pitch_deg`, requested IK targets) proved only that the script wrote its own variables, not that the final rendered character skeleton or mesh looked anatomically sound.

```mermaid
flowchart LR
    Impl["game-dev-worker\n(Writer)"] --> WorldTest["World-Space Final Skeleton\nAnatomical Checks"]
    WorldTest --> CleanCap["Uniform HUD-Free Captures\n(--clean-hud --contact-sheet)"]
    CleanCap --> Blind["visual-critic\n(gemini-4-neon-high, Blind Read-Only,\nZero Code / Diff / Metric Context)"]
    Blind -->|VERDICT: REJECT| Impl
    Blind -->|VERDICT: PASS\n0 BLOCKERs| Operator["Present to Operator"]
```

### Technical Specifics & Domain Invariant
- **Measure Independent World-Space Ground Truth (Never Self-Referential Offsets)**: Never assert internal modifier or controller variables (e.g., `current_spine_pitch_deg`, desired IK weight, or target offsets) as proof of healthy anatomy. Automated animation/IK checks MUST read **final post-animation, post-IK, post-spring-bone world-space skeleton transforms** (`get_bone_global_pose()` / world joint positions and orientations) and verify real anatomical bounds: knee flexion/extension limits, knee pole direction (no backward bend), ankle pitch/roll/yaw limits across stance AND toe-off/swing, foot-to-surface penetration/hover clearance on flats, ramps, and stair risers, and spine/hip twist limits.
- **Zero Cherry-Picking & Zero Self-Grading (Enforce `Writer != Visual Critic`)**: Never let the writer (`game-dev-worker`) cherry-pick flattering frames or self-grade HUD-stamped screenshots (green PASS badges and debug telemetry visually anchor reviewers into false positives). Always render **HUD-free, uniformly sampled** contact sheets, filmstrips, or videos (`--clean-hud --contact-sheet`) and dispatch the blind, read-only [visual-critic](file:///C:/Users/marve/.antigravity/projects/personal-os/agents/visual-critic.md) (`gemini-4-neon-high`, strict pin) with **zero source code, zero diffs, zero implementation notes, and zero test/metric summaries** before declaring visual work done.
- **Hostile-By-Default 6-Axis Gate**: `visual-critic` defaults to `VERDICT: REJECT` and audits (1) legs/knees/stride silhouette, (2) ankles/feet plant AND toe-off/swing, (3) torso posture/CoG/head gaze (distinguishing healthy athletic forward uphill lean from broken lower-back kinks), (4) mesh integrity/waist seams, (5) secondary motion (catching rigid planks vs organic curved flow), and (6) AAA action readability (*ZZZ* / *Genshin* / *DMC* bar). Any `BLOCKER` defect forces `VERDICT: REJECT` and returns to `game-dev-worker`.
- **Clean Silhouette Over Placeholder Sticks**: Never ship rigid placeholder secondary-motion geometry (e.g., stiff cyber-scarf planks) that degrades character silhouette; keep the silhouette clean until real rigged hair/coat bones and tuned organic cloth physics exist.
- **Multi-Angle Capture Invariant**: Side-view-only replay videos and contact sheets hide front/back/3-4 defects (knee valgus, leg crossing, torso twist, foot roll, back clipping). Eval/replay captures and contact sheets MUST include side profile + 3/4 front + rear/back angles (or orbital sweep) before review by `visual-critic` or the operator.
- **`>= 3` Critic Rounds Circuit Breaker**: If blind `visual-critic` rejects a `GAME` visual iteration 3 times (`>= 3` rounds without `VERDICT: PASS`), STOP code-tuning immediately and step back with the operator to audit tooling, motion-source, rig, or pipeline gaps instead of continuing blind trial-and-error.

### Verified Local Motion Tooling Stack & Rig Invariants
- **NVIDIA Kimodo (Local Motion Generation)**: Installed natively at `D:\dev\tools\kimodo` (Python 3.12, `torch 2.11+cu128`, ungated `McGill-NLP/LLM2Vec-Meta-Llama-3-8B-Instruct-mntp` + `nvidia/Kimodo-SOMA-RP-v1.1`, `HF_HOME=D:\dev\tools\kimodo\.hf_cache`, `TEXT_ENCODER_DEVICE=cpu`, `~5s` / `1.13GB` VRAM).
- **Headless Blender Retargeter**: Blender `5.3.1` retargeter at `D:\dev\yrelica\tools\soma_bvh_to_godot_glb.py`.
- **Cascadeur MCP**: Cascadeur `2026.3.2` MCP at `http://127.0.0.1:8765` (Free supports import + AutoPhysics + viewport capture; Indie `$8/mo` required for FBX/GLB export).
- **Godot `TwoBoneIK3D` & Fighter Rig Invariant**: Enforce `TwoBoneIK3D` `SECONDARY_DIRECTION_MINUS_Z` bone-roll rule + `min_foot_forward_dot >= 0.45` invariant on `yrelica_fighter_rigged.glb`.
