---
name: blood-ecosystem
description: >
  Operate, maintain, scout updates for, and safely apply the local Windows Blood (v0.0.23) + Bloodshot (v0.1.1)
  ecosystem across GAME (Yrelica / Godot 4.7) and isolated experimental EXP spikes. Use when compiling Blood
  programs or native cdylib DLLs, inspecting Bloodshot pure-Blood character/geometry modules, running
  `mise radar blood`, scouting frontier Blood/Bloodshot updates on X.com, or evaluating Blood vs Godot boundaries.
---

# Blood (`v0.0.23`) + Bloodshot (`v0.1.1`) Ecosystem Protocol

Actionable Windows workstation reference, capability map, frontier radar playbook, and cross-domain guardrails for the **Blood** language toolchain and **Bloodshot** 3D/motion studio.

```mermaid
flowchart LR
    Blood["Blood v0.0.23 + LLVM 23.1.7\n(Zero-UAC Windows Toolchain)"] --> Pure["Pure-Blood Libraries\npkg/math, shader, materials,\nmotion, timeline, decimal, bsqlite"]
    Blood --> Bloodshot["Bloodshot v0.1.1\nsrc/character/* & src/geometry/*"]
    Pure --> CDylib["--emit cdylib --emit-header\n(.dll + .h -> Godot GDExtension / ctypes)"]
    Pure --> Bake["OpenPBR 1.0 Seamless Baker\n& 120+ fps CPU Pre-Vis"]
    Bloodshot --> GLB["Hard-Surface Procedural .glb\n& Pure-Blood Mocap Cleanup\n(ground, retarget, godot_check)"]
    CDylib --> Godot["GAME: Godot 4.7 (Yrelica)\nAuthoritative Game Engine"]
    Bake --> Godot
    GLB --> Godot
    Pure -.->|"Experimental Branch Only\n(Zero Auth/Firestore/Crypto/TLS)"| EXP["EXP: Isolated WASM Decimal\nor Local bsqlite/CSV Analytics"]
```

---

## 1. Installed Local Windows Toolchain (Empirical Facts)

All binaries and repos below are installed zero-UAC on this Windows workstation:

| Component | Version / Revision | Local Path | Notes |
|---|---|---|---|
| **Blood Toolchain** | `0.0.23` (`#5451f8f8`, store vintage `#ce5d0f30`) | `C:\Users\marve\AppData\Local\Programs\Blood\bin\blood.exe` | Installed via zero-UAC `install.ps1` |
| **Official Blood Skill & Refs** | `0.0.23` | `C:\Users\marve\AppData\Local\Programs\Blood\share\blood\skill\SKILL.md` | Includes `pkg.sig`, `std.sig`, `references/traps.md`, `references/language.md`, `references/errors.md` — always read `traps.md` & `pkg.sig` before writing non-trivial Blood code |
| **Portable LLVM** | `23.1.7` (`x86_64-pc-windows-msvc`) | `C:\Users\marve\AppData\Local\Programs\LLVM\LLVM\bin` | `clang.exe`, `lld-link.exe`, `LLVM-C.dll` unpacked zero-UAC via `msiexec /a` |
| **Bloodshot Local Clone** | `v0.1.1` (commit `315e473`, `workspace.blood` toolchain `0.0.23`) | `C:\Users\marve\.gemini\antigravity\scratch\bloodshot` | Pinned `pkg/` staged locally; pure-Blood `src/character/` & `src/geometry/` ready for inspection/reuse |
| **Verified 3D PoC Repo** | `blood-3d-poc` (`0.0.23`) | `C:\Users\marve\.gemini\antigravity\scratch\blood-3d-poc` | Verified SDF WGSL->CPU/MSL, 124 fps 3D rig + 90ms hitstop, OpenPBR raytracer + 121ms 512² tile bake, 96 KB `cdylib` DLL |

> [!TIP]
> Ensure `C:\Users\marve\AppData\Local\Programs\Blood\bin` and `C:\Users\marve\AppData\Local\Programs\LLVM\LLVM\bin` are on `PATH` in any shell building native executables or `--emit cdylib` DLLs.

---

## 2. Blood vs Bloodshot Capabilities & Honest Windows Realities

