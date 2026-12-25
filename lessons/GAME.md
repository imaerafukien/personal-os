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
    Case["1 Atomic Behavior / Case\n(3-5 min turn, NO mega-batching)"] --> Impl["game-dev-worker\n(Writer)"]
    Impl --> Probe["Fast Inner-Loop Micro-Probe\n(probe_case.mjs ~15s + read_file MP4\n+ contact sensors, max 2-3 tries)"]
    Probe -->|Inner Regression| Impl
    Probe --> CleanCap["Clean HUD-Free 2-5s 60fps 4-Angle MP4\n+ 2-3 Full-Res PNG Keyframes\n(--clean-hud --contact-sheet)"]
    CleanCap --> Blind["Blind visual-critic\n(gemini-4-neon-high, Video-Native,\nNeutral Rig Tier, Zero Code/Metric Bias)"]
    Blind -->|VERDICT: REJECT| Impl
    Blind -->|VERDICT: PASS\n0 BLOCKERs| Regress["Full-Suite Regression\n(run_evalset.mjs --suite all)\n+ Clean Checkpoint Commit"]
    Regress --> Operator["Next Atomic Block /\nPresent to Operator"]
```

### Technical Specifics & Domain Invariant
- **Atomic Single-Block Focus Discipline (Ban Mega-Batching)**: Never mega-batch 5–6 unrelated visual or animation fixes into a single 14-minute turn. Every `game-dev-worker` dispatch MUST target **1 focused atomic behavior/case** (target **3–5 min** turns, small focused diff). Only AFTER blind `visual-critic` returns `VERDICT: PASS` on that single atomic block, run the full-suite regression check (`node tools/run_evalset.mjs --suite all`) and create a clean checkpoint commit before starting the next block.
- **Worker Inner-Loop Video/Audio Debug Micro-Probe (Microscope, Not Certification)**: `game-dev-worker` is permitted and encouraged to run a fast single-case probe (e.g., `node tools/probe_case.mjs --case <id>`, ~15s), inspect numeric physical contact sensors (**foot slide**, **heel overhang**, **riser penetration**), and watch its own 2–4s 4-angle MP4 snippet directly via `read_file` (`VideoOptions: { FPS: 6, ContentLayers: ['frames'] }` or `['frames', 'audio']` when testing rhythm/SFX) strictly as an **inner-loop debugging microscope** (max **2–3 quick inner tries**) to catch obvious regressions immediately. **Ironclad `Writer != Visual Critic` Guardrail**: The worker MUST NEVER self-certify `VERDICT: PASS` or skip blind `visual-critic`—blind `visual-critic` remains the sole final visual certification authority.
- **Measure Independent World-Space Ground Truth (Never Self-Referential Offsets)**: Never assert internal modifier or controller variables (e.g., `current_spine_pitch_deg`, desired IK weight, or target offsets) as proof of healthy anatomy. Automated animation/IK checks MUST read **final post-animation, post-IK, post-spring-bone world-space skeleton transforms** (`get_bone_global_pose()` / world joint positions and orientations) and verify real anatomical bounds: knee flexion/extension limits, knee pole direction (no backward bend), ankle pitch/roll/yaw limits across stance AND toe-off/swing, foot-to-surface penetration/hover clearance on flats, ramps, and stair risers, and spine/hip twist limits.
- **Video-Native + Rig-Tier Calibrated Blind Critique (`Writer != Visual Critic`)**: Never let the writer (`game-dev-worker`) cherry-pick flattering frames or self-grade HUD-stamped screenshots (green PASS badges and debug telemetry visually anchor reviewers into false positives). Always render **HUD-free, uniformly sampled** 2–5s 60fps 4-angle MP4 clips paired with **2–3 sharp full-res PNG keyframes** (and/or `--clean-hud --contact-sheet`) and dispatch the blind, read-only [visual-critic](file:///C:/Users/marve/.antigravity/projects/personal-os/agents/visual-critic.md) (`gemini-4-neon-high`, strict pin) with **zero source code, zero diffs, zero implementation notes, and zero test/metric summaries**—passing ONLY capture paths, plain-language motion intent, and a neutral `Rig Tier` tag (`blockout_22_bone` vs `production_rig`):
  - `visual-critic` watches the MP4 natively via `read_file` (`VideoOptions`: `FPS: 6..8`, `MediaResolution: 'medium' | 'high'`, `ContentLayers: ['frames']` or `['frames', 'audio']` when rhythm/audio is part of motion intent) alongside the full-res PNG keyframes to catch temporal motion flow, foot-sliding, and transition pops without false-blocking on imperceptible single-frame mid-swing transitions.
  - **`blockout_22_bone`**: Placeholder 22-bone rig (no finger bones, no hair/cloth bones) — stay ruthless on stance, foot contact/overhang/penetration, foot-sliding, knee/ankle anatomy, stride arcs, CoG/balance, and silhouette readability; classify missing fingers or unrigged hair/cloth dynamics as `N/A` or `POLISH` (never `BLOCKER`).
  - **`production_rig`**: Full 55+ bone production rig — enforce the complete *ZZZ* / *Genshin* / *DMC* bar across all 6 axes including fingers and secondary motion.
- **Hostile-By-Default 6-Axis Gate**: `visual-critic` defaults to `VERDICT: REJECT` and audits (1) legs/knees/stride silhouette, (2) ankles/feet plant AND toe-off/swing, (3) torso posture/CoG/head gaze (distinguishing healthy athletic forward uphill lean from broken lower-back kinks), (4) mesh integrity/waist seams, (5) secondary motion (rig-tier calibrated; catching rigid planks vs organic curved flow), and (6) AAA action readability (*ZZZ* / *Genshin* / *DMC* bar). Any `BLOCKER` defect forces `VERDICT: REJECT` and returns to `game-dev-worker`.
- **Clean Silhouette Over Placeholder Sticks**: Never ship rigid placeholder secondary-motion geometry (e.g., stiff cyber-scarf planks) that degrades character silhouette; keep the silhouette clean until real rigged hair/coat bones and tuned organic cloth physics exist.
- **Multi-Angle Capture Invariant**: Side-view-only replay videos and contact sheets hide front/back/3-4 defects (knee valgus, leg crossing, torso twist, foot roll, back clipping). Eval/replay captures and contact sheets MUST include side profile + 3/4 front + rear/back angles (or orbital sweep) before review by `visual-critic` or the operator.
- **`>= 3` Critic Rounds Circuit Breaker**: If blind `visual-critic` rejects a `GAME` visual iteration 3 times (`>= 3` rounds without `VERDICT: PASS`), STOP code-tuning immediately and step back with the operator to audit tooling, motion-source, rig, or pipeline gaps instead of continuing blind trial-and-error.

### AAA Locomotion & Foot-IK Engine Architecture Lessons
- **Invisible Smooth Ramp Collider Over Stairs for Jog/Sprint**: Follow the proven *Genshin Impact* / *ZZZ* / *DMC* stair locomotion pattern—run and sprint traversal over stairs MUST ride an **invisible smooth ramp collider** over the stair geometry using clean uphill/downhill ramp locomotion, reserving stepped stair animation + stepped foot IK strictly for slow walk and grounded idle.
- **Singularity-Free Vector-Projection Ankle Roll Clamping**: Never clamp ankle roll with Euler `YXZ` angle clamping near ~85° toe-off **gimbal lock**, which causes sudden ankle flips, snaps, or inverted soles. Compute ankle roll clamping via singularity-free **vector-projection** in bone/surface tangent space.
- **Per-Foot Plant-Gated IK (Never Blanket Floor Pinning)**: Gate foot IK weights strictly per planted stance foot (**per-foot plant-gated IK**); never apply blanket IK floor pinning that drags or bends swinging feet toward stair treads or risers during mid-stride swing.

### Verified Local Motion Tooling Stack & Rig Invariants
- **NVIDIA Kimodo (Local Motion Generation)**: Installed natively at `D:\dev\tools\kimodo` (Python 3.12, `torch 2.11+cu128`, ungated `McGill-NLP/LLM2Vec-Meta-Llama-3-8B-Instruct-mntp` + `nvidia/Kimodo-SOMA-RP-v1.1`, `HF_HOME=D:\dev\tools\kimodo\.hf_cache`, `TEXT_ENCODER_DEVICE=cpu`, `~5s` / `1.13GB` VRAM).
- **Headless Blender Retargeter**: Blender `5.3.1` retargeter at `D:\dev\yrelica\tools\soma_bvh_to_godot_glb.py`.
- **Cascadeur MCP**: Local endpoint `http://127.0.0.1:8765` (see §6 caveat regarding `2026.3.2` `cascadeur-mcp` breakage and Free-tier FBX export lock).
- **Godot `TwoBoneIK3D` & Fighter Rig Invariant**: Enforce `TwoBoneIK3D` `SECONDARY_DIRECTION_MINUS_Z` bone-roll rule + `min_foot_forward_dot >= 0.45` invariant on `yrelica_fighter_rigged.glb`.

