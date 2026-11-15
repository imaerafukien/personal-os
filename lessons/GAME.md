# GAME Domain Technical Lessons & Invariants

This document captures foundational architectural invariants and greenfield engineering lessons for the `GAME` domain, distilled from building and re-architecting `Rhythm Relic Feel-Lab` (`AGE-29`, `v0.1 -> v0.3 Option 2`).

```mermaid
flowchart TD
    Research["1. Primary Domain Research First\n(DSP Clocks, Hardware Latency, Swept Geometry)"] --> Telemetry["2. Instrument Timing & Feel Early\n(Calibrator, Signed Delta Ruler, Trace JSON)"]
    Telemetry --> SingleClock["3. Single Authoritative Beat Curve\n(Synthesis Schedule == Piecewise BeatTimeline)"]
    SingleClock --> InputProj["4. Hardware Input Projection\n(getOutputTimestamp + KeyboardEvent.timeStamp - userOffsetSec)"]
    InputProj --> PureCore["5. Engine-Agnostic src/core/\n(Portable to Godot 4 / FMOD via ITransportSnapshot)"]
```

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
- **Domain Research & Calibration First**: For non-trivial feel/DSP/physics problems, execute grounded primary research (`docs/RESEARCH-*.md`) and verify calibration UI against the exact gameplay clock (`3 · 2 · 1` pre-countdown, zero early visual offset bias, key-repeat guard, live `±5ms` offset nudging).
