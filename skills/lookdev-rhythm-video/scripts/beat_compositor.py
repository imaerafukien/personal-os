#!/usr/bin/env python3
"""Deterministic FFmpeg beat-compositor v2 for Director-in-the-loop rhythm-video pre-vis.

Assembles locked-length video clips onto an exact musical beat grid with zero
cumulative frame drift, deterministic hitstop freeze frames, frame-exact sakuga
inverted-monochrome impact flashes, and Zenless Zone Zero (ZZZ) 5-stage parry
feel juice (zoom punch, damped XY shake, post-hitstop slow-mo, procedural FFmpeg
telegraph/impact SFX, and BGM sidechain ducking + alimiter).

Fully backwards-compatible with v1 manifests. Uses only Python stdlib +
ffmpeg/ffprobe subprocesses (automatically refreshing Windows PATH / locating
winget Gyan.FFmpeg when needed).
"""

from __future__ import annotations

import argparse
import glob
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


@dataclass
class HitstopEvent:
    beat: float
    global_frame: int
    local_frame: int
    frames: int


@dataclass
class SlowmoEvent:
    beat: float
    global_frame: int
    local_frame: int
    frames: int
    factor: float = 0.35


@dataclass
class FlashEvent:
    beat: float
    start_frame: int
    end_frame: int  # inclusive for FFmpeg between(n, start, end)
    frames: int
    mode: str = "mono_invert"


@dataclass
class ZoomPunchEvent:
    beat: float
    clash_frame: int
    amount: float
    ramp_frames: int = 2
    decay_frames: int = 15


@dataclass
class ShakeEvent:
    beat: float
    clash_frame: int
    px: int
    frames: int = 5


@dataclass
class SfxEvent:
    beat: float
    clash_frame: int
    clash_sec: float
    telegraph_lead_ms: float = 250.0
    duck_db: float = -10.0
    duck_ms: float = 220.0


@dataclass
class ClipPlan:
    index: int
    clip_id: str
    src: str
    in_sec: float
    speed: float
    start_beat: float
    end_beat: float
    start_frame: int
    end_frame: int
    target_frames: int
    source_frames_needed: int
    hitstops: list[HitstopEvent] = field(default_factory=list)
    slowmos: list[SlowmoEvent] = field(default_factory=list)


@dataclass
class CompositionPlan:
    bpm: float
    fps: float
    width: int
    height: int
    beats_per_bar: int
    beat_sec: float
    total_beats: float
    total_frames: int
    total_duration_sec: float
    audio_src: str | None
    audio_offset_ms: float
    audio_trim_to_video: bool
    clips: list[ClipPlan]
    flashes: list[FlashEvent]
    filter_complex: str
    ffmpeg_cmd: list[str]
    beat_grid: list[dict[str, Any]]
    zoom_punches: list[ZoomPunchEvent] = field(default_factory=list)
    shakes: list[ShakeEvent] = field(default_factory=list)
    sfx_events: list[SfxEvent] = field(default_factory=list)


def _refresh_windows_path_from_registry() -> None:
    """Refresh process PATH from Windows User + Machine registry entries."""
    if os.name != "nt":
        return
    try:
        import winreg
    except ImportError:
        return

    candidates: list[str] = []
    reg_locations = [
        (winreg.HKEY_CURRENT_USER, r"Environment"),
        (
            winreg.HKEY_LOCAL_MACHINE,
            r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment",
        ),
    ]
    for root, subkey in reg_locations:
        try:
            with winreg.OpenKey(root, subkey) as key:
                val, _ = winreg.QueryValueEx(key, "Path")
                if isinstance(val, str):
                    expanded = os.path.expandvars(val)
                    candidates.extend(p for p in expanded.split(os.pathsep) if p)
        except OSError:
            continue

    existing = os.environ.get("PATH", "").split(os.pathsep)
    seen = {os.path.normcase(os.path.normpath(p)) for p in existing if p}
    added: list[str] = []
    for entry in candidates:
        norm = os.path.normcase(os.path.normpath(entry))
        if norm not in seen and os.path.isdir(entry):
            seen.add(norm)
            added.append(entry)
    if added:
        os.environ["PATH"] = os.pathsep.join(existing + added)


def _locate_winget_ffmpeg_bins() -> list[str]:
    """Return candidate bin directories for winget Gyan.FFmpeg or common Windows installs."""
    if os.name != "nt":
        return []
    candidates: list[str] = []
    local_app_data = os.environ.get("LOCALAPPDATA", "")
    if local_app_data:
        winget_pkgs = os.path.join(local_app_data, "Microsoft", "WinGet", "Packages")
        pattern = os.path.join(winget_pkgs, "Gyan.FFmpeg*", "**", "bin")
        candidates.extend(sorted(glob.glob(pattern, recursive=True), reverse=True))
        winget_links = os.path.join(local_app_data, "Microsoft", "WinGet", "Links")
        if os.path.isdir(winget_links):
            candidates.append(winget_links)
    for fallback in (r"C:\ffmpeg\bin", r"C:\ProgramData\chocolatey\bin"):
        if os.path.isdir(fallback):
            candidates.append(fallback)
    return candidates


def resolve_ffmpeg_binaries() -> tuple[str, str]:
    """Locate ffmpeg and ffprobe, refreshing Windows PATH or winget Gyan.FFmpeg if needed."""
    ffmpeg_bin = shutil.which("ffmpeg")
    ffprobe_bin = shutil.which("ffprobe")
    if ffmpeg_bin and ffprobe_bin:
        return ffmpeg_bin, ffprobe_bin

    if os.name == "nt":
        _refresh_windows_path_from_registry()
        ffmpeg_bin = shutil.which("ffmpeg")
        ffprobe_bin = shutil.which("ffprobe")
        if ffmpeg_bin and ffprobe_bin:
            return ffmpeg_bin, ffprobe_bin

        for bin_dir in _locate_winget_ffmpeg_bins():
            ff_exe = os.path.join(bin_dir, "ffmpeg.exe")
            fp_exe = os.path.join(bin_dir, "ffprobe.exe")
            if os.path.isfile(ff_exe) and os.path.isfile(fp_exe):
                os.environ["PATH"] = bin_dir + os.pathsep + os.environ.get("PATH", "")
                return ff_exe, fp_exe

    raise FileNotFoundError(
        "Could not locate 'ffmpeg' and 'ffprobe' on PATH or in winget Gyan.FFmpeg packages. "
        "Install with: winget install Gyan.FFmpeg"
    )


def beat_to_sec(beat: float, bpm: float) -> float:
    return beat * (60.0 / bpm)


def beat_to_frame(beat: float, bpm: float, fps: float) -> int:
    return int(round(beat_to_sec(beat, bpm) * fps))


def parse_time_signature_beats(sig: str) -> int:
    try:
        num = int(str(sig).split("/")[0].strip())
        return max(1, num)
    except (ValueError, IndexError):
        return 4


def probe_media(ffprobe_bin: str, media_path: str) -> dict[str, Any]:
    cmd = [
        ffprobe_bin,
        "-v",
        "error",
        "-count_frames",
        "-show_entries",
        "format=duration,size:stream=index,codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate,nb_read_frames,sample_rate,channels,duration",
        "-of",
        "json",
        media_path,
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"ffprobe failed for {media_path}: {proc.stderr.strip()}")
    return json.loads(proc.stdout)


