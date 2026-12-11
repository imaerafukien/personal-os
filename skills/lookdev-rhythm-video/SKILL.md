---
name: lookdev-rhythm-video
description: >
  Director-in-the-loop AAA game look-dev and rhythm-video pre-vis workflow for Antigravity.
  Use when prototyping cel-shaded combat sequences, chaining Nano Banana keyframes into
  gemini-omni-1.2-flash 3s first-to-last-frame shots, assembling locked-BPM audio cuts with
  deterministic hitstop freeze frames and 2-frame inverted monochrome sakuga flashes via
  scripts/beat_compositor.py, and extracting palettes, telegraph ms, hitstop frames, and
  camera arcs back into game engine code (e.g., GAME / yrelica).
---

# Look-Dev & Rhythm-Video Pre-Vis Protocol

> [!IMPORTANT]
> **Status Banner (`2026-12-10`)**
> - **DORMANT — Generative Video (`gemini-omni-1.2-flash`, Stage 2)**: Dormant for combat choreography; reactivate when Google video generation reaches Seedance-tier combat physics (rigid-body contact, recoil, and deterministic hitstop).
> - **ACTIVE — 5-Stage Engine Vertical-Slice Pipeline & Pre-Vis Components**:
>   - **Stage 1**: Nano Banana concept art & character turnarounds (`ACTIVE`)
>   - **Stage 2 (Engine 3D)**: Local Image-to-GLB mesh generation via `scripts/trellis_local.py` (`$0.00`, ComfyUI + `visualbruno/TRELLIS.2-4B-FP8`) (`ACTIVE`)
>   - **Stage 3**: Lyria 3 ADC music + `$10/mo` budget ledger + FFmpeg beat/SFX prototyping (`ACTIVE`)
>   - **Multimodal Reference-Video Teardowns**: Extracting telegraph `ms`, hitstop frames, and camera arcs from reference footage (`ACTIVE`)
>   - **5-Stage Vertical-Slice Pipeline**: `1. Nano Banana concept art -> 2. 3D model/rigging -> 3. sliced level design -> 4. Lyria 3 music -> 5. Godot/Unity/custom engine vertical slice (ZZZ 5-stage parry feel + Yrelica rhythm core)`

End-to-end Director-in-the-loop pipeline for turning cel-shaded keyframe art into beat-locked combat pre-visualization and extracting exact look-dev + feel constants back into production game code.

```mermaid
flowchart TD
    S1["1. Lock Keyframes\nNano Banana (generate_image)\nChain KF1 -> KF2 -> KF3 refs"] --> Gate1{"Director locks\nstyle & poses?"}
    Gate1 -->|Revise| S1
    Gate1 -->|Locked| S2["2. Chained 3s Motion Shots\ngemini-omni-1.2-flash (scripts/vertex_media_adc.py video)\nVertex ADC | 360p draft -> 720p/1080p hero\n--first-frame --last-frame --image --strip-audio"]
    S2 --> Gate2{"Draft arcs &\nsilhouettes clean?"}
    Gate2 -->|Iterate @ 360p| S2
    Gate2 -->|Hero render| S3["3. Beat-Locked Assembly\nlyria-3-clip-preview (vertex_media_adc.py music) + beat_compositor.py\nExact downbeat cuts + hitstop + 2f mono-invert flash"]
    S3 --> Gate3{"Director approves\nfeel & rhythm?"}
    Gate3 -->|Tune manifest| S3
    Gate3 -->|Approved| S4["4. Engine Extraction (GAME / yrelica)\nHex palettes, telegraph lead-in ms,\nhitstop frames, camera arcs"]
```

---

## Authentication: Strict Google Cloud ADC (Zero Static API Keys)

All Vertex AI media generation (`gemini-omni-1.2-flash` video and `lyria-3-clip-preview` / `lyria-3-pro-preview` music) runs through `scripts/vertex_media_adc.py` using `google.auth.default(scopes=['https://www.googleapis.com/auth/cloud-platform']).with_quota_project(project)` and `genai.Client(vertexai=True, project=project, location=location, credentials=creds)`.

- **Defaults**: `--project agentic-478116`, `--location global`
- **No `GEMINI_API_KEY` required**: Do not pass or rely on static API keys or AI Studio Files API uploads; local keyframes and `--image` references are encoded as inline base64 parts and outputs use inline delivery.

### Monthly Cost Estimator, Local Ledger & Hard Budget Guardrail

