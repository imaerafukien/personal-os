# Blood (`v0.0.23`) + Bloodshot (`v0.1.1`) Ecosystem Architecture & Windows Benchmark Reference

Empirical engineering reference for the **Blood** language toolchain and **Bloodshot** 3D/motion studio onboarded on this Windows workstation (`AMD Ryzen 7 5700X 8C/16T`, `RTX 5060 Ti 16 GB`, portable `LLVM 23.1.7`, zero-UAC install).

---

## 1. Cross-Domain Integration Architecture

```mermaid
flowchart LR
    subgraph LocalWin["Local Windows Toolchain (Zero-UAC)"]
        Blood["Blood v0.0.23\nAppData/Local/Programs/Blood/bin/blood.exe\n+ LLVM 23.1.7 (clang, lld-link)"]
        BS["Bloodshot v0.1.1 (315e473)\nscratch/bloodshot"]
    end

    subgraph PureBlood["Verified Pure-Blood Surface (Runs Natively on Windows)"]
        Pkg["Blood pkg/*\nmath · shader · materials (OpenPBR 1.0)\nmotion · timeline · image · decimal · bsqlite"]
        Char["Bloodshot src/character/\nbvh · ground · retarget\nskin_glb · godot_check"]
        Geom["Bloodshot src/geometry/\nMesh3D · sweep3d · 1024^3 SdfGrid\nglb_export"]
        ABI["--emit cdylib --emit-header\nNative Windows .dll + .h + .lib"]
    end

    subgraph Domains["Target Domains"]
        Godot["GAME: Godot 4.7 (Yrelica)\nAuthoritative Runtime Engine\n(Hard-Surface .glb, OpenPBR Tiles,\nMocap Cleanup, GDExtension Math)"]
        EXP["EXP: Isolated Experimental Spikes ONLY\n(pkg/decimal WASM GAAP/XIRR,\nLocal bsqlite/CSV Analytics CLI)"]
        Blocked["STRICTLY EXCLUDED\nAuth · Firestore Rules\nCrypto · TLS (Unaudited Pre-Alpha)"]
    end

    Blood --> Pkg
    Blood --> ABI
    BS --> Char
    BS --> Geom

    Pkg --> Godot
    Char --> Godot
    Geom --> Godot
    ABI --> Godot

    Pkg -.->|"Isolated Branch Only"| EXP
    Pkg x--x Blocked
```

---

## 2. Empirical Windows Benchmarks (`blood-3d-poc`)

All artifacts below were compiled and executed natively on this Windows workstation in `C:\Users\marve\.gemini\antigravity\scratch\blood-3d-poc` using `blood 0.0.23 (#5451f8f8, store vintage #ce5d0f30)` + portable `clang 23.1.7` (`x86_64-pc-windows-msvc`), zero UAC elevation.

| Benchmark / Artifact | Pipeline & Modules Exercised | Measured Result / Output Size | Verified Artifacts in `blood-3d-poc/out/` |
|---|---|---|---|
| **PoC Suite Native Binary** | Full Blood native build (`PoolTasks` parallel runtime) | `1,492,480` bytes (`~1.42 MB` standalone `.exe`) | `blood_3d_poc.exe` |
| **Demo 1 — SDF 3D Anime Cel Turntable** | `pkg/shader` WGSL-subset -> CPU software rasterizer + MSL 3.x transpile + typed controls JSON | Hero `640×480` PNG + 60-frame turntable MP4; emits `13.7 KB` MSL 3.x + `4.97 KB` typed JSON controls | `demo1_sdf_hero.png`, `demo1_sdf_turntable.mp4`, `demo1_shader.msl`, `demo1_shader_controls.json` |
| **Demo 2 — 3D Articulated Fighter Rig + Hitstop** | 19-joint fighter + katana rig, `pkg/motion` analytical springs, `pkg/timeline` deterministic **`90 ms` C1 `TimeRamp` hitstop** (`[1.75s, 1.84s]` frozen at `1.735s`) | **`124 fps`** CPU software pre-vis (`800×400 × 180` frames @ 60fps output) + `960×720` keyframe sheet | `demo2_rig_hitstop_60fps.mp4` (`601 KB`), `demo2_rig_keyframes.png` (`101 KB`) |
| **Demo 3 — OpenPBR 1.0 Raytracer & Seamless Tile Baker** | `pkg/materials` OpenPBR 1.0 procedural recipes + CPU studio raytracer + parallel light orbit (`PoolTasks`) | **`121 ms`** for `512×512` seamless PBR texture tile bake + `900×600` showcase + 60f `480×320` light orbit | `demo3_pbr_seamless_tile.png` (`340 KB`), `demo3_pbr_showcase.png` (`383 KB`), `demo3_pbr_orbit.mp4` (`141 KB`) |
| **Native C-ABI DLL (`cdylib_poc`)** | `blood build --emit cdylib --emit-header` exporting `blood_spring_step`, `blood_hitstop_eval`, `blood_foot_ground_y` | **`96 KB`** (`96,768` bytes) `.dll` + `2,581` bytes `.h` + `3,152` bytes `.lib`; verified callable from Python `ctypes` | `blood_motion_abi.dll`, `blood_motion_abi.h`, `blood_motion_abi.lib` |

### Verified `cdylib` ABI Contract (`blood_motion_abi.h`)
The auto-emitted C header includes compile-time layout assertions (`static_assert(sizeof(blood_motion_abi_SpringState) == 8)`) plus thread-registration and trap-inspection hooks (`blood_thread_enter`, `blood_thread_leave`, `blood_last_trap_code`, `blood_last_trap_msg`), making it directly consumable by both Python `ctypes` tooling and Godot 4 C++ `GDExtension` wrappers.