def _resolve_path(raw_path: str, base_dir: Path) -> str:
    p = Path(raw_path)
    if p.is_absolute():
        return str(p)
    return str((base_dir / p).resolve())


def build_composition_plan(
    manifest: dict[str, Any],
    manifest_dir: Path,
    out_path: str,
    ffmpeg_bin: str,
    ffprobe_bin: str | None = None,
    probe_inputs: bool = True,
) -> CompositionPlan:
    bpm = float(manifest.get("bpm", 0))
    if bpm <= 0:
        raise ValueError(f"Manifest 'bpm' must be > 0, got {bpm!r}.")

    fps = float(manifest.get("fps", 60))
    if fps <= 0:
        raise ValueError(f"Manifest 'fps' must be > 0, got {fps!r}.")

    beats_per_bar = parse_time_signature_beats(manifest.get("time_signature", "4/4"))
    raw_clips = manifest.get("clips")
    if not isinstance(raw_clips, list) or len(raw_clips) == 0:
        raise ValueError("Manifest 'clips' must be a non-empty list.")

    # Resolve audio specification
    audio_spec = manifest.get("audio")
    audio_src: str | None = None
    audio_offset_ms = 0.0
    audio_trim_to_video = True
    if isinstance(audio_spec, str) and audio_spec.strip():
        audio_src = _resolve_path(audio_spec.strip(), manifest_dir)
    elif isinstance(audio_spec, dict) and audio_spec.get("src"):
        audio_src = _resolve_path(str(audio_spec["src"]), manifest_dir)
        audio_offset_ms = float(audio_spec.get("offset_ms", 0.0))
        audio_trim_to_video = bool(audio_spec.get("trim_to_video", True))

    # Determine output resolution
    width = manifest.get("width")
    height = manifest.get("height")
    first_src = _resolve_path(str(raw_clips[0]["src"]), manifest_dir)
    if (width is None or height is None) and probe_inputs and ffprobe_bin and os.path.isfile(first_src):
        info = probe_media(ffprobe_bin, first_src)
        v_streams = [s for s in info.get("streams", []) if s.get("codec_type") == "video"]
        if v_streams:
            width = width or int(v_streams[0].get("width", 1280))
            height = height or int(v_streams[0].get("height", 720))
    width = int(width or 1280)
    height = int(height or 720)

    # First pass: compute contiguous clip beat/frame spans
    clips: list[ClipPlan] = []
    cursor_beat = 0.0
    for idx, rc in enumerate(raw_clips):
        if "src" not in rc:
            raise ValueError(f"Clip #{idx} is missing required 'src' field.")
        clip_src = _resolve_path(str(rc["src"]), manifest_dir)
        clip_id = str(rc.get("id") or f"shot_{idx + 1:02d}")
        in_sec = float(rc.get("in_sec", 0.0))
        speed = float(rc.get("speed", 1.0))
        if speed <= 0:
            raise ValueError(f"Clip '{clip_id}' speed must be > 0, got {speed}.")

        if "start_beat" in rc and "end_beat" in rc:
            start_beat = float(rc["start_beat"])
            end_beat = float(rc["end_beat"])
            if abs(start_beat - cursor_beat) > 1e-6:
                raise ValueError(
                    f"Clip '{clip_id}' start_beat={start_beat} does not align with previous end_beat={cursor_beat}."
                )
        elif "beats" in rc:
            start_beat = cursor_beat
            end_beat = cursor_beat + float(rc["beats"])
        else:
            raise ValueError(f"Clip '{clip_id}' must specify 'beats' or ('start_beat' and 'end_beat').")

        if end_beat <= start_beat:
            raise ValueError(f"Clip '{clip_id}' end_beat ({end_beat}) must be > start_beat ({start_beat}).")

        start_frame = beat_to_frame(start_beat, bpm, fps)
        end_frame = beat_to_frame(end_beat, bpm, fps)
        target_frames = end_frame - start_frame
        if target_frames <= 0:
            raise ValueError(f"Clip '{clip_id}' produced zero target frames.")

        clips.append(
            ClipPlan(
                index=idx,
                clip_id=clip_id,
                src=clip_src,
                in_sec=in_sec,
                speed=speed,
                start_beat=start_beat,
                end_beat=end_beat,
                start_frame=start_frame,
                end_frame=end_frame,
                target_frames=target_frames,
                source_frames_needed=target_frames,
            )
        )
        cursor_beat = end_beat

    total_beats = cursor_beat
    total_frames = beat_to_frame(total_beats, bpm, fps)
    total_duration_sec = total_frames / fps
    beat_sec = 60.0 / bpm

    # Collect per-clip and global impact events (hitstops, slowmos, flashes, zoom_punch, shake, sfx)
    flashes: list[FlashEvent] = []
    zoom_punches: list[ZoomPunchEvent] = []
    shakes: list[ShakeEvent] = []
    sfx_events: list[SfxEvent] = []

    def _find_clip_for_frame(g_frame: int, label: str, beat: float) -> ClipPlan:
        for cp in clips:
            if cp.start_frame <= g_frame < cp.end_frame:
                return cp
        raise ValueError(
            f"{label} at beat {beat} (frame {g_frame}) falls outside clip timeline [0, {total_frames})."
        )

    def _parse_sfx(raw_sfx: Any) -> tuple[bool, float, float, float]:
        if isinstance(raw_sfx, bool):
            return raw_sfx, 250.0, -10.0, 220.0
        if isinstance(raw_sfx, dict):
            enabled = bool(raw_sfx.get("enabled", False))
            lead_ms = float(raw_sfx.get("telegraph_lead_ms", 250.0))
            duck_db = float(raw_sfx.get("duck_db", -10.0))
            duck_ms = float(raw_sfx.get("duck_ms", 220.0))
            if lead_ms < 0:
                raise ValueError(f"sfx.telegraph_lead_ms must be >= 0, got {lead_ms}.")
            if duck_ms < 0:
                raise ValueError(f"sfx.duck_ms must be >= 0, got {duck_ms}.")
            return enabled, lead_ms, duck_db, duck_ms
        return False, 250.0, -10.0, 220.0

    def _register_event(
        beat: float,
        hitstop_frames: int,
        flash_frames: int,
        flash_mode: str,
        zoom_punch: float = 0.0,
        shake_px: int = 0,
        slowmo_frames: int = 0,
        slowmo_factor: float = 0.35,
        sfx_spec: Any = None,
    ) -> None:
        g_frame = beat_to_frame(beat, bpm, fps)
        if zoom_punch < 0:
            raise ValueError(f"zoom_punch at beat {beat} must be >= 0, got {zoom_punch}.")
        if shake_px < 0:
            raise ValueError(f"shake_px at beat {beat} must be >= 0, got {shake_px}.")
        if slowmo_frames < 0:
            raise ValueError(f"slowmo_frames at beat {beat} must be >= 0, got {slowmo_frames}.")
        if slowmo_factor <= 0:
            raise ValueError(f"slowmo_factor at beat {beat} must be > 0, got {slowmo_factor}.")

        if hitstop_frames > 0:
            owner = _find_clip_for_frame(g_frame, "Hitstop", beat)
            owner.hitstops.append(
                HitstopEvent(
                    beat=beat,
                    global_frame=g_frame,
                    local_frame=g_frame - owner.start_frame,
                    frames=hitstop_frames,
                )
            )
        if slowmo_frames > 0:
            owner = _find_clip_for_frame(g_frame, "Slow-mo", beat)
            owner.slowmos.append(
                SlowmoEvent(
                    beat=beat,
                    global_frame=g_frame,
                    local_frame=g_frame - owner.start_frame,
                    frames=slowmo_frames,
                    factor=slowmo_factor,
                )
            )
        if flash_frames > 0:
            if g_frame < 0 or g_frame >= total_frames:
                raise ValueError(
                    f"Flash at beat {beat} (frame {g_frame}) falls outside clip timeline [0, {total_frames})."
                )
            end_n = min(total_frames - 1, g_frame + flash_frames - 1)
            flashes.append(
                FlashEvent(
                    beat=beat,
                    start_frame=g_frame,
                    end_frame=end_n,
                    frames=end_n - g_frame + 1,
                    mode=flash_mode,
                )
            )
        if zoom_punch > 0:
            if g_frame < 0 or g_frame >= total_frames:
                raise ValueError(
                    f"Zoom punch at beat {beat} (frame {g_frame}) falls outside clip timeline [0, {total_frames})."
                )
            zoom_punches.append(
                ZoomPunchEvent(
                    beat=beat,
                    clash_frame=g_frame,
                    amount=zoom_punch,
                )
            )
        if shake_px > 0:
            if g_frame < 0 or g_frame >= total_frames:
                raise ValueError(
                    f"Camera shake at beat {beat} (frame {g_frame}) falls outside clip timeline [0, {total_frames})."
                )
            shakes.append(
                ShakeEvent(
                    beat=beat,
                    clash_frame=g_frame,
                    px=shake_px,
                )
            )
        sfx_enabled, lead_ms, duck_db, duck_ms = _parse_sfx(sfx_spec)
        if sfx_enabled:
            if g_frame < 0 or g_frame > total_frames:
                raise ValueError(
                    f"SFX at beat {beat} (frame {g_frame}) falls outside clip timeline [0, {total_frames}]."
                )
            sfx_events.append(
                SfxEvent(
                    beat=beat,
                    clash_frame=g_frame,
                    clash_sec=g_frame / fps,
                    telegraph_lead_ms=lead_ms,
                    duck_db=duck_db,
                    duck_ms=duck_ms,
                )
            )

    for idx, rc in enumerate(raw_clips):
        cp = clips[idx]
        for hs in rc.get("hitstops", []):
            ev_beat = cp.start_beat + float(hs.get("beat_offset", 0.0))
            _register_event(ev_beat, int(hs.get("frames", 0)), 0, "mono_invert")
        for sm in rc.get("slowmos", []):
            ev_beat = cp.start_beat + float(sm.get("beat_offset", 0.0))
            _register_event(
                ev_beat,
                0,
                0,
                "mono_invert",
                slowmo_frames=int(sm.get("frames", 0)),
                slowmo_factor=float(sm.get("factor", 0.35)),
            )
        for fl in rc.get("flashes", []):
            ev_beat = cp.start_beat + float(fl.get("beat_offset", 0.0))
            _register_event(ev_beat, 0, int(fl.get("frames", 0)), str(fl.get("mode", "mono_invert")))

    for imp in manifest.get("impacts", []):
        _register_event(
            beat=float(imp["beat"]),
            hitstop_frames=int(imp.get("hitstop_frames", 0)),
            flash_frames=int(imp.get("flash_frames", 0)),
            flash_mode=str(imp.get("flash_mode", "mono_invert")),
            zoom_punch=float(imp.get("zoom_punch", 0.0)),
            shake_px=int(imp.get("shake_px", 0)),
            slowmo_frames=int(imp.get("slowmo_frames", 0)),
            slowmo_factor=float(imp.get("slowmo_factor", 0.35)),
            sfx_spec=imp.get("sfx"),
        )

    # Finalize hitstop + slow-mo source frame budgets and build FFmpeg filter_complex
    filter_parts: list[str] = []
    concat_inputs: list[str] = []

    for cp in clips:
        cp.hitstops.sort(key=lambda h: h.local_frame)
        cp.slowmos.sort(key=lambda s: s.local_frame)

        # Merge hitstop + slowmo events keyed by local_frame
        warp_by_frame: dict[int, dict[str, Any]] = {}
        for hs in cp.hitstops:
            entry = warp_by_frame.setdefault(hs.local_frame, {"hitstop": 0, "slowmo": 0, "factor": 0.35})
            entry["hitstop"] += hs.frames
        for sm in cp.slowmos:
            entry = warp_by_frame.setdefault(sm.local_frame, {"hitstop": 0, "slowmo": 0, "factor": 0.35})
            entry["slowmo"] += sm.frames
            entry["factor"] = sm.factor

        seg_specs: list[tuple[str, int, int, int, float]] = []  # (kind, src_start, src_end, param, factor)
        if not warp_by_frame:
            cp.source_frames_needed = cp.target_frames
        else:
            src_cursor = 0
            out_cursor = 0
            for loc_f in sorted(warp_by_frame):
                w = warp_by_frame[loc_f]
                if loc_f < out_cursor:
                    raise ValueError(
                        f"Clip '{cp.clip_id}' time-warp event at local_frame {loc_f} overlaps previous warp ending at {out_cursor}."
                    )
                if loc_f > out_cursor:
                    pre_n = loc_f - out_cursor
                    seg_specs.append(("play", src_cursor, src_cursor + pre_n, pre_n, 1.0))
                    src_cursor += pre_n
                    out_cursor += pre_n

                hs_n = int(w["hitstop"])
                if hs_n > 0:
                    if out_cursor + 1 + hs_n > cp.target_frames:
                        raise ValueError(
                            f"Clip '{cp.clip_id}' hitstop frames ({hs_n}) at local_frame {loc_f} exceed target_frames ({cp.target_frames})."
                        )
                    seg_specs.append(("hold", src_cursor, src_cursor + 1, hs_n, 1.0))
                    src_cursor += 1
                    out_cursor += 1 + hs_n

                sm_n = int(w["slowmo"])
                sm_factor = float(w["factor"])
                if sm_n > 0 and out_cursor < cp.target_frames:
                    m_slow = min(sm_n, cp.target_frames - out_cursor)
                    s_slow = max(1, math.ceil(m_slow * sm_factor))
                    seg_specs.append(("slowmo", src_cursor, src_cursor + s_slow, m_slow, sm_factor))
                    src_cursor += s_slow
                    out_cursor += m_slow

            if out_cursor < cp.target_frames:
                tail_n = cp.target_frames - out_cursor
                seg_specs.append(("play", src_cursor, src_cursor + tail_n, tail_n, 1.0))
                src_cursor += tail_n
                out_cursor += tail_n

            cp.source_frames_needed = src_cursor
            if cp.source_frames_needed <= 0:
                raise ValueError(
                    f"Clip '{cp.clip_id}' time-warp budget left zero source_frames_needed."
                )

        in_frame = int(round(cp.in_sec * fps))

        if probe_inputs and ffprobe_bin and os.path.isfile(cp.src):
            info = probe_media(ffprobe_bin, cp.src)
            dur_str = info.get("format", {}).get("duration")
            if dur_str is not None:
                avail_sec = float(dur_str)
                needed_src_sec = cp.in_sec + (cp.source_frames_needed / fps) * cp.speed
                if needed_src_sec > avail_sec + (1.0 / fps):
                    raise ValueError(
                        f"Clip '{cp.clip_id}' ({cp.src}) requires {needed_src_sec:.3f}s "
                        f"but source duration is only {avail_sec:.3f}s."
                    )

        speed_filter = f"setpts=PTS/{cp.speed:.6f}," if abs(cp.speed - 1.0) > 1e-6 else ""
        base_label = f"[v_norm_{cp.index}]"
        filter_parts.append(
            f"[{cp.index}:v]{speed_filter}"
            f"fps={fps:g},"
            f"scale={width}:{height}:force_original_aspect_ratio=decrease,"
            f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:black,"
            f"setsar=1,format=yuv420p,"
            f"trim=start_frame={in_frame}:end_frame={in_frame + cp.source_frames_needed},"
            f"setpts=PTS-STARTPTS{base_label}"
        )

        if not seg_specs:
            concat_inputs.append(base_label)
            continue

        n_segs = len(seg_specs)
        split_labels = [f"[v_c{cp.index}_s{s_idx}]" for s_idx in range(n_segs)]
        filter_parts.append(f"{base_label}split={n_segs}{''.join(split_labels)}")

        seg_out_labels: list[str] = []
        for s_idx, (kind, sf, ef, param, factor) in enumerate(seg_specs):
            in_lbl = split_labels[s_idx]
            out_lbl = f"[v_c{cp.index}_o{s_idx}]"
            seg_out_labels.append(out_lbl)
            if kind == "hold":
                filter_parts.append(
                    f"{in_lbl}trim=start_frame={sf}:end_frame={ef},"
                    f"setpts=PTS-STARTPTS,"
                    f"loop=loop={param}:size=1:start=0,"
                    f"setpts=PTS-STARTPTS{out_lbl}"
                )
            elif kind == "slowmo":
                filter_parts.append(
                    f"{in_lbl}trim=start_frame={sf}:end_frame={ef},"
                    f"setpts=(PTS-STARTPTS)/{factor:.6f},"
                    f"fps={fps:g},"
                    f"trim=start_frame=0:end_frame={param},"
                    f"setpts=PTS-STARTPTS{out_lbl}"
                )
            else:
                filter_parts.append(
                    f"{in_lbl}trim=start_frame={sf}:end_frame={ef},setpts=PTS-STARTPTS{out_lbl}"
                )

        clip_out_lbl = f"[v_clip_{cp.index}]"
        filter_parts.append(
            f"{''.join(seg_out_labels)}concat=n={n_segs}:v=1:a=0{clip_out_lbl}"
        )
        concat_inputs.append(clip_out_lbl)

    # Concatenate all clips onto master video stream
    if len(concat_inputs) == 1:
        v_timeline_lbl = concat_inputs[0]
    else:
        v_timeline_lbl = "[v_concat]"
        filter_parts.append(
            f"{''.join(concat_inputs)}concat=n={len(concat_inputs)}:v=1:a=0{v_timeline_lbl}"
        )

    # Apply frame-exact impact flashes grouped by flash mode
    flashes.sort(key=lambda f: f.start_frame)
    mono_invert_exprs = [f"between(n,{fl.start_frame},{fl.end_frame})" for fl in flashes if fl.mode == "mono_invert"]
    mono_only_exprs = [f"between(n,{fl.start_frame},{fl.end_frame})" for fl in flashes if fl.mode == "mono"]
    white_exprs = [f"between(n,{fl.start_frame},{fl.end_frame})" for fl in flashes if fl.mode == "white_flash"]

    post_filters: list[str] = []
    if mono_invert_exprs:
        expr = "+".join(mono_invert_exprs)
        post_filters.append(f"negate=enable='{expr}'")
        post_filters.append(f"hue=s=0:enable='{expr}'")
    if mono_only_exprs:
        expr = "+".join(mono_only_exprs)
        post_filters.append(f"hue=s=0:enable='{expr}'")
    if white_exprs:
        expr = "+".join(white_exprs)
        post_filters.append(f"drawbox=x=0:y=0:w=iw:h=ih:color=white@1.0:t=fill:enable='{expr}'")

    # Apply deterministic ZZZ zoom punch + damped XY camera shake via scale+pad+crop expressions
    zoom_punches.sort(key=lambda z: z.clash_frame)
    shakes.sort(key=lambda s: s.clash_frame)
    if zoom_punches or shakes:
        if zoom_punches:
            zoom_terms: list[str] = []
            for zp in zoom_punches:
                c = zp.clash_frame
                ramp_start = c - zp.ramp_frames
                # 2-frame punch-in into T_clash (c-1 -> 0.5*zp, c -> 1.0*zp), exponential decay over 15 frames
                k = 0.25
                exp_end = math.exp(-k * zp.decay_frames)
                norm_denom = 1.0 - exp_end
                if zp.ramp_frames > 1 and c > 0:
                    r_lo = max(0, c - zp.ramp_frames + 1)
                    r_hi = c - 1
                    zoom_terms.append(
                        f"between(n,{r_lo},{r_hi})*{zp.amount:.6f}*((n-{ramp_start})/{zp.ramp_frames})"
                    )
                zoom_terms.append(
                    f"between(n,{c},{c + zp.decay_frames})*{zp.amount:.6f}*"
                    f"(exp(-{k}*(n-{c}))-{exp_end:.6f})/{norm_denom:.6f}"
                )
            zoom_expr = "1+" + "+".join(zoom_terms)
            post_filters.append(
                f"scale=w='trunc({width}*({zoom_expr})/2)*2':h='trunc({height}*({zoom_expr})/2)*2':flags=bicubic:eval=frame"
            )

        max_shake_px = max((s.px for s in shakes), default=0)
        if max_shake_px > 0:
            post_filters.append(
                f"pad=w='iw+{2 * max_shake_px}':h='ih+{2 * max_shake_px}':"
                f"x={max_shake_px}:y={max_shake_px}:color=black:eval=frame"
            )

        dx_terms: list[str] = []
        dy_terms: list[str] = []
        x_weights = (1.0, -0.625, 0.375, -0.1875, 0.0625)
        y_weights = (-0.625, 0.4375, -0.25, 0.125, 0.0)
        for sh in shakes:
            for offset_f, (wx, wy) in enumerate(zip(x_weights, y_weights)):
                f_idx = sh.clash_frame + offset_f
                if f_idx >= total_frames:
                    break
                ox = int(round(wx * sh.px))
                oy = int(round(wy * sh.px))
                if ox != 0:
                    sign = "+" if ox > 0 else "-"
                    dx_terms.append(f"{sign}{abs(ox)}*eq(n,{f_idx})")
                if oy != 0:
                    sign = "+" if oy > 0 else "-"
                    dy_terms.append(f"{sign}{abs(oy)}*eq(n,{f_idx})")

        dx_expr = "".join(dx_terms)
        dy_expr = "".join(dy_terms)
        post_filters.append(
            f"crop=w={width}:h={height}:x='(iw-{width})/2{dx_expr}':y='(ih-{height})/2{dy_expr}'"
        )

    if post_filters:
        filter_parts.append(f"{v_timeline_lbl}{','.join(post_filters)}[v_out]")
    else:
        filter_parts.append(f"{v_timeline_lbl}null[v_out]")

    # Audio chain (BGM + optional ZZZ procedural parry SFX + sidechain ducking + alimiter)
    cmd: list[str] = [ffmpeg_bin, "-y", "-hide_banner"]
    for cp in clips:
        cmd.extend(["-i", cp.src])

    has_bgm = audio_src is not None
    has_sfx = len(sfx_events) > 0
    has_audio = has_bgm or has_sfx

    if has_bgm:
        audio_input_idx = len(clips)
        cmd.extend(["-i", audio_src])
        audio_chain = [f"[{audio_input_idx}:a]aresample=48000"]
        if audio_offset_ms > 0:
            audio_chain.append(f"atrim=start={audio_offset_ms / 1000.0:.6f},asetpts=PTS-STARTPTS")
        elif audio_offset_ms < 0:
            delay_ms = abs(audio_offset_ms)
            audio_chain.append(f"adelay={delay_ms:.3f}:all=1,asetpts=PTS-STARTPTS")
        audio_chain.append("aformat=sample_rates=48000:channel_layouts=stereo")
        if audio_trim_to_video:
            audio_chain.append(
                f"apad=whole_dur={total_duration_sec:.6f},atrim=duration={total_duration_sec:.6f},asetpts=PTS-STARTPTS"
            )
        if has_sfx:
            duck_factors: list[str] = []
            for ev in sfx_events:
                if ev.duck_ms > 0 and ev.duck_db < 0:
                    g_min = 10.0 ** (ev.duck_db / 20.0)
                    dur_s = ev.duck_ms / 1000.0
                    atk = min(0.015, dur_s * 0.15)
                    rel = min(0.080, dur_s * 0.45)
                    t0 = ev.clash_sec
                    t1 = t0 + atk
                    t2 = t0 + dur_s - rel
                    t3 = t0 + dur_s
                    env_expr = (
                        f"if(between(t,{t0:.6f},{t1:.6f}),(t-{t0:.6f})/{atk:.6f},"
                        f"if(between(t,{t1:.6f},{t2:.6f}),1,"
                        f"if(between(t,{t2:.6f},{t3:.6f}),({t3:.6f}-t)/{rel:.6f},0)))"
                    )
                    duck_factors.append(f"(1-(1-{g_min:.6f})*({env_expr}))")
            if duck_factors:
                audio_chain.append("asetnsamples=n=256:p=0")
                audio_chain.append(f"volume='{'*'.join(duck_factors)}':eval=frame")
            filter_parts.append(",".join(audio_chain) + "[a_bgm]")
        else:
            filter_parts.append(",".join(audio_chain) + "[a_out]")

    if has_sfx:
        sfx_mix_inputs: list[str] = []
        if has_bgm:
            sfx_mix_inputs.append("[a_bgm]")
        for s_idx, ev in enumerate(sfx_events):
            # (a) High-pitched metallic glint telegraph 'shing' at T_clash - telegraph_lead_ms
            if ev.telegraph_lead_ms > 0:
                t_tele = max(0.0, ev.clash_sec - (ev.telegraph_lead_ms / 1000.0))
                tele_lbl = f"[sfx_tele_{s_idx}]"
                tele_delay = f",adelay={int(round(t_tele * 1000.0))}:all=1" if t_tele > 0 else ""
                filter_parts.append(
                    "aevalsrc='0.45*exp(-28*t)*min(1,t/0.002)*(0.65*sin(2*PI*2800*t)+0.45*sin(2*PI*4200*t)+0.20*sin(2*PI*5600*t))'"
                    f":s=48000:d=0.18:c=mono,aformat=sample_rates=48000:channel_layouts=stereo{tele_delay}{tele_lbl}"
                )
                sfx_mix_inputs.append(tele_lbl)

            # (b) 3-layer parry impact stack at T_clash:
            #   1) Sharp metallic blade-on-steel clang (2.2kHz+3.7kHz+5.4kHz FM/additive + HP noise transient)
            #   2) Mechanical mid crunch (bandpass 250-550Hz noise burst)
            #   3) Heavy 55Hz sub-bass drop (75Hz->45Hz sine sweep over 180ms)
            clang_tone_lbl = f"[sfx_ctone_{s_idx}]"
            clang_nz_lbl = f"[sfx_cnz_{s_idx}]"
            crunch_lbl = f"[sfx_crunch_{s_idx}]"
            sub_lbl = f"[sfx_sub_{s_idx}]"
            imp_lbl = f"[sfx_imp_{s_idx}]"

            filter_parts.append(
                "aevalsrc='0.55*exp(-14*t)*min(1,t/0.001)*(0.50*sin(2*PI*2200*t+0.8*exp(-25*t)*sin(2*PI*680*t))+0.35*sin(2*PI*3700*t)+0.25*sin(2*PI*5400*t))'"
                f":s=48000:d=0.35:c=mono,aformat=sample_rates=48000:channel_layouts=stereo{clang_tone_lbl}"
            )
            filter_parts.append(
                "anoisesrc=r=48000:d=0.08:c=white,highpass=f=2400,"
                f"volume='0.45*exp(-65*t)':eval=frame,aformat=sample_rates=48000:channel_layouts=stereo{clang_nz_lbl}"
            )
            filter_parts.append(
                "anoisesrc=r=48000:d=0.14:c=pink,bandpass=f=400:t=h:w=300,"
                f"volume='0.75*exp(-24*t)*min(1,t/0.002)':eval=frame,aformat=sample_rates=48000:channel_layouts=stereo{crunch_lbl}"
            )
            filter_parts.append(
                "aevalsrc='0.85*min(1,t/0.003)*exp(-11*t)*sin(2*PI*(if(lt(t,0.18),75*t-83.333333*t*t,10.8+45*(t-0.18))))'"
                f":s=48000:d=0.25:c=mono,aformat=sample_rates=48000:channel_layouts=stereo{sub_lbl}"
            )
            imp_delay = f",adelay={int(round(ev.clash_sec * 1000.0))}:all=1" if ev.clash_sec > 0 else ""
            filter_parts.append(
                f"{clang_tone_lbl}{clang_nz_lbl}{crunch_lbl}{sub_lbl}"
                f"amix=inputs=4:duration=longest:dropout_transition=0:normalize=0{imp_delay}{imp_lbl}"
            )
            sfx_mix_inputs.append(imp_lbl)

        tail_trim = (
            f",apad=whole_dur={total_duration_sec:.6f},atrim=duration={total_duration_sec:.6f},asetpts=PTS-STARTPTS"
            if audio_trim_to_video or not has_bgm
            else ""
        )
        if len(sfx_mix_inputs) == 1:
            filter_parts.append(
                f"{sfx_mix_inputs[0]}alimiter=limit=0.98:attack=2:release=50:level=disabled{tail_trim}[a_out]"
            )
        else:
            filter_parts.append(
                f"{''.join(sfx_mix_inputs)}amix=inputs={len(sfx_mix_inputs)}:duration=longest:dropout_transition=0:normalize=0,"
                f"alimiter=limit=0.98:attack=2:release=50:level=disabled{tail_trim}[a_out]"
            )

    filter_complex = ";".join(filter_parts)
    cmd.extend(["-filter_complex", filter_complex, "-map", "[v_out]"])
    if has_audio:
        cmd.extend(["-map", "[a_out]", "-c:a", "aac", "-b:a", "192k"])
    else:
        cmd.append("-an")

    cmd.extend(
        [
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            "-r",
            f"{fps:g}",
            "-movflags",
            "+faststart",
            out_path,
        ]
    )

    # Build human/agent-readable beat grid
    beat_grid: list[dict[str, Any]] = []
    max_int_beat = int(round(total_beats))
    for b in range(max_int_beat + 1):
        exact_s = beat_to_sec(float(b), bpm)
        f_idx = beat_to_frame(float(b), bpm, fps)
        q_s = f_idx / fps
        bar_num = (b // beats_per_bar) + 1
        beat_in_bar = (b % beats_per_bar) + 1
        beat_grid.append(
            {
                "beat": b,
                "musical_pos": f"Bar {bar_num}.{beat_in_bar}",
                "exact_sec": round(exact_s, 6),
                "frame": f_idx,
                "quantized_sec": round(q_s, 6),
                "quantization_err_ms": round((q_s - exact_s) * 1000.0, 3),
            }
        )

    return CompositionPlan(
        bpm=bpm,
        fps=fps,
        width=width,
        height=height,
        beats_per_bar=beats_per_bar,
        beat_sec=beat_sec,
        total_beats=total_beats,
        total_frames=total_frames,
        total_duration_sec=total_duration_sec,
        audio_src=audio_src,
        audio_offset_ms=audio_offset_ms,
        audio_trim_to_video=audio_trim_to_video,
        clips=clips,
        flashes=flashes,
        filter_complex=filter_complex,
        ffmpeg_cmd=cmd,
        beat_grid=beat_grid,
        zoom_punches=zoom_punches,
        shakes=shakes,
        sfx_events=sfx_events,
    )


def format_dry_run_report(plan: CompositionPlan) -> str:
    lines: list[str] = []
    lines.append("=== Beat Compositor Dry-Run Plan ===")
    lines.append(
        f"Tempo: {plan.bpm:g} BPM (1 beat = {plan.beat_sec * 1000.0:.3f} ms) | "
        f"FPS: {plan.fps:g} (1 frame = {1000.0 / plan.fps:.3f} ms) | "
        f"Resolution: {plan.width}x{plan.height}"
    )
    lines.append(
        f"Total Timeline: {plan.total_beats:g} beats | {plan.total_frames} frames | "
        f"{plan.total_duration_sec:.6f}s"
    )
    if plan.audio_src:
        lines.append(
            f"Audio Track: {plan.audio_src} (offset_ms={plan.audio_offset_ms:g}, "
            f"trim_to_video={plan.audio_trim_to_video})"
        )
    else:
        lines.append("Audio Track: None (video-only)")

    lines.append("")
    lines.append("=== Musical Beat Grid ===")
    for row in plan.beat_grid:
        lines.append(
            f"  beat {row['beat']:>3d} ({row['musical_pos']:<8s}) -> "
            f"exact={row['exact_sec']:.6f}s | frame={row['frame']:>4d} | "
            f"quantized={row['quantized_sec']:.6f}s | err={row['quantization_err_ms']:+.3f}ms"
        )

    lines.append("")
    lines.append("=== Shot Timeline & Frame Math ===")
    for cp in plan.clips:
        lines.append(
            f"  [{cp.index}] {cp.clip_id}: beats [{cp.start_beat:g}, {cp.end_beat:g}) -> "
            f"frames [{cp.start_frame}, {cp.end_frame}) | target_frames={cp.target_frames} | "
            f"source_frames_needed={cp.source_frames_needed} | in_sec={cp.in_sec:g} | speed={cp.speed:g} | "
            f"src={cp.src}"
        )
        for hs in cp.hitstops:
            lines.append(
                f"      hitstop: beat={hs.beat:g} | global_frame={hs.global_frame} | "
                f"local_frame={hs.local_frame} | freeze_frames={hs.frames}"
            )
        for sm in cp.slowmos:
            lines.append(
                f"      slowmo: beat={sm.beat:g} | global_frame={sm.global_frame} | "
                f"local_frame={sm.local_frame} | slowmo_frames={sm.frames} | factor={sm.factor:g}x"
            )

    lines.append("")
    lines.append("=== ZZZ Parry Juice & Sakuga Impacts ===")
    if not plan.flashes and not plan.zoom_punches and not plan.shakes and not plan.sfx_events:
        lines.append("  (none)")
    else:
        for fl in plan.flashes:
            lines.append(
                f"  flash: beat={fl.beat:g} | frames=[{fl.start_frame}..{fl.end_frame}] "
                f"({fl.frames} frames) | mode={fl.mode}"
            )
        for zp in plan.zoom_punches:
            lines.append(
                f"  zoom_punch: beat={zp.beat:g} | clash_frame={zp.clash_frame} | "
                f"amount=+{zp.amount * 100:.1f}% | ramp={zp.ramp_frames}f -> decay={zp.decay_frames}f"
            )
        for sh in plan.shakes:
            lines.append(
                f"  shake: beat={sh.beat:g} | clash_frame={sh.clash_frame} | "
                f"px={sh.px} | frames={sh.frames}"
            )
        for sx in plan.sfx_events:
            tele_s = max(0.0, sx.clash_sec - sx.telegraph_lead_ms / 1000.0)
            lines.append(
                f"  sfx: beat={sx.beat:g} | T_clash={sx.clash_sec:.4f}s (frame {sx.clash_frame}) | "
                f"telegraph={tele_s:.4f}s (-{sx.telegraph_lead_ms:g}ms) | "
                f"duck={sx.duck_db:g}dB for {sx.duck_ms:g}ms"
            )

    lines.append("")
    lines.append("=== FFmpeg Filtergraph ===")
    for part in plan.filter_complex.split(";"):
        lines.append(f"  {part};")

    lines.append("")
    lines.append("=== FFmpeg Command ===")
    lines.append("  " + subprocess.list2cmdline(plan.ffmpeg_cmd))
    return "\n".join(lines)


def execute_plan(plan: CompositionPlan) -> None:
    out_dir = os.path.dirname(os.path.abspath(plan.ffmpeg_cmd[-1]))
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)
    proc = subprocess.run(plan.ffmpeg_cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(
            f"ffmpeg failed (exit {proc.returncode}):\n{proc.stderr.strip()}"
        )


def _probe_frame_luma_sat(ffmpeg_bin: str, video_path: str, frame_indices: list[int]) -> dict[int, tuple[float, float]]:
    """Inspect exact YUV luma/saturation for specific frame indices via ffmpeg signalstats."""
    select_expr = "+".join(f"eq(n,{idx})" for idx in frame_indices)
    cmd = [
        ffmpeg_bin,
        "-v",
        "info",
        "-i",
        video_path,
        "-vf",
        f"select='{select_expr}',signalstats,metadata=print:file=-",
        "-f",
        "null",
        "-",
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"signalstats inspection failed: {proc.stderr.strip()}")

    results: dict[int, tuple[float, float]] = {}
    parsed_frames: list[tuple[float | None, float | None]] = []
    cur_y: float | None = None
    cur_sat: float | None = None
    for line in proc.stdout.splitlines():
        if line.startswith("frame:"):
            if cur_y is not None or cur_sat is not None:
                parsed_frames.append((cur_y, cur_sat))
            cur_y = None
            cur_sat = None
        elif "lavfi.signalstats.YAVG=" in line:
            cur_y = float(line.split("=", 1)[1].strip())
        elif "lavfi.signalstats.SATAVG=" in line:
            cur_sat = float(line.split("=", 1)[1].strip())
    if cur_y is not None or cur_sat is not None:
        parsed_frames.append((cur_y, cur_sat))

    for idx, pair in zip(frame_indices, parsed_frames):
        if pair[0] is not None and pair[1] is not None:
            results[idx] = (pair[0], pair[1])
    return results


def _probe_audio_volumedetect(ffmpeg_bin: str, media_path: str) -> tuple[float, float]:
    """Inspect mean and max audio volume (dBFS) via FFmpeg volumedetect."""
    cmd = [
        ffmpeg_bin,
        "-v",
        "info",
        "-i",
        media_path,
        "-af",
        "volumedetect",
        "-f",
        "null",
        "-",
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"volumedetect inspection failed: {proc.stderr.strip()}")
    mean_db: float | None = None
    max_db: float | None = None
    for line in proc.stderr.splitlines():
        if "mean_volume:" in line:
            mean_db = float(line.split("mean_volume:", 1)[1].split("dB")[0].strip())
        elif "max_volume:" in line:
            max_db = float(line.split("max_volume:", 1)[1].split("dB")[0].strip())
    if mean_db is None or max_db is None:
        raise RuntimeError(f"Could not parse volumedetect output:\n{proc.stderr.strip()}")
    return mean_db, max_db


def run_self_test() -> int:
    """Generate synthetic 3s clips + 132 BPM click audio, composite v2 ZZZ 5-stage parry juice, and verify via ffprobe."""
    ffmpeg_bin, ffprobe_bin = resolve_ffmpeg_binaries()
    print(f"[self-test] Using ffmpeg:  {ffmpeg_bin}")
    print(f"[self-test] Using ffprobe: {ffprobe_bin}")

    with tempfile.TemporaryDirectory(prefix="lookdev_beat_selftest_") as tmp_dir:
        tmp = Path(tmp_dir)
        clip1 = tmp / "clip_01_windup.mp4"
        clip2 = tmp / "clip_02_impact.mp4"
        click_wav = tmp / "click_132bpm.wav"
        manifest_path = tmp / "manifest.json"
        out_mp4 = tmp / "composited_132bpm.mp4"

        # 1. Generate 2 synthetic 3s clips (640x360 @ 60fps) with distinct saturated cel colors + moving bar
        gen1 = [
            ffmpeg_bin,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=#2B4C7E:s=640x360:r=60:d=3",
            "-f",
            "lavfi",
            "-i",
            "color=c=#F59E0B:s=60x80:r=60:d=3",
            "-filter_complex",
            "[0:v][1:v]overlay=x='mod(n*6,580)':y=140:shortest=1",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            str(clip1),
        ]
        gen2 = [
            ffmpeg_bin,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=#DC2626:s=640x360:r=60:d=3",
            "-f",
            "lavfi",
            "-i",
            "color=c=#38BDF8:s=60x80:r=60:d=3",
            "-filter_complex",
            "[0:v][1:v]overlay=x='mod(n*8,580)':y=140:shortest=1",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            str(clip2),
        ]
        # 2. Generate 132 BPM click audio track (4.0s @ 48kHz, downbeat accent every 4 beats)
        gen_audio = [
            ffmpeg_bin,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "aevalsrc='0.6*exp(-120*mod(t,60/132))*sin(2*PI*if(lt(mod(t,240/132),0.04),1320,880)*t)':s=48000:d=4.0",
            str(click_wav),
        ]

        for cmd in (gen1, gen2, gen_audio):
            res = subprocess.run(cmd, capture_output=True, text=True, check=False)
            if res.returncode != 0:
                raise RuntimeError(f"Synthetic asset generation failed: {res.stderr.strip()}")

        # 3a. Verify v1 manifest backwards compatibility (no v2 fields)
        v1_manifest = {
            "bpm": 132.0,
            "fps": 60,
            "width": 640,
            "height": 360,
            "time_signature": "4/4",
            "audio": {"src": str(click_wav), "offset_ms": 0.0, "trim_to_video": True},
            "clips": [
                {"id": "shot_01_windup", "src": str(clip1), "in_sec": 0.0, "beats": 4.0},
                {"id": "shot_02_impact", "src": str(clip2), "in_sec": 0.0, "beats": 4.0},
            ],
            "impacts": [
                {"beat": 4.0, "hitstop_frames": 2, "flash_frames": 2, "flash_mode": "mono_invert"}
            ],
        }
        v1_plan = build_composition_plan(
            manifest=v1_manifest,
            manifest_dir=tmp,
            out_path=str(out_mp4),
            ffmpeg_bin=ffmpeg_bin,
            ffprobe_bin=ffprobe_bin,
            probe_inputs=False,
        )
        assert not v1_plan.zoom_punches and not v1_plan.shakes and not v1_plan.sfx_events
        assert all(not cp.slowmos for cp in v1_plan.clips)
        assert v1_plan.clips[1].source_frames_needed == 107
        assert "alimiter" not in v1_plan.filter_complex

        # 3b. v2 ZZZ 5-stage parry manifest:
        #   zoom_punch=0.12, shake_px=16, hitstop_frames=5, flash_frames=2, slowmo_frames=8, sfx.enabled=true
        manifest = {
            "bpm": 132.0,
            "fps": 60,
            "width": 640,
            "height": 360,
            "time_signature": "4/4",
            "audio": {
                "src": str(click_wav),
                "offset_ms": 0.0,
                "trim_to_video": True,
            },
            "clips": [
                {"id": "shot_01_windup", "src": str(clip1), "in_sec": 0.0, "beats": 4.0},
                {"id": "shot_02_impact", "src": str(clip2), "in_sec": 0.0, "beats": 4.0},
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
                        "enabled": True,
                        "telegraph_lead_ms": 250,
                        "duck_db": -10,
                        "duck_ms": 220,
                    },
                }
            ],
        }
        manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")

        plan = build_composition_plan(
            manifest=manifest,
            manifest_dir=tmp,
            out_path=str(out_mp4),
            ffmpeg_bin=ffmpeg_bin,
            ffprobe_bin=ffprobe_bin,
            probe_inputs=True,
        )
        print(format_dry_run_report(plan))
        execute_plan(plan)

        # 4. Verify output MP4 video + audio streams with ffprobe
        probe = probe_media(ffprobe_bin, str(out_mp4))
        streams = probe.get("streams", [])
        v_streams = [s for s in streams if s.get("codec_type") == "video"]
        a_streams = [s for s in streams if s.get("codec_type") == "audio"]
        if len(v_streams) != 1:
            raise AssertionError(f"Expected 1 video stream, got {len(v_streams)}")
        if len(a_streams) != 1:
            raise AssertionError(f"Expected 1 audio stream, got {len(a_streams)}")

        vs = v_streams[0]
        aus = a_streams[0]
        actual_frames = int(vs.get("nb_read_frames", 0))
        actual_w = int(vs.get("width", 0))
        actual_h = int(vs.get("height", 0))
        actual_fps = vs.get("r_frame_rate")

        assert actual_frames == plan.total_frames, (
            f"Frame count mismatch: expected {plan.total_frames}, got {actual_frames}"
        )
        assert actual_w == 640 and actual_h == 360, f"Resolution mismatch: {actual_w}x{actual_h}"
        assert actual_fps == "60/1", f"FPS mismatch: {actual_fps}"

        actual_sr = int(aus.get("sample_rate", 0))
        actual_ch = int(aus.get("channels", 0))
        actual_a_dur = float(aus.get("duration", 0.0))
        assert actual_sr == 48000, f"Audio sample rate mismatch: expected 48000, got {actual_sr}"
        assert actual_ch == 2, f"Audio channels mismatch: expected 2, got {actual_ch}"
        assert abs(actual_a_dur - plan.total_duration_sec) < 0.08, (
            f"Audio duration mismatch: expected ~{plan.total_duration_sec:.3f}s, got {actual_a_dur:.3f}s"
        )

        beat4_frame = beat_to_frame(4.0, 132.0, 60.0)
        stats = _probe_frame_luma_sat(
            ffmpeg_bin,
            str(out_mp4),
            [beat4_frame - 1, beat4_frame, beat4_frame + 1, beat4_frame + 2],
        )
        assert beat4_frame in stats and (beat4_frame + 1) in stats and (beat4_frame + 2) in stats, (
            f"Missing signalstats for impact frames around {beat4_frame}: {stats}"
        )
        y_f0, sat_f0 = stats[beat4_frame]
        y_f1, sat_f1 = stats[beat4_frame + 1]
        y_f2, sat_f2 = stats[beat4_frame + 2]
        assert sat_f0 <= 1.0 and sat_f1 <= 1.0, (
            f"Expected monochrome (SATAVG<=1.0) on flash frames {beat4_frame},{beat4_frame+1}, got {sat_f0},{sat_f1}"
        )
        assert sat_f2 > 10.0, f"Expected saturated color recovery on frame {beat4_frame+2}, got SATAVG={sat_f2}"
        assert abs((y_f0 + y_f2) - 255.0) < 25.0, (
            f"Expected inverted luma on flash frame {beat4_frame} ({y_f0}) vs normal frame {beat4_frame+2} ({y_f2})"
        )

        mean_db, max_db = _probe_audio_volumedetect(ffmpeg_bin, str(out_mp4))
        assert max_db <= 0.05, f"Expected non-clipped audio (<= 0.0 dBFS), got max_volume={max_db} dB"
        assert mean_db > -45.0, f"Expected audible mixed track, got mean_volume={mean_db} dB"

        file_bytes = out_mp4.stat().st_size
        print("")
        print("[self-test] PASS: v1 compat + v2 ZZZ 5-stage parry ffprobe/signalstats/volumedetect verified!")
        print(
            f"[self-test] Verified MP4: {file_bytes} bytes | {actual_w}x{actual_h} @ {actual_fps} | "
            f"{actual_frames}/{plan.total_frames} frames | duration={vs.get('duration')}s | "
            f"audio={actual_sr}Hz {actual_ch}ch {actual_a_dur:.3f}s (mean={mean_db:.1f}dB, max={max_db:.1f}dB) | "
            f"beat4_frame={beat4_frame} (Y={y_f0:.1f},SAT={sat_f0:.2f} -> recovery Y={y_f2:.1f},SAT={sat_f2:.2f})"
        )
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Deterministic FFmpeg beat-compositor with hitstop freeze frames and sakuga impact flashes."
    )
    parser.add_argument("--manifest", help="Path to JSON beat-compositor manifest.")
    parser.add_argument("--out", help="Path to output MP4 file.")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Print exact beat timestamps, frame math, and FFmpeg filtergraph without rendering.",
    )
    parser.add_argument(
        "--self-test",
        action="store_true",
        help="Generate synthetic 3s clips + 132 BPM click audio, run beat-4 hitstop+flash composite, and verify via ffprobe.",
    )
    args = parser.parse_args(argv)

    if args.self_test:
        return run_self_test()

    if not args.manifest:
        parser.error("Either --self-test or --manifest <json> is required.")

    manifest_path = Path(args.manifest).resolve()
    if not manifest_path.is_file():
        raise FileNotFoundError(f"Manifest file not found: {manifest_path}")

    if not args.out and not args.dry_run:
        parser.error("--out <mp4> is required unless --dry-run is set.")

    out_path = str(Path(args.out).resolve()) if args.out else str((manifest_path.parent / "preview.mp4").resolve())

    manifest = json.loads(manifest_path.read_text(encoding="utf-8-sig"))

    if args.dry_run:
        try:
            ffmpeg_bin, ffprobe_bin = resolve_ffmpeg_binaries()
        except FileNotFoundError:
            ffmpeg_bin, ffprobe_bin = "ffmpeg", None
        plan = build_composition_plan(
            manifest=manifest,
            manifest_dir=manifest_path.parent,
            out_path=out_path,
            ffmpeg_bin=ffmpeg_bin,
            ffprobe_bin=ffprobe_bin,
            probe_inputs=ffprobe_bin is not None,
        )
        print(format_dry_run_report(plan))
        return 0

    ffmpeg_bin, ffprobe_bin = resolve_ffmpeg_binaries()
    plan = build_composition_plan(
        manifest=manifest,
        manifest_dir=manifest_path.parent,
        out_path=out_path,
        ffmpeg_bin=ffmpeg_bin,
        ffprobe_bin=ffprobe_bin,
        probe_inputs=True,
    )
    print(format_dry_run_report(plan))
    execute_plan(plan)
    probe = probe_media(ffprobe_bin, out_path)
    v_streams = [s for s in probe.get("streams", []) if s.get("codec_type") == "video"]
    if not v_streams:
        raise RuntimeError(f"Output verification failed: no video stream in {out_path}")
    actual_frames = int(v_streams[0].get("nb_read_frames", 0))
    if actual_frames != plan.total_frames:
        raise RuntimeError(
            f"Output frame count mismatch: expected {plan.total_frames}, got {actual_frames}"
        )
    print(f"\n[ok] Rendered & verified {out_path} ({actual_frames} frames @ {plan.fps:g} fps)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
