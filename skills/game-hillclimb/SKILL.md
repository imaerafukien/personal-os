---
name: game-hillclimb
description: >
  Unified 4-Pillar Game Development Hill-Climb Protocol covering Animation Quality, 3D Asset Quality
  (hard-surface procedural vs organic anime hybrid), Environment & Arenas, and Game Mechanics & Feel.
  Use when iterating on Yrelica (or any GAME domain vertical slice) to run noise-controlled, sensor-backed,
  two-speed visual and playtest hill-climbing with a strict >= 3 critic-round circuit breaker.
---

# Unified 4-Pillar Game Hill-Climb Protocol

Noise-controlled, ground-truth hill-climbing methodology for `GAME` (Yrelica / Godot 4.7), uniting the measurement discipline of [local-llm-hillclimb](file:///C:/Users/marve/.antigravity/projects/personal-os/skills/local-llm-hillclimb/SKILL.md) with the empirical visual/timing invariants of [lessons/GAME.md](file:///C:/Users/marve/.antigravity/projects/personal-os/lessons/GAME.md).

---

## 0. The Shared 5-Stage Hill-Climb Loop

Every pillar runs the **exact same 5-stage loop**. Never tune parameters blindly, never mega-batch unrelated fixes, and never self-certify via internal controller variables.

```mermaid
flowchart TD
    S1["1. Baseline Capture\nPre-Flight Data Check +\nExact Visual/Metric Baseline"] --> S2["2. Invariant & Ceiling Definition\nName the 1 Experience-Critical Invariant\n& Physical/Pipeline Ceiling"]
    S2 --> S3["3. Atomic 1-Block Iteration\n1 Focused Case / Asset / Zone (2-4 min)\nBan Mega-Batching · 2-Min Upward Bounce"]
    S3 --> S4["4. Deterministic Ground-Truth Sensors\nWorld-Space / External Measurements\n(Zero Self-Referential Controller Checks)"]
    S4 -->|Sensor Regression| S3
    S4 --> Mode{"5. Two-Speed Verification"}
    Mode -->|"Mode A: Live Discovery\n(Operator Present)"| Live["Fast ~10s 720p Probe / $0.07 360p Draft\n-> 5-Second Operator Gut Check"]
    Live -->|Iterate Draft| S3
    Live -->|Keeper Approved| Cert
    Mode -->|"Mode B: Checkpoint Certification\n(Commit / Autonomous)"| Cert["HUD-Free --hd Multi-Angle Capture\n-> Blind visual-critic (gemini-4-neon-high)\n& Playtest Gate (Pillar 4)"]
    Cert -->|"VERDICT: REJECT\n(< 3 rounds)"| S3
    Cert -->|"REJECT >= 3 Rounds"| Breaker["CIRCUIT BREAKER\nSTOP Code-Tweaking!\nAudit Pipeline / Generator / Rig"]
    Cert -->|"VERDICT: PASS\n(0 BLOCKERs)"| Ship["Full-Suite Regression\n+ Clean Checkpoint Commit"]
```

### Core Loop Laws
1. **Baseline Capture (Pre-Flight Data Check)**: Measure the current clip, mesh, arena, or timing path *before* editing. Record source clip speeds, tri counts, clock deltas, or render captures first so workers cannot invent false premises.
2. **Invariant & Ceiling Definition**: Name the single experience-critical invariant (e.g., *zero foot-slide during stance*, *single `t_heard` clock authority*, *manifold watertight prop at 1 m = 1 unit*) and the **hard ceiling of the current tool** (e.g., *code sculpting hits an organic anime face ceiling*; *100STYLE `*_FR.bvh` caps at 1.8–2.8 m/s*).
3. **Atomic 1-Block Iteration (Ban Mega-Batching)**: Target **1 atomic behavior, 1 asset, 1 arena zone, or 1 mechanic** per 2–4 min step. If empirical reality contradicts assumptions, abort within **2 minutes** and bounce upward instead of silently degrading quality.
4. **Deterministic Ground-Truth Sensors**: Measure **independent external or world-space state** (`get_bone_global_pose()` + true GPU `Skin.get_bind_pose()`, watertight mesh topology, navmesh/collider clearance, independent latency-sweep harness) — never internal requested IK targets or self-consistent telemetry.
5. **Two-Speed Verification (`Writer != Visual Critic`)**:
   - **Mode A — Live Discovery (Operator Present)**: Render a fast `~10s` 720p `probe_case.mjs` capture (or `$0.07` 360p Omni raw MP4) and hand the clickable link + factual summary straight to the operator for a **5-second gut check**. Workers may inspect their own 2–4s clip at `FPS: 12..16` strictly as an inner-loop microscope (max 2–3 tries), never as certification.
   - **Mode B — Checkpoint Certification (Keeper Commit / Autonomous)**: Render **HUD-free `--hd` multi-angle captures** (zero debug banners or green PASS badges) and dispatch blind read-only `visual-critic` (`gemini-4-neon-high`) with zero code/diff/metric bias (or run the mandatory Operator Playtest Gate for Pillar 4). On `VERDICT: PASS`, run full-suite regression (`node tools/run_evalset.mjs --suite all`) and create a clean checkpoint commit.

---

## 1. The 4-Pillar Rubric

| Pillar | Primary Pipeline & Toolchain | Tool Ceiling & Scope Boundary | Deterministic Ground-Truth Sensors | Verification Gate |
|---|---|---|---|---|
| **1. Animation Quality** | `Blender Keyframes -> Omni 1.2 / Kling -> local NVlabs/GEM-X (exact 3×3 K, --camera-mode static, --postprocess) -> Bloodshot (ground, retarget, godot_check) / Blender SOMA (--snap-end-pose) -> Godot 4.7` | 100STYLE `*_FR.bvh` max `1.8–2.8 m/s` (no steady sprint); never RIFE-interpolate before GEM-X (`30 fps` constant); never SLERP wide braking stance into Idle | Post-IK world-space bones (`get_bone_global_pose()` + GPU `Skin.get_bind_pose()`): foot slide (m), sole slope & rigid-boot toe curl/twist (`max_planted_toe_curl_deg`, `max_toe_twist_deg`, `max_run_foot_splay_deg`), loop seam delta, `godot_check` fidelity audit | Mode A: `probe_case.mjs` / `$0.07` 360p Omni gut check.<br>Mode B: `--hd` **8-angle / 4-angle** HUD-free MP4 + PNGs -> blind `visual-critic` (rig-tier calibrated) |
| **2. 3D Asset Quality** | **Split Track**:<br>**(A) Hard-Surface Props / Weapons / Seamless PBR**: Blood/Bloodshot code-first (`Mesh3D`, `1024³ SdfGrid`, `glb_export.blood`, `pkg/materials` OpenPBR 1.0)<br>**(B) Organic Anime Characters**: `Nano Banana` turnaround -> `TRELLIS.2` / Blender sculpt + retopo + clean rig | **Code-first wins** on hard-surface geometry, weapons, mechanical props, modular trim, & seamless PBR tiles.<br>**Code-first hits its organic ceiling** on expressive anime faces, stylized hair silhouettes, and deformation-ready shoulder/hip topology — use hybrid concept/retopo/kitbashing there | Manifold/watertight check, zero flipped/zero-length normals, tri-budget & material/draw-call budget, texel density uniformity, pivot/origin at ground contact (`y = 0`), `-Z` forward alignment, metric scale, `glb` import sanity in Godot | Mode A: Fast turntable preview -> 5s gut check.<br>Mode B: **4-angle turntables under 3 lighting rigs** (cel-shaded, rim-lit combat, neutral clay/wireframe) -> blind `visual-critic` |
| **3. Environment & Arenas** | Blood/Bloodshot procedural architecture modules + seamless OpenPBR 1.0 tile maps + `RoomGraph` graybox -> Godot 4.7 arena scene | Keep combat arenas uncluttered for sight-reading telegraphs; never rely on raw visual stair meshes for high-speed jog/sprint collision | Collider & `NavigationMesh` clearance widths, **`<= 35°` invisible smooth ramp collider over stairs** (jog/sprint rides ramp; walk/idle uses steps), camera occlusion `%` along orbital combat arcs, **figure-ground luminance/hue contrast** behind combat telegraphs, frame-time stability at 60fps | Mode A: Flythrough + combat-cam sweep probe -> 5s gut check.<br>Mode B: HUD-free orbital & traversal MP4 + wireframe/collider overlay audit -> blind `visual-critic` + traversal evals |
| **4. Game Mechanics & Feel** | **`rhythm-relic-lab`** (`primary-playable-base`, Nov 2026 2D engine, `dec-1798825318-531ae1`) + Godot 4.7 authoritative gameplay core (`BeatTimeline`, `SweptHitbox`, `CombatEngine`, `ZZZ` 5-stage parry) + optional Blood `--emit cdylib` pure math (`pkg/motion` springs, `pkg/timeline` C1 `TimeRamp` hitstop) | Build Yrelica's active playable slices on `rhythm-relic-lab` (treating its `3–4/10` geometric graybox strictly as a timing/readability minimum floor while pushing art, animation, worldbuilding, and game loop toward *Hollow Knight* / *Nine Sols* / *Hi-Fi Rush* `>= 7.0/10`); never split audio/input/visual clocks; never pause master `t_heard` during `45ms`/`90ms` hitstop or `0.5x` slow-mo | **Single-authority `t_heard` clock invariant**: `|deltaMs| < 1 quantum` on-beat & `deltaMs ≈ k` at known offset `k` across **`30ms` wired & `180ms` Bluetooth** latency sweeps × tempo transitions × slow-mo entry/exit × `R` restart epochs; velocity-coupled hitbox radii; `J`-spam armor/poise immunity & boss multi-break TTK (`>= 25s`) | Deterministic adversarial combat/sync suite + `poc-combat-qa` oracle + **mandatory `>= 10s` live rendered video+audio capture** scored un-curved (`1–10` vs *Hollow Knight* / *Nine Sols* / *Hi-Fi Rush*, `>= 7.0/10` default pass bar; `.state/calibration/game/floor_nov2026_lab_timing_only.mp4` is `3–4/10` timing floor ONLY) -> **Independent calibrated 5-axis `gameplay-critic` (`gemini-4-neon-high`)** -> **Mandatory Hands-On Operator Playtest Gate** (headless unit tests and the `flash` `browser` subagent NEVER certify gameplay craft or feel!) |

---

## 2. Pillar Deep-Dive Notes

### Pillar 1: Animation Quality
- **World-Space Truth Only**: Because `SkeletonProfileHumanoid` Rest Fixer zeroes `get_bone_global_rest(LeftFoot/RightFoot)` while GPU `Skin.get_bind_pose()` retains a `+32.89°` pitch offset on `yrelica_fighter_rigged.glb`, always evaluate sole pitch/slope against the true GPU `Skin` inverse bind basis.
- **Bloodshot + GEM-X Synergy**: Use Bloodshot's pure-Blood `solve/ground.blood`, `solve/retarget.blood`, and `eval/godot_check.blood` as deterministic post-processing / pre-import sanity stages alongside `NVlabs/GEM-X` and Blender SOMA.
- **Zero Single-View Captures**: Side-view-only renders hide knee valgus, foot roll, torso twist, and back clipping. Always verify with multi-angle (`--8angle` or 4-angle) captures.

### Pillar 2: 3D Asset Quality (Hard-Surface vs Organic Split)
- **Why Split Explicitly?**
  - **Pure Code Sculpting (Blood / Bloodshot)** excels when precision, symmetry, bevel consistency, UV tiling, and instant parametric iteration matter: katanas, relic blades, gauntlets, arena pillars, railings, trim kits, and seamless OpenPBR 1.0 textures (`512×512` in `121 ms`). Every parameter tweak compiles deterministically to a clean `.glb`.
  - **Organic Anime Characters** require nuanced 2D-to-3D silhouette appeal (facial planes, eye sockets, hair clump volume, cel-shadow normal editing, clean joint deformation loops). Trying to code-sculpt an anime protagonist in SDFs wastes hours hitting an artistic ceiling; instead, start from **Nano Banana** locked turnarounds -> **TRELLIS.2** / Blender retopology + kitbashing -> manual normal/weight polish.
- **Required Turntable Trio**: Always inspect every hero asset under (1) **target cel shader**, (2) **dramatic rim-light combat rig**, and (3) **neutral flat/clay + wireframe** across 4 cardinal angles.

### Pillar 3: Environment & Arenas
- **Combat Readability First**: An arena that looks detailed in stills can ruin rhythm-action combat if noisy floor albedo swallows parry telegraphs or pillars clip the third-person camera.
- **Stair Ramp Invariant**: Run/sprint traversal over stairs MUST ride an **invisible smooth ramp collider (`<= 35°`)**; reserve stepped stair animation + stepped foot IK strictly for slow walk and grounded idle.
- **Procedural Blockout Speed**: Build `RoomGraph` layouts and modular wall/floor/pillar kits parametrically so corridor widths, sightlines, and jump/dash clearances adjust in seconds when playtests reveal cramped spacing.

### Pillar 4: Game Mechanics & Feel
- **Live Video+Audio Gate & No-Curve-Grading Shipped-Game Standard (`Writer != Gameplay Critic`)**:
  - Headless unit tests (`npm test`, `blood test`, `run_fairness_qa.mjs`) are **necessary but NEVER sufficient** to pass `gameplay-critic`.
  - Under `GAME_STUDIO`, every `GAME` playable build checkpoint MUST supply a real rendered browser/engine video+audio clip (`>= 10s` of active movement + combat + audio) for independent read-only **`gameplay-critic`** (`gemini-4-neon-high`) to watch and listen to via `read_file({ VideoOptions: { ContentLayers: ['frames', 'audio'], FPS: 3..6, MediaResolution: 'medium' } })`, scored un-curved (`1–10`) against real shipped benchmarks (*Hollow Knight*, *Nine Sols*, *Hi-Fi Rush*, *Katana ZERO*; **`>= 7.0/10`** required for default `VERDICT: PASS`). Missing live video+audio capture forces automatic `VERDICT: REJECT` (`MISSING_LIVE_VIDEO_AUDIO_EVIDENCE`).
  - **Zero Graybox Flattery**: `.state/calibration/game/floor_nov2026_lab_timing_only.mp4` is strictly a **`3–4/10` Timing/Readability Minimum Floor ONLY** (NOT gold, NEVER praised as shipped quality). Any geometric programmer graybox MUST receive `VERDICT: REJECT` (`3–4/10`) on the default Real Shipped-Game Bar; only explicit **`MODE: TIMING_FLOOR_CHECK`** may emit `VERDICT: PASS` for mechanical timing/capture verification while still printing `Shipped-Game Quality Score: 3–4/10 (GRAYBOX — NOT SHIPPED QUALITY)`.
  - **Blind Calibration Eval Law**: Whenever `gameplay-critic`'s rubric changes, run a **Blind Calibration Eval** using neutral filenames against `.state/calibration/game/reject_2027_01_02_poc25d.mp4` (must output `VERDICT: REJECT`, `1–2/10`) and `.state/calibration/game/floor_nov2026_lab_timing_only.mp4` (must output `VERDICT: REJECT`, `3–4/10` on the default Real Shipped-Game Bar; `VERDICT: PASS` ONLY under explicit `MODE: TIMING_FLOOR_CHECK` with the `GRAYBOX — NOT SHIPPED QUALITY` banner).
  - Antigravity's built-in `flash` `browser` subagent NEVER satisfies gameplay certification.
- **Zero Self-Grading Feel**: Passing `maxErrMs: 0` in a unit test proves internal mathematical consistency, **not** that visuals read cleanly, music/SFX cohere, or a parry feels snappy in human hands. Every Pillar 4 milestone requires **5-axis `gameplay-critic` (`VERDICT: PASS`, `0 BLOCKER`s)** followed by an explicit **hands-on Operator Playtest Gate** before closing.
- **Optional Blood `cdylib` Seam**: When deterministic analytical springs (`pkg/motion`), C1 hitstop time-ramps (`pkg/timeline`), or floor-contact math need zero-GC native speed shared across Godot GDExtension and offline Python tools, compile a tiny pure-Blood `cdylib` (`blood_motion_abi.dll` + `.h`) and test both sides against the same golden fixtures.

---

## 3. Hard Circuit Breaker (`>= 3` Critic Rounds)

> [!CAUTION]
> **`>= 3` Critic Rounds Circuit Breaker**: If blind `visual-critic` (or the operator playtest gate) rejects the same block **3 times (`>= 3` rounds without `VERDICT: PASS`)**, **STOP tweaking parameters or code immediately.**

Do **not** launch Round 4 of blind trial-and-error. Instead, halt and run a structured **Root-Cause Pipeline Audit** with the operator across 4 layers:
1. **Source / Generator Audit**: Is the upstream clip (`100STYLE`, Omni prompt, TRELLIS mesh) physically incapable of hitting the target silhouette or speed?
2. **Rig / Coordinate Audit**: Is there a hidden bind-pose offset, bone-roll mismatch (`SECONDARY_DIRECTION_MINUS_Z`), or scale/pivot mismatch?
3. **Sensor Audit**: Is the automated harness measuring an internal variable instead of external world-space truth?
4. **Ceiling Re-Scope**: Did we push a tool past its ceiling (e.g., code-sculpting organic hair, or tuning single-clip hacks instead of adding Motion Matching database clips)?

---

## 4. Related References
- Local LLM Hill-Climb methodology (inspiration): [skills/local-llm-hillclimb/SKILL.md](file:///C:/Users/marve/.antigravity/projects/personal-os/skills/local-llm-hillclimb/SKILL.md)
- Blood + Bloodshot local toolchain & radar: [skills/blood-ecosystem/SKILL.md](file:///C:/Users/marve/.antigravity/projects/personal-os/skills/blood-ecosystem/SKILL.md)
- GAME domain technical invariants & Yrelica lessons: [lessons/GAME.md](file:///C:/Users/marve/.antigravity/projects/personal-os/lessons/GAME.md)
- Look-dev & Studio Video-to-Rig pipeline: [skills/lookdev-rhythm-video/SKILL.md](file:///C:/Users/marve/.antigravity/projects/personal-os/skills/lookdev-rhythm-video/SKILL.md)