### Blood `v0.0.23` (`pkg/` & Native Interop Highlights)
- **`pkg/math`**: 3D vector/matrix/quaternion/ray math primitives.
- **`pkg/shader`**: Single WGSL-subset shader compiled to **CPU software renderer + WebGPU + MSL 3.x (`demo1_shader.msl`) + typed controls JSON** (`demo1_shader_controls.json`).
- **`pkg/materials`**: 20 built-in **OpenPBR 1.0** procedural seamless material recipes (metals, ceramics, stone, fabric, wood) suitable for deterministic tile baking (`512×512` baked in `121 ms` on Ryzen 7 5700X).
- **`pkg/motion`**: Analytical closed-form damped springs (`motion.Spring { duration, bounce }`, `motion.sample(...)`) — deterministic at any `dt`, zero Euler integration drift.
- **`pkg/timeline`**: `TimeRamp` (C1 piecewise time remapping for deterministic hitstop freeze frames) and `ShotWindow` shot sequencing.
- **`pkg/image`**: Headless RGBA buffer + PNG I/O for baking textures, contact sheets, and frame sequences.
- **`pkg/decimal`**: Exact base-10 decimal arithmetic (candidate for isolated financial math spikes with Blood's built-in property test shrinker).
- **`pkg/bsqlite`**: Embedded SQLite engine for fast local CLI/offline analytics.
- **Native C-ABI (`--emit cdylib --emit-header`)**: Compiles pure Blood math into a compact native Windows `.dll` + `.h` + `.lib` (verified `96,768` bytes `blood_motion_abi.dll` callable directly from Python `ctypes` and ready for Godot 4 `GDExtension`).

### Bloodshot `v0.1.1` Pure-Blood Modules (Runs Cleanly on Windows)
- **`src/character/`** (pure Blood — zero macOS/Linux FFI required):
  - `mesh/bvh.blood`, `mesh/bvh_export.blood` — BVH motion parsing & export.
  - `solve/ground.blood` (`ground_detect`, `ground_leg`, `ground_solve`) — deterministic foot-planting & floor-contact solver.
  - `solve/retarget.blood` — cross-proportion skeleton retargeting.
  - `mesh/skin_glb.blood` — skinned `.glb` emission.
  - `eval/godot_check.blood` — **Godot 4 fidelity audit** checking animation/rig invariants before engine import.
- **`src/geometry/`** (pure Blood — zero macOS/Linux FFI required):
  - `mesh/mesh3d.blood`, `mesh/mesh3d_ops.blood`, `mesh/sweep3d.blood` — parametric `Mesh3D` lathe, sweep, loft, and Loop subdivision.
  - `sdf/sdf_grid.blood`, `sdf/sdf3d_mc.blood` — up to **`1024³` `SdfGrid`** volumetric sculpting + marching-cubes extraction.
  - `io/glb_export.blood` — self-contained binary `.glb` mesh + texture exporter.

### Honest Windows Caveats (Know Before Promising a Build)
1. **Path Tracer Is Not Yet Linked on Windows**: Bloodshot's hardware/CPU path tracer (`linux/trace/*` and `mac/pathtrace_*` MetalRT) is **macOS MetalRT + Linux-only** as of `v0.1.1`. Inspecting `bloodshot/src/package.blood` confirms `windows: Link` omits `linux/trace/*` entirely.
2. **Full Windows Headless Film Build Dependencies**: Building the full `bloodshot` C-FFI binary on Windows (`win/canvas.c`, `win/text.c` DirectWrite, `win/outline.c`, `win/image.c` WIC + shared `linux/` 2D/optical/compute/video C passes) requires staging **FFmpeg 8.1 dev libs (`avformat`, `avcodec`, `avutil`, `swscale`) + MSVC `zlib` + `wgpu_native`** into `target/win/{include,lib,bin}` via `INCLUDE`/`LIB`/`PATH`.
3. **Practical Rule**: On Windows today, use **Blood `pkg/*`**, **`--emit cdylib`**, and **Bloodshot's pure-Blood `src/character/` + `src/geometry/` modules** directly — do not block `GAME` milestones waiting on Bloodshot's full Windows film-renderer FFI link.

---

## 3. Frontier Update & Radar Playbook (`mise radar blood` + X.com Scout)

### Step A: Deterministic GitHub Release Check (`mise radar blood`)
Run the built-in CLI radar before starting any new Blood/Bloodshot spike or upgrading local toolchains:

```powershell
# Live check against anomalyco/blood & anomalyco/bloodshot + updates .state/blood-radar.json
node C:/Users/marve/.antigravity/projects/personal-os/bin/mise.mjs radar blood

# Machine-readable JSON output
node C:/Users/marve/.antigravity/projects/personal-os/bin/mise.mjs radar blood --json

# Offline local inventory check (zero network / zero gh calls)
node C:/Users/marve/.antigravity/projects/personal-os/bin/mise.mjs radar blood --offline
```

Snapshot output is persisted atomically to `.state/blood-radar.json` (`checkedAt`, `repos`, `updateAvailable`, `windowsWatchItems`, `xWatchlist`).

### Step B: X.com Frontier Browser Scout (Where Discoveries Land First)
Major Blood / Bloodshot 3D, shader, SDF, and Windows breakthroughs are announced on **X.com** days before release notes or docs catch up. When checking frontier ecosystem progress, delegate a focused browser scout subagent:

```text
invoke_subagent({
  TypeName: "browser",
  Model: "flash",
  Prompt: "Scout recent X.com posts (last 14 days) from the Blood/Bloodshot frontier watchlist:
    @kitlangton, @thdxr, @Gsimone, @ryanvogel, @orcdev, @BenGFly_, @kmdrfx, @AugustoVivaldi.
    Search query: (from:kitlangton OR from:thdxr OR from:Gsimone OR from:ryanvogel OR from:orcdev OR from:BenGFly_ OR from:kmdrfx OR from:AugustoVivaldi) (blood OR bloodshot OR godot OR glb OR pathtrace OR wgpu OR windows OR shader OR sdf)
    Return a concise bullet list with author, date, post URL, and concrete Windows / Godot / 3D takeaways (especially Windows path-tracer or prebuilt wgpu/FFmpeg milestones)."
})
```

**Curated Watchlist**: `@kitlangton`, `@thdxr`, `@Gsimone`, `@ryanvogel`, `@orcdev`, `@BenGFly_`, `@kmdrfx`, `@AugustoVivaldi`.

---

## 4. Cross-Domain Applicability Matrix (`GAME` vs `EXP`)

| Domain | Permitted Scope (Safe Branches / Forks Only) | Strictly Out of Scope / Hard Guardrails |
|---|---|---|
| **`GAME` (`D:/dev/yrelica`)** | - **Hard-surface procedural `.glb` props, weapons, modular arena geometry** via Blood/Bloodshot (`Mesh3D`, `SdfGrid`, `glb_export.blood`)<br>- **Seamless OpenPBR 1.0 tile baking** (`pkg/materials` -> PNG albedo/roughness/normal maps for Godot)<br>- **Pure-Blood mocap post-processing** (`ground.blood`, `retarget.blood`, `godot_check.blood`) alongside GEM-X & Blender SOMA<br>- **Native `cdylib` pure motion/clock/hitstop DLL** (`pkg/motion`, `pkg/timeline`) + **120+ fps CPU pre-vis** | - **Keep Godot 4.7 as the authoritative game engine** (never rewrite the game engine in Blood)<br>- Do **not** rely on Bloodshot's Windows path-tracer until `linux/trace/*` or Windows GPU trace is officially linked<br>- Do **not** force pure-code sculpting for organic anime faces/hair (see `skills/game-hillclimb/SKILL.md` Pillar 2) |
| **`EXP` (`expense-tracker`)** | - **Strictly experimental isolated branches only** (never merge into production without full Stage 1–6 review)<br>- Future spike A: **`pkg/decimal` GAAP / XIRR / split-bill math compiled to tiny WASM**, property-tested with Blood's built-in shrinker<br>- Future spike B: **Local offline `pkg/bsqlite` + CSV ledger analytics CLI** | - **NEVER touch Auth, Firestore security rules, cryptography, or TLS** — Blood's crypto and TLS stacks are **unaudited pre-alpha**<br>- Never replace production Firebase/React infrastructure on a live branch |

---

## 5. Related References
- Architecture & empirical Windows benchmark report: [docs/blood-ecosystem.md](file:///C:/Users/marve/.antigravity/projects/personal-os/docs/blood-ecosystem.md)
- 4-Pillar Game Hill-Climbing Protocol: [skills/game-hillclimb/SKILL.md](file:///C:/Users/marve/.antigravity/projects/personal-os/skills/game-hillclimb/SKILL.md)
- GAME domain invariants & Yrelica lessons: [lessons/GAME.md](file:///C:/Users/marve/.antigravity/projects/personal-os/lessons/GAME.md)
