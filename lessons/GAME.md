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

## 4. Studio Video-to-Rig Motion Synthesis vs Real-Engine Combat Feel Authority

### High Level Context
Empirical evaluation of `gemini-omni-1.2-flash` for cel-shaded combat choreography showed that generative video cannot guarantee rigid-body contact physics, recoil impulse, or deterministic hitstop timing for direct final-pixel combat rendering. However, when paired with calibrated Blender studio keyframes and local `NVlabs/GEM-X` 3D motion extraction, `gemini-omni-1.2-flash` is highly effective for generating expressive stylized motion drafts pulled straight from imagination.

### Technical Specifics & Domain Invariant
- **Omni 1.2 Flash Scope (`ACTIVE` for Studio Video-to-Rig Motion Synthesis; `DORMANT` Only for Direct Final-Pixel Combat Rendering)**: Stage 2 generative video (`gemini-omni-1.2-flash`) in [lookdev-rhythm-video](file:///C:/Users/marve/.antigravity/projects/personal-os/skills/lookdev-rhythm-video/SKILL.md) is **ACTIVE** specifically for **Studio Video-to-Rig Motion Synthesis** (`Blender Keyframes -> Omni -> local GEM-X -> Blender SOMA -> Godot`), and remains **DORMANT** only for direct final-pixel combat choreography/rendering until Google video generation reaches Seedance-tier combat physics.
- **Real Engine Code Over Video Interpolation**: Implement and tune combat feel directly in Godot engine code—deterministic **hitstop**, `TimeScale` slow-mo (preserving the unified `t_heard` musical clock), **FOV punch**, directional **camera shake**, and **audio bus ducking**—combining **ZZZ 5-stage parry feel** with the **Yrelica rhythm core**.
- **Active Vertical-Slice Pipeline**: Pair real Godot engine slices (`D:/dev/yrelica`) with **Nano Banana** concept art / character turnarounds, 3D modeling & rigging (`TRELLIS.2` + Blender), **Studio Video-to-Rig Motion Synthesis** (`Blender -> Omni -> GEM-X -> SOMA -> Godot`), sliced level design, **Lyria 3** ADC music (`$10/mo` budget ledger + FFmpeg beat/SFX prototyping), and multimodal reference-video teardowns.

---

## 5. Blind Fresh-Eyes Visual Critique & World-Space Ground-Truth Metrics

### High Level Context
During Yrelica character locomotion and stair-IK tuning (`2026-12-19`), a classic Goodhart's Law and self-grading failure occurred: an automated test harness reported `24/24 GREEN`, and author-selected screenshots stamped with green HUD status banners were self-certified as passing—even though direct human inspection immediately exposed twisted/hyper-bent ankles, cramped crab-squat legs, waist mesh pinching, and stiff plank-like scarf geometry. Measuring internal controller variables (`current_spine_pitch_deg`, requested IK targets) proved only that the script wrote its own variables, not that the final rendered character skeleton or mesh looked anatomically sound.

```mermaid
flowchart LR
    Pre["Pre-Flight Data Check\n(sous high verifies dataset facts)"] --> Case["1 Atomic Behavior / Case\n(2-4 min focused split step,\nNO mega-batching)"]
    Case --> Impl["game-dev-worker\n(Writer · 2-Min Upward-Bounce Rule)"]
    Impl --> Probe["Fast Inner-Loop Micro-Probe\n(probe_case.mjs ~10s + read_file MP4\nFPS 12-16 on <=0.5s strides)"]
    Probe -->|Inner Regression| Impl
    Probe -->|Mode A: Live Discovery| OpCheck["Hand Clickable 720p / $0.07 360p Link\n+ Factual Summary (clip, v_opt, play_rate)\nStraight to Operator (5s Gut Check)"]
    OpCheck -->|Iterate Draft| Case
    OpCheck -->|Operator Approves Keeper\nMode B: Checkpoint Certification| CleanCap["Clean HUD-Free --hd 2-5s 60fps 4-Angle MP4\n+ 2-3 Full-Res PNG Keyframes\n(--clean-hud --contact-sheet)"]
    CleanCap --> Blind["Blind visual-critic\n(gemini-4-neon-high, 1 Focused Clip ~2m,\nNeutral Rig Tier, Zero Code/Metric Bias)"]
    Blind -->|VERDICT: REJECT| Impl
    Blind -->|VERDICT: PASS\n0 BLOCKERs| Regress["Full-Suite Regression\n(run_evalset.mjs --suite all)\n+ Clean Checkpoint Commit"]
```

### Technical Specifics & Domain Invariant
- **Two-Speed Visual Iteration Loop (Live Discovery vs Checkpoint Certification)**:
  - **(a) Live Discovery Mode (Operator Actively Present)**: Run a **2–4 min focused split step** -> render a fast **~10s 720p `probe_case.mjs`** capture (or **`$0.07` 360p Omni raw MP4**) -> hand the clickable video link + factual summary (`source clip`, `v_opt`, `play_rate`) straight to the operator for a **5-second gut check**. **ZERO 5-minute blind critic wait on experimental drafts.**
  - **(b) Checkpoint Certification Mode (Operator Approves a Keeper for Commit, or Unattended Autonomous Runs)**: Render `--hd` clean HUD-free captures -> dispatch blind `visual-critic` (`gemini-4-neon-high`) scoped to **1 focused clip (~2 min)** -> upon `VERDICT: PASS`, run `node tools/run_evalset.mjs --suite all` + clean checkpoint commit.
- **Pre-Flight Data Check, 2-Minute Upward-Bounce & Failed-Worker Inspection Guard**: Before dispatching medium executors on asset swaps, `sous` (`high`) MUST verify empirical dataset ground truth first. If a worker's empirical measurements contradict dispatch assumptions, it MUST abort within 2 minutes and bounce upward instead of silently downgrading an asset. NEVER promote uncommitted files left by a `FAILED` or timed-out worker without inspecting the full `git diff` (never `--stat` alone) and watching full clips (`0.0s`–end) at `>= 12 fps`.
- **Atomic Single-Block Focus Discipline (Ban Mega-Batching)**: Never mega-batch 5–6 unrelated visual or animation fixes into a single 14-minute turn. Every `game-dev-worker` dispatch MUST target **1 focused atomic behavior/case** (target **2–4 min** focused split steps, small focused diff). Only AFTER blind `visual-critic` returns `VERDICT: PASS` at checkpoint certification, run the full-suite regression check (`node tools/run_evalset.mjs --suite all`) and create a clean checkpoint commit before starting the next block.
- **Worker Inner-Loop Video/Audio Debug Micro-Probe (FPS 12–16 Microscope, Not Certification)**: `game-dev-worker` is permitted and encouraged to run a fast single-case probe (e.g., `node tools/probe_case.mjs --case <id>`, ~10–15s), inspect numeric physical contact sensors (**foot slide**, **heel overhang**, **riser penetration**), and watch its own 2–4s 4-angle MP4 snippet directly via `read_file` (`VideoOptions: { FPS: 12..16, ContentLayers: ['frames'] }` on fast motion windows `<= 0.5s` strides, or `['frames', 'audio']` when testing rhythm/SFX) strictly as an **inner-loop debugging microscope** (max **2–3 quick inner tries**) to catch obvious regressions immediately. **Ironclad `Writer != Visual Critic` Guardrail**: The worker MUST NEVER self-certify `VERDICT: PASS` or skip blind `visual-critic` during Checkpoint Certification Mode—blind `visual-critic` remains the sole final visual certification authority.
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

---

## 7. Yrelica North Star & Prompt-to-3D-Animation Studio Pipeline

### High Level Context
Yrelica (`D:/dev/yrelica`, `imaerafukien/yrelica-godot`) is a **long-horizon discovery project**—never rush fake AAA breadth or bloat scope prematurely. The North Star is **one protagonist** with **multiple distinct, music-synced, well-telegraphed ZZZ-style parry animations per enemy hit type**, pulled directly from imagination via a repeatable **Prompt-to-3D-Animation** studio pipeline (`Blender Keyframes -> gemini-omni-1.2-flash -> local NVlabs/GEM-X -> Blender SOMA -> Godot`).

```mermaid
flowchart LR
    KF["1. Blender Studio Keyframes\nStart -> Apex (Breakdown) -> End\n30-45 deg 3/4 Cam + Floor Grid\n+ Soft Contact Shadows + Export 3x3 K"] --> Omni["2. gemini-omni-1.2-flash\n($0.07 360p Draft -> Operator 5s Gut Check\n-> 720p Hero, --strip-audio, 30fps)"]
    Omni --> GEM["3. Local NVlabs/GEM-X\ncamera.intrinsics K + --camera-mode static\n+ --postprocess --soma-assets assets/soma"]
    GEM --> SOMA["4. Blender SOMA -> Fighter GLB\n--snap-end-pose Idle_Combat\n(0-Pop Animation Chaining)"]
    SOMA --> Godot["5. Godot 4.7.2 (Yrelica)\nBeat-Synced ZZZ Parry Feel\n& Motion Matching Runtime"]
```

### Verified GEM-X Precision Engineering Hooks (`D:/dev/tools/gem-x/docs/DEMO.md`)
All hooks below are empirically verified against the installed local `NVlabs/GEM-X` documentation ([DEMO.md](file:///D:/dev/tools/gem-x/docs/DEMO.md)):
1. **Exact Blender 3×3 Camera Intrinsics Matrix `K`**: Export Blender's exact 3×3 pinhole matrix `{"intrinsics": [[fx, 0, cx], [0, fy, cy], [0, 0, 1]]}` and pass it via `camera.intrinsics` / `--intrinsics camera.json`. This eliminates GEM-X's ~21% diagonal-based focal length fallback error and dramatically improves 3D depth/root scale accuracy.
2. **Fixed Static Studio Camera & Contact/IK Postprocessing**: Always invoke `gem-infer motion-video` with `--camera-mode static` (preventing SIFT/homography rotation jitter on clean studio backdrops) and `--postprocess --soma-assets assets/soma` (enabling Contact/IK foot grounding on the native 77-joint SOMA skeleton).
3. **Constant `30 fps` Timeline (Zero Optical-Flow Interpolation)**: GEM-X normalizes video timelines to constant `30 fps` (`network.max_len: 120` local attention). Never apply optical-flow frame interpolation (RIFE/minterpolate) before GEM-X—it injects ghost limbs that corrupt 2D keypoint detection.
4. **Calibrated `30–45°` 3/4 Studio Camera + Floor Grid + Soft Contact Shadows**: Render studio keyframes from a locked `30–45°` 3/4 front angle over a visible perspective floor grid with soft contact shadows directly beneath the boots so both `gemini-omni-1.2-flash` and GEM-X lock ground contact cleanly.
5. **High-Contrast L/R Color-Coded Form-Fitting Proxy Option**: For high-occlusion spins, tornado kicks, or cross-body sword/parry arcs, render a high-contrast left/right color-coded form-fitting proxy rig so Omni and GEM-X never swap left and right limbs mid-spin.
6. **Middle Breakdown Keyframe (`Start -> Apex -> End`)**: For complex parry arcs, anchor the motion with an explicit middle breakdown keyframe (`Start -> Apex -> End`) rather than letting video diffusion hallucinate the impact peak from endpoints alone.
7. **0-Pop Chaining (`--snap-end-pose`)**: During Blender SOMA-to-Godot retargeting, apply `--snap-end-pose` back to canonical `Idle_Combat` so every generated parry/combat clip chains cleanly with zero transition pop.

### Verified Dataset & Tooling Caveats
- **100STYLE `*_FR.bvh` Speed Caveat**: In the `100STYLE` mocap dataset (`D:\dev\tools\100style\`), `*_FR.bvh` stands for **Forwards Run** captured inside a constrained `6×6m` studio room. Empirical measurement shows max root speed is **`1.8–2.8 m/s`** with **zero steady sprints `>= 2.8 m/s`** (slower than `mixamo/jog` at `3.41 m/s`). Never dispatch a worker to replace a high-speed Sprint with `100STYLE *_FR.bvh`.
- **`NVlabs/nanolize` Verdict — SKIP for 3D Animation**: Audited `NVlabs/nanolize` — it is an Apache-2.0 code-simplification + Linux/Slurm Blender suite with **zero neural 3D or motion weights** and **no GDScript support**. Skip it for Yrelica animation synthesis.

### Yrelica Project Style Prompt Profile (Video-Gen Doctrine)
- **Target Motion Language**: *"3D anime action-RPG in-game locomotion/combat animation cycle in the stylized motion language of Zenless Zone Zero and Wuthering Waves"* — empirically validated in `omni_jog_varD_3d_anime_cue` to break `gemini-omni-1.2-flash` out of suburban live-action realism.
- **Poisoned Words Denylist (Banned for Yrelica)**: `"jog"`, `"jogging"`, `"treadmill"`, `"fitness"` — these trigger vertical fitness bounce and tight chest-height arms.
- **Cyclic Runway Keyframe Rule**: Prefer `--no-last-frame` on cyclic runway drafts whenever an upright Blender end keyframe would stiffen the silhouette or force an unnatural upright snap.

### Verified End-to-End Motion Synthesis & Mechanical Sensor Milestones
- **End-to-End Root-Motion Synthesis Proven**: `Kling 4.0 -> 30fps -> GEM-X (exact 3×3 K) -> finalize_root_motion_clip.py (sagittal L/R mirror + Blender rotation_quaternion_wxyz Hero Idle loader)` verified end-to-end with **`93.7%` travel accuracy**, **`0` pops**, and **`25/25` evals PASS**.
- **Rigid-Boot Guardrail & 8-Angle Capture Rig**: Shipped the **1-DOF Rigid-Boot Toe & Foot-Splay Guardrail** backed by 4 mechanical sensors (`max_planted_toe_curl_deg`, `max_toe_twist_deg`, `max_run_foot_splay_deg`, `max_turn_non_pivot_lift_m`) plus the **`--8angle`** cardinal capture rig in `probe_case.mjs`.
- **GPU `Skin.get_bind_pose()` vs Rest Fixer**: In `yrelica_fighter_rigged.glb`, `SkeletonProfileHumanoid` Rest Fixer zeroes `get_bone_global_rest(LeftFoot/RightFoot)` while GPU `Skin.get_bind_pose()` retains a `+32.89 deg` pitch offset — always use true GPU `Skin` inverse bind basis for world-space foot pitch/sole alignment.
- **Premature Idle Foot-IK Latch**: `pelvis_ground_offset_modifier.gd` `_idle_foot_lock_active` latches world `(X, Z)` footprints on the first frame `horiz_speed < 0.05` (during the `0.20s` Walk->Idle blend), freezing legs in a wide mid-walk split until delayed until blend settlement.
- **Movement Milestone**: All base locomotion loops (`custom/hero_idle`, `omni/walk`, `omni/jog`, `custom/zzz_dash_glide`, `omni/sprint`, `kling_run_stop_sprint_L/R`) now replaced (zero Mixamo loops left in active core locomotion).

---

## Locomotion evals must cover stops at multiple gait phases and stair descent, not only happy paths

Operator playtest found Walk->Idle and stair-descent bugs that 26/26 green evals missed because cases only stop at one fixed frame and never assert no-airborne on stair descent. Every locomotion fix must add adversarial cases: (a) release input at several gait phases (peak split, mid-swing, toe-off), (b) stair descent never enters JUMP/Fall, (c) top-landing exit settles without sustained knee-lift, (d) mid-stair 180 turn. Metric-only green is not proof; operator recordings are the ground truth.

---

## 8. Live Video+Audio Craft Gate, No-Curve-Grading Shipped-Game Standard & Rebase onto `rhythm-relic-lab` (`2027-01-02`, `dec-1798825318-531ae1`)

### High Level Context
On `2027-01-02`, two sequential critic-calibration failures exposed both halves of the quality trap:
1. First, `gameplay-critic` emitted `VERDICT: PASS` on `poc-25d-metroidvania` backed by `26/26` green Node tests and a `32/32` Blood WASM fairness oracle—even though a 3-second watch of the live gameplay video (`.state/calibration/game/reject_2027_01_02_poc25d.mp4`) immediately revealed visual-audio slop (`1–2/10`) because Axis 4 had a headless PCM escape hatch and no live craft rubric.
2. Second, mislabeling the Nov 2026 `rhythm-relic-lab` geometric graybox as a "gold standard" caused `gameplay-critic` to curve-grade programmer rectangles/circles as "hitting a real fun-bar" and emit `VERDICT: PASS`. The operator corrected this sharply: *"The graybox is also slop. We're nowhere near Hollow Knight quality here."* The clip was renamed to `.state/calibration/game/floor_nov2026_lab_timing_only.mp4` and permanently demoted to a **`3–4/10` Timing/Readability Minimum Floor ONLY**.

### Technical Specifics & Domain Invariant
- **Headless Tests Are Necessary, NEVER Sufficient**: Passing `npm test`, `blood test`, or `run_fairness_qa.mjs` proves math invariants only—never visual readability, art/animation craft, musical cohesion, or combat playfeel.
- **No-Curve-Grading Shipped-Game Standard (`>= 7.0/10` Default Pass Bar)**: Every `gameplay-critic` audit MUST print an un-curved **`Shipped-Game Quality Score (1–10 vs Hollow Knight / Nine Sols / Hi-Fi Rush)`** anchored strictly to real shipped indie/AA benchmarks (*Hollow Knight*, *Nine Sols*, *Hi-Fi Rush*, *Katana ZERO*). Geometric programmer grayboxes (including `floor_nov2026_lab_timing_only.mp4`) are **`3–4/10`** and MUST receive **`VERDICT: REJECT`** on the default Real Shipped-Game Bar—NEVER flattered as "Hollow Knight quality" or "crisp art". Only an explicit **`MODE: TIMING_FLOOR_CHECK`** invocation (strictly verifying mechanical clock/sync/capture plumbing) may emit `VERDICT: PASS` on a graybox, and MUST still print `Shipped-Game Quality Score: 3–4/10 (GRAYBOX — NOT SHIPPED QUALITY)`.
- **Mandatory Live Video+Audio Gate (`MISSING_LIVE_VIDEO_AUDIO_EVIDENCE`)**: Every playable `GAME` checkpoint MUST supply a real rendered browser/engine video+audio capture (`>= 10s` of active movement + combat + audio) inspected by `gameplay-critic` via `read_file({ VideoOptions: { ContentLayers: ['frames', 'audio'], FPS: 3..6, MediaResolution: 'medium' } })` across all 5 axes—explicitly gating all 6 Axis 5 craft dimensions against real shipped games while treating `.state/calibration/game/floor_nov2026_lab_timing_only.mp4` strictly as the minimum timing/readability floor. Missing live video+audio forces automatic `VERDICT: REJECT`.
- **Blind Calibration Eval on Every Rubric Change**: Whenever `gameplay-critic`'s rubric changes, run a neutral-filename **Blind Calibration Eval** against `.state/calibration/game/reject_2027_01_02_poc25d.mp4` (must output `VERDICT: REJECT`, `1–2/10`) and `.state/calibration/game/floor_nov2026_lab_timing_only.mp4` (must output `VERDICT: REJECT`, `3–4/10` on the default Real Shipped-Game Bar; `VERDICT: PASS` ONLY under explicit `MODE: TIMING_FLOOR_CHECK` with the `GRAYBOX — NOT SHIPPED QUALITY` banner).
- **Authoritative Playable Base Rebase (`dec-1798825318-531ae1`)**: `rhythm-relic-lab` (`C:/Users/marve/.gemini/antigravity/scratch/rhythm-relic-lab`) is promoted to `role: "primary-playable-base"` (`verifyCommand: "npm test && npm run build"`, `timingFloorReferenceVideo` + `shippedQualityBenchmark` wired in `.state/projects.json`), while `poc-25d-metroidvania` is marked `role: "archived-poc-experiment"`. Treat `rhythm-relic-lab`'s clean 120Hz timing clock and directional cues strictly as the mechanical starting floor—NOT the visual/art finish line—and build real authored art, animation, worldbuilding, and game-loop depth toward `>= 7.0/10`.