`scripts/vertex_media_adc.py` enforces a pre-flight cost estimate and hard monthly spend cap before issuing any live `video` or `music` Vertex AI request:

- **Default Monthly Cap**: `$10.00` USD per calendar month (`YYYY-MM`), overridable via `--monthly-cap` or `LOOKDEV_MONTHLY_BUDGET_USD`.
- **Default Ledger Path**: `C:/Users/marve/.antigravity/projects/personal-os/.state/media-cost-ledger.json` (overridable via `--ledger`). Successful calls append `{timestamp, month, subcommand, model, resolution, duration_sec, estimated_usd, output_path, project, interaction_id}` atomically so past `interaction_id` values can be reused directly.
- **Estimated Pricing Table** *(non-contractual local guardrail estimates)*:
  - `gemini-omni-1.2-flash` (per second): `360p = $0.0232/s`, `720p = $0.0695/s`, `1080p = $0.1043/s`, `4k = $0.2085/s`
  - `lyria-3-clip-preview`: `$0.04` per generation
  - `lyria-3-pro-preview`: `$0.08` per generation
- **Pre-Flight Output & Hard Block**: Before any live API call, prints `[BUDGET] Est: $0.XXXX | Month spent: $0.YYYY / $10.00 | Remaining after call: $0.ZZZZ` and exits non-zero if projected monthly spend exceeds the cap (unless `--force-over-budget` is passed).
- **Budget Inspection & Dry Estimates**:

```powershell
# Check current month spend, remaining balance, and recent ledger entries
python <skill_dir>/scripts/vertex_media_adc.py budget

# Dry-run cost estimate without calling Vertex AI or writing the ledger
python <skill_dir>/scripts/vertex_media_adc.py video "test shot" --duration 3 --resolution 360p --estimate-only
python <skill_dir>/scripts/vertex_media_adc.py music "132 bpm boss loop" --estimate-only
```

---

## Stage 1: Lock Cel-Shaded Keyframes First (Nano Banana)

Never synthesize video motion before character silhouettes, cel-shading ink weights, and color palettes are locked.

1. **Anchor Frame (`KF1`)**:
   - Generate `KF1` at `16:9` using `generate_image` (Nano Banana) with explicit cel-shading, ink-line weight, rim-light direction, and flat shadow-band instructions.
   - Review `KF1` with the Director until anatomy, costume/weapon silhouette, and cel palette are approved.
2. **Reference-Chained Keyframes (`KF2`, `KF3`, ...)**:
   - Chain `ImagePaths` from `KF1` into `KF2`, and `[KF1, KF2]` into `KF3` (always keeping `KF1` as the primary style/character anchor so colors and proportions do not drift).
   - Design consecutive keyframes as explicit **shot boundary contracts**:
     - `KF1 -> KF2`: Windup / telegraph anticipation pose.
     - `KF2 -> KF3`: Impact / follow-through strike pose.
     - `KF3 -> KF4`: Recovery / camera whip-pan settle.
3. **Rule**: Do not advance to video synthesis until every boundary keyframe pair is Director-approved.

---

## Active 5-Stage Engine Pipeline — Stage 2: Local 3D Mesh Generation (`scripts/trellis_local.py`)

Convert any locked Nano Banana concept art / A-pose turnaround PNG or JPG into a textured PBR `.glb` mesh locally (`$0.00` — zero cloud GPU spend) via a live ComfyUI Portable HTTP API (`http://127.0.0.1:8188`) running `visualbruno/ComfyUI-Trellis2`.

- **Zero Third-Party Dependencies**: `scripts/trellis_local.py` uses Python stdlib only and delegates GPU execution to ComfyUI's embedded CUDA runtime.
- **16GB VRAM Defaults (RTX 5060 Ti)**: `--model visualbruno/TRELLIS.2-4B-FP8`, `--backend sdpa`, `low_vram=True`, `conv_backend=flex_gemm`, `pipeline_type=1024_cascade`, `texture_size=2048`, `target_face_num=500000`, `--seed 42`, `--timeout 1800` (allows first-run HuggingFace weight downloads into `ComfyUI/models/`).
- **Prompt Graph**: `LoadImage` -> `Trellis2PreProcessImage` (`rembg` background removal) -> `Trellis2LoadModel` -> `Trellis2MeshWithVoxelGenerator` -> `Trellis2PostProcessAndUnWrapAndRasterizer` -> `Trellis2ExportMesh` (`.glb`) -> copied from `ComfyUI/output/` to `--out`.