---

## 6. Universal Engine-Agnostic AAA Animation & Motion Matching Workflow

### High Level Context
Empirically proven animation pipeline boundaries and locomotion physics invariants that transfer cleanly across **Godot 4.7.2**, **Unreal Engine 5**, and **Unity**. Separating commercial-clean optical mocap sourcing from Motion Matching runtime execution prevents license contamination, foot-skating crossfades, and fragile single-clip Python workarounds.

### Commercial-Clean Engine-Agnostic Toolchain & License Boundaries
- **APPROVED (`$0` Commercial-Clean)**:
  - **NVlabs/GEM-X**: Apache-2.0, ungated, zero SMPL weights, `3.65 GB` VRAM on RTX 5060 Ti 16GB, native 77-joint SOMA (`D:\dev\tools\gem-x\gem_pt_to_soma_bvh.py`).
  - **100STYLE**: CC BY 4.0, 60 Hz multi-cam Vicon optical mocap BVHs only (zero `Geno.fbx` mesh), archived at `D:\dev\tools\100style\`.
  - **Adobe Mixamo**: Free commercial optical mocap (`Action Adventure Pack` + `Locomotion Pack` archived in `D:\dev\tools\mixamo_raw\`).
  - **`mrqasuka/godot-motion-matching`**: Pure MIT C++ GDExtension `PoseSearch` + Hermite-cubic `BlendStackNode`, verified natively on Godot `4.7.2` with zero Epic/UE5 sample assets.
- **REJECTED FOR SHIPPING**:
  - Non-commercial `SMPL` / `SMPL-X` / `LAFAN1` / `Bandai-Namco` weights.
  - Epic UE5 `GASP` sample assets (UE-only license).
  - `bones-studio/seed` (`BONES-SEED`: gated, `758 GB`, `$1M` annual revenue cap auto-termination).
- **CAVEAT (Cascadeur)**:
  - Cascadeur `2026.3.2` breaks `cascadeur-mcp` `v0.1.0` (`NATIVE_BUILD_UNVERIFIED` expects `2026.2.3` build `44356`, plus `DataViewer.get_any_description_value_by_name` Python API break), and the Free tier disables FBX export. Only consider Indie (`$8/mo`) downgraded to `2026.2.3` for batched hero combat AutoPhysics passes.

### Five Empirically Proven Engine-Agnostic AAA Locomotion Laws
- **Law 1 (Zero Wide-Stance SLERP Drag)**: Never SLERP-blend a wide braking stance into Idle while clamping soles to `Z=0` — that mathematically forces both boots to skate across the floor. Either use a clip that naturally completes a lifted recovery step into Idle's 3D `(X, Z)` footprint, or append an analytical 2-bone leg IK 1-foot lifted recovery step (`tools/ik_recovery_step.py`: `0.000m` XY slide, `0.0°` planted yaw twist, exact 3D `(X, Z)` landing).
- **Law 2 (Velocity-Based Phase Matching / Motion Matching)**: Static foot-position lead checks pick the wrong leg `~47%` of the time in Jog/Sprint (causing opposite-thigh invisible-chair crossfade collapses). Always match by relative foot velocity or use `PoseSearch` + `BlendStackNode` with manual `AnimationTree.advance(delta)` (eliminates 1-frame root-motion lag and cuts torture yaw spikes `27.6 -> 19.5 deg/tick`).
- **Law 3 (Flat-Ground Foot-IK Horizontal Lock)**: Never run soft-knee horizontal inward reach clamping on flat ground (`pelvis_ground_offset_modifier.gd`); guard horizontal inward foot pull strictly to stairs/slopes so ramping IK weight `0 -> 1` never drags planted boots laterally inward.
- **Law 4 (Stance & Hips Breathing Hygiene)**: Avoid abnormally wide duck-footed Idles (`52cm` / `45°` toe-out forces planted floor twist) and never drop Hips `>6mm` in Idle breathing (stacks with mocap drift to buckle knees forward). Carry camera-readable Idle breathing in chest/shoulders/arms/level head, and pause `PoseSearch` re-selection when settled in Idle so `BlendStackNode` does not reset Idle time every frame.
- **Law 5 (Database Quality Over Single-Clip Python Hacks)**: Motion Matching eliminates `StateMachine` entry pops, but cannot fix placeholder single-frame clips (e.g., old `Dash`) or over-edited single clips. Scale AAA locomotion by feeding cohesive multi-clip optical mocap databases into `PoseSearch` + `BlendStackNode`, reserving stylized/AutoPhysics tools for hero combat moves.