---

## 3. Bloodshot `v0.1.1` Module Map & Windows Support Matrix

Local checkout: `C:\Users\marve\.gemini\antigravity\scratch\bloodshot` (`v0.1.1`, commit `315e473`, `workspace.blood` pinned to `toolchain: "0.0.23"`).

### Pure-Blood 3D & Character Modules (Usable on Windows Today)

| Subsystem | Key Modules | Role for `GAME` (Yrelica / Godot 4.7) |
|---|---|---|
| **Character Evaluation** | `src/character/eval/godot_check.blood`, `godot_check_json.blood`, `accuracy.blood`, `benchmark.blood` | Automated **Godot 4 fidelity audit** & accuracy/occlusion benchmarks prior to engine import |
| **Character Solvers** | `src/character/solve/ground.blood` (`ground_detect`, `ground_leg`, `ground_solve`), `retarget.blood`, `supports.blood`, `direct.blood` | Deterministic foot-grounding, cross-proportion skeleton retargeting, and support-anchor cleanup |
| **Character Mesh & BVH** | `src/character/mesh/bvh.blood`, `bvh_export.blood`, `skin.blood`, `skin_glb.blood`, `mannequin.blood` | BVH parsing/export and skinned `.glb` generation |
| **Character Rig & Motion** | `src/character/rig/*` (`bones`, `forefoot`, `pronation`, `fingers`, `puppet_graph`, `temporal`), `src/character/motion/*` (`locomotion`, `dynamics`, `mechanics`, `rapid_foot`) | Reference biomechanical rig helpers, forefoot/pronation mechanics, and dynamics validation |
| **Procedural 3D Geometry** | `src/geometry/mesh/mesh3d.blood`, `mesh3d_ops.blood`, `sweep3d.blood`, `spline3d.blood`, `displace3d.blood`, `kdtree3d.blood` | Code-first hard-surface modeling: lathe, sweep, loft, Loop subdivision, mesh displacement |
| **Volumetric SDF & Export** | `src/geometry/sdf/sdf_grid.blood` (`1024³`), `sdf3d.blood`, `sdf3d_mc.blood`, `src/geometry/io/glb_export.blood`, `gltf3d.blood`, `obj3d.blood` | High-resolution volumetric boolean sculpting (`1024³` `SdfGrid` + marching cubes) -> binary `.glb` export |

### Honest Windows FFI Status (`bloodshot/src/package.blood`)

| Bloodshot Capability | macOS | Linux | Windows (`v0.1.1`) |
|---|---|---|---|
| Pure-Blood `src/character/` & `src/geometry/` | Supported | Supported | **Supported** |
| 2D Canvas, Text, Outlines, Image I/O, Video & Compute FFI | Native Objective-C / Metal (`mac/*`) | Cairo / FreeType / HarfBuzz / FFmpeg / `wgpu_native` (`linux/*`) | **Conditional**: `win/{canvas,text,outline,image,track,custom,project_os}.c` (DirectWrite/WIC) + shared `linux/` 2D/video C passes; requires staging **FFmpeg 8.1 dev libs + MSVC `zlib` + `wgpu_native`** in `target/win/{include,lib,bin}` |
| Hardware / CPU Path Tracer | **MetalRT** (`mac/pathtrace_*.m`) | **CPU/GPU Trace** (`linux/trace/*`) | **Not yet linked** (`linux/trace/*` omitted from `windows: Link` in `src/package.blood`) |

---

## 4. Frontier Ecosystem Field Notes (Dec 13–26, 2026) & Update Radar

Blood and Bloodshot are moving at high velocity (`anomalyco/blood` `v0.0.23` published `2026-12-25`, `anomalyco/bloodshot` `v0.1.1` published `2026-12-25`). Key frontier signals observed across X.com (Dec 13–26, 2026):

- **Rapid Toolchain Cadence**: `blood` shipped native C-ABI (`--emit cdylib --emit-header`), `pkg/shader` multi-target emission (CPU/WGSL/MSL + typed JSON controls), `pkg/materials` OpenPBR 1.0, and zero-UAC Windows installation via `install.ps1` + portable LLVM.
- **Bloodshot `v0.1.0` -> `v0.1.1`**: Opened pure-Blood `src/character/` (foot planting, retargeting, `godot_check` Godot 4 verifier) and `src/geometry/` (`Mesh3D`, `1024³` `SdfGrid`, `glb_export`) alongside MetalRT/Linux path-tracing progress.
- **Windows Watch Items** (tracked automatically in `.state/blood-radar.json`):
  1. `windows: Link` adding `linux/trace/*` or native Windows DX12/Vulkan/wgpu path tracing.
  2. Prebuilt Windows dev bundle (`wgpu_native`, FFmpeg 8.1, MSVC `zlib`) eliminating manual `target/win/` staging.
  3. New `blood` `pkg/` additions, WASM codegen maturity (relevant for `EXP` `pkg/decimal` spikes), and `cdylib` ergonomics.

### Staying Current
- **Automated CLI Radar**: Run `node bin/mise.mjs radar blood` (writes `.state/blood-radar.json`; supports `--json` and `--offline`).
- **X.com Frontier Watchlist**: `@kitlangton`, `@thdxr`, `@Gsimone`, `@ryanvogel`, `@orcdev`, `@BenGFly_`, `@kmdrfx`, `@AugustoVivaldi` (scout via `browser` subagent per [skills/blood-ecosystem/SKILL.md](file:///C:/Users/marve/.antigravity/projects/personal-os/skills/blood-ecosystem/SKILL.md)).
