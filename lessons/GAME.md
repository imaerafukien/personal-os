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