```powershell
# Inspect the generated ComfyUI API prompt JSON without uploading or running
python <skill_dir>/scripts/trellis_local.py --image ref_apose.jpg --out assets/boss.glb --dry-run

# Generate a textured PBR .glb mesh locally ($0.00)
python <skill_dir>/scripts/trellis_local.py `
  --image ref_apose.jpg `
  --out assets/boss.glb `
  --model visualbruno/TRELLIS.2-4B-FP8 `
  --backend sdpa `
  --seed 42
```

---

## Stage 2: Generate Chained 3-Second Motion Shots (`gemini-omni-1.2-flash` via ADC) — [DORMANT]

> [!WARNING]
> **DORMANT**: `gemini-omni-1.2-flash` cannot guarantee rigid-body physics, recoil, or deterministic hitstop for combat choreography. Reactivate only when Google video gen reaches Seedance-tier combat physics. Use real engine vertical-slice code (`Godot`/`Unity`/custom) + multimodal reference-video teardowns instead.

Use `scripts/vertex_media_adc.py video` targeting `gemini-omni-1.2-flash` on Vertex AI to bridge each locked keyframe pair `(KF_i, KF_{i+1})` with 3-second first-to-last-frame interpolation (zero static API keys).

1. **360p Draft -> 720p/1080p Hero Gate**:
   - Always generate motion tests at `360p` (default) first to verify arc clarity, sword/limb smear, and camera trajectory before spending hero quota.
   - Promote only Director-approved shots to `720p` or `1080p`.
2. **Required Flags & Chaining**:
   - `--first-frame <KF_i.jpg|png>`: Locks frame 0 to the outgoing pose (inline base64).
   - `--last-frame <KF_{i+1}.jpg|png>`: Locks final pose to the incoming keyframe of the next shot (so cuts chain seamlessly on-beat; max `10s`).
   - `--image <KF1_style_anchor.jpg> [palette_ref.png]`: Repeatable flag reinforcing cel-shader and character color consistency across mid-shot motion (up to 6 images).
   - `--duration 3 --resolution 360p --aspect-ratio 16:9`
   - `--strip-audio`: Mandatory — strips hallucinated model audio via `ffmpeg` so the locked-BPM master track remains the sole audio authority.
   - `--previous-interaction-id <id>`: Optional prior interaction ID (logged in `.state/media-cost-ledger.json`) for multi-turn conversational editing or hero upscaling while preserving spatial continuity.
   - **Async Background Execution**: Live calls run with `background=True` and poll `client.interactions.get(interaction.id)` every `5s` (`--timeout 600` default), gracefully falling back to synchronous `create()` if Vertex AI rejects `background=True` for a model.
   - `--out <shots/shot_01.mp4>`

```powershell
# 1. Initial 360p draft shot
python <skill_dir>/scripts/vertex_media_adc.py video "Fast snappy 60fps cel-shaded anime combat dash & parry impact" `
  --first-frame kf1.jpg --last-frame kf2.jpg --image kf1.jpg `
  --duration 3 --resolution 360p --aspect-ratio 16:9 --strip-audio `
  --out shots/shot_01_360p.mp4

# 2. Multi-turn refinement / hero upscale preserving prior spatial continuity
python <skill_dir>/scripts/vertex_media_adc.py video "Refine cyan-violet parry sparks and upscale to hero quality, keep camera and pose identical" `
  --previous-interaction-id ChBkNTE3Y2RhNjZkYTlmMDlkEAgaAmY5KgRtYWlu `
  --duration 3 --resolution 720p --strip-audio `
  --out shots/shot_01_720p.mp4
```
3. **Headroom Budget**:
   - Keep generated clips at `3.0s` (`180` frames @ `60fps`) so beat-trimmed shots (e.g., `4` beats at `132 BPM` = `1.818s`) retain ample source-frame headroom for hitstops and in-point trimming without looping or speed distortion.

---

## Stage 3: Locked-BPM Audio & Deterministic Beat Assembly (`lyria-3-clip-preview` + `beat_compositor.py`)

Generate a locked-BPM audio track via `scripts/vertex_media_adc.py music` using `lyria-3-clip-preview` (automatic fallback to `lyria-3-pro-preview`, strictly via Vertex AI ADC) or supply an exported game synth/stem track, then assemble all clips deterministically using `scripts/beat_compositor.py`.

```powershell
python <skill_dir>/scripts/vertex_media_adc.py music "High-energy 132 BPM electro-funk boss battle music, crisp snare on beats 2 and 4, instrumental only" `
  --bpm 132 --out audio/track_132bpm.mp3
```

### Why `beat_compositor.py` Exists
- **Zero Cumulative Frame Drift**: Computes cut frames on the master beat timeline (`round((beat * 60 / bpm) * fps)`), keeping every downbeat/snare cut within `<= 0.5` frame (`<= 8.3ms` @ `60fps`).
- **Beat-Locked Hitstop + Post-Hitstop Slow-Mo (v2)**: Freezes the impact pose for `hitstop_frames` and optionally dilates the immediate post-hitstop `slowmo_frames` to `slowmo_factor` (e.g., `0.35x`) before snapping back to `1.0x`, subtracting saved frames from `source_frames_needed` so downstream cuts stay 100% locked to the musical grid (**never** pushing audio out of sync).
- **2-Frame Inverted Monochrome Sakuga Flash**: Applies `negate` + `hue=s=0` over exact global frame intervals `between(n, start, end)` for crisp anime impact frames.
- **ZZZ 5-Stage Parry Feel Juice (v2)**: Optional per-impact `zoom_punch` (2-frame punch-in + 15-frame exponential decay), `shake_px` (5-frame damped directional XY camera shake), and zero-external-asset procedural FFmpeg `sfx` (glint telegraph `'shing'`, 3-layer blade/crunch/55Hz sub-bass parry impact stack, BGM sidechain ducking, and `alimiter` anti-clipping).
- **Zero Third-Party Python Deps & v1 Backwards-Compatible**: Uses Python stdlib + `ffmpeg`/`ffprobe` subprocesses only, automatically refreshing Windows registry `PATH` or locating winget `Gyan.FFmpeg`. Existing v1 manifests without v2 fields continue to run identically.

### Manifest Schema (`manifest.json`)

```json
{
  "bpm": 132.0,
  "fps": 60,
  "width": 1280,
  "height": 720,
  "time_signature": "4/4",
  "audio": {
    "src": "audio/boss_phase1_132bpm.wav",
    "offset_ms": 0.0,
    "trim_to_video": true
  },
  "clips": [
    {
      "id": "shot_01_telegraph",
      "src": "shots/shot_01_720p.mp4",
      "in_sec": 0.0,
      "beats": 4.0,
      "speed": 1.0
    },
    {
      "id": "shot_02_impact",
      "src": "shots/shot_02_720p.mp4",
      "in_sec": 0.0,
      "beats": 4.0,
      "speed": 1.0
    }
  ],
  "impacts": [
    {
      "beat": 4.0,
      "hitstop_frames": 5,
      "flash_frames": 2,
      "flash_mode": "mono_invert",
      "zoom_punch": 0.12,
      "shake_px": 16,
      "slowmo_frames": 8,
      "slowmo_factor": 0.35,
      "sfx": {
        "enabled": true,
        "telegraph_lead_ms": 250,
        "duck_db": -10,
        "duck_ms": 220
      }
    }
  ]
}
```

- **Beat Coordinate Convention**: `beat = 0.0` is `t = 0.0s` (Bar 1 Beat 1). In `4/4`, `beat = 4.0` is Bar 2 Beat 1 (the downbeat cut between `shot_01` and `shot_02`).
- **Clip Timing**: Provide either `"beats"` (contiguous duration) or explicit `"start_beat"` + `"end_beat"`.
- **Per-Clip vs Global Impacts**: Use top-level `"impacts"` (`beat` on the global musical grid) or per-clip `"hitstops"` / `"slowmos"` / `"flashes"` (`beat_offset` relative to clip start). Supported `flash_mode` values: `"mono_invert"` (default sakuga negative B&W), `"mono"`, `"white_flash"`.
- **v2 Optional Per-Impact Fields** *(all default to off/`0` when omitted for full v1 compatibility)*:
  - `"zoom_punch"` (`float`, default `0.0`): Peak fractional zoom-in at `T_clash` (e.g., `0.12` = `+12%`) ramping in over 2 frames into `T_clash` and decaying exponentially back to `1.0` over 15 frames via deterministic `scale` + `crop` expressions.
  - `"shake_px"` (`int`, default `0`): Peak directional XY camera shake amplitude in pixels starting at `T_clash` (e.g., `16` = 5-frame damped oscillation `+16/-10/+6/-3/+1/0` px on X and `-10/+7/-4/+2/0` px on Y via `pad` + `crop`).
  - `"slowmo_frames"` (`int`, default `0`) & `"slowmo_factor"` (`float`, default `0.35`): Slows the immediate post-hitstop `slowmo_frames` output frames to `slowmo_factor` speed (e.g., `8` frames @ `0.35x`) before snapping back to `1.0x`, keeping total clip frame count locked to the beat grid.
  - `"sfx"` (`object`, default disabled): Procedural FFmpeg parry SFX synthesizer (`aevalsrc`/`anoisesrc`, zero external WAVs required):
    - `"enabled"` (`bool`, default `false`): Enables telegraph + impact synthesis and BGM ducking.
    - `"telegraph_lead_ms"` (`float`, default `250`): Lead time before `T_clash` for the high-pitched metallic glint `'shing'` (`2.8kHz + 4.2kHz` resonant ping with fast exponential decay).
    - `"duck_db"` (`float`, default `-10`): Gain reduction in dB applied to the BGM track across `[T_clash, T_clash + duck_ms]` with smooth attack/release before `amix` + `alimiter`.
    - `"duck_ms"` (`float`, default `220`): Sidechain duck duration in milliseconds starting at `T_clash`.

### Commands

```powershell
# 1. Self-test FFmpeg discovery, v1 compat, v2 ZZZ 5-stage parry (zoom_punch=0.12, shake_px=16, hitstop=5f, flash=2f, slowmo=8f, sfx), and ffprobe verification
python <skill_dir>/scripts/beat_compositor.py --self-test

# 2. Audit exact beat timestamps, frame math, and FFmpeg filtergraph before rendering
python <skill_dir>/scripts/beat_compositor.py --manifest manifest.json --out previs.mp4 --dry-run

# 3. Render beat-locked MP4 and verify output frame count via ffprobe
python <skill_dir>/scripts/beat_compositor.py --manifest manifest.json --out previs.mp4
```

---

## Stage 4: Extract Specs Back Into Game Engine Code (`GAME` / `yrelica`)

Once the Director approves the pre-vis cut, convert visual decisions into deterministic engine constants rather than leaving them as unmeasured video artifacts:

1. **Color Hex Palettes**:
   - Sample exact hex values from locked `KF1..KFn` into game palette/shader configs: base albedo, cel shadow tint, rim-light hex, slash-trail primary/core hex, and impact-flash inversion pair.
2. **Telegraph Lead-In (`ms` & Beats)**:
   - Record exact anticipation span before the impact downbeat (`telegraph_ms = beats * 60000 / bpm`, e.g., `2 beats @ 132 BPM = 909.1 ms`, `1 beat = 454.5 ms`) and encode directly into attack telegraph timelines (`BeatTimeline` / cue schedulers).
3. **Hitstop Frames & Impact Flash**:
   - Transfer exact `hitstop_frames` (e.g., `2–4` frames @ `60fps` = `33.3–66.7 ms`) and `flash_frames: 2` (`mono_invert` shader toggle) into combat hit-confirm handlers.
   - **Clock Invariant**: Hitstop freezes local actor pose/camera motion only — **never** pause or dilate the master musical audio clock (`t_heard`).
4. **Camera Arcs & Framing**:
   - Transcribe shot-by-shot FOV shifts, dolly-in/push-back ratios, Dutch tilt angles, and screen-shake decay curves from approved `720p`/`1080p` clips into camera rig keyframes/tweens.

---

## Pre-Vis Director Sign-Off Checklist

- [ ] `KF1` cel style, line weight, and hex palette locked before `KF2`/`KF3` chaining.
- [ ] All `gemini-omni-1.2-flash` shots and `lyria-3-clip-preview` tracks executed via `vertex_media_adc.py` under ADC (zero static API keys).
- [ ] All `gemini-omni-1.2-flash` shots validated at `360p` draft with `--strip-audio` before hero render.
- [ ] `beat_compositor.py --dry-run` shows zero beat drift (`|err| <= 0.5 frame`) and valid source headroom.
- [ ] Beat-4 / snare impacts verified for `hitstop_frames` (2–4f) + `flash_frames: 2` (`mono_invert`).
- [ ] Extracted hex palettes, telegraph `ms`, hitstop frames, and camera arcs committed to target game repo (`GAME` / `yrelica`).
