#!/usr/bin/env python3
"""ADC-native Vertex AI media runner for Look-Dev & Rhythm-Video Pre-Vis.

@purpose Generate chained 3s-10s motion shots with gemini-omni-1.2-flash and
  BPM-locked music tracks with lyria-3-clip-preview (fallback lyria-3-pro-preview)
  on Vertex AI strictly via Google Cloud Application Default Credentials (ADC).
@invariant Zero static API keys (GEMINI_API_KEY / GOOGLE_API_KEY are never used);
  every Vertex AI call authenticates via google.auth.default() scoped to
  cloud-platform with an explicit quota project.
@sideEffects Issues Vertex AI Interactions API requests, writes generated video/audio
  files to disk, and optionally invokes ffmpeg to strip hallucinated audio streams.
@whyNot Reusing gemini-omni-flash-api/scripts/video/generate_video.py directly
  requires GEMINI_API_KEY and AI Studio Files API uploads, which fail under
  enterprise ADC-only Vertex AI workflows.
"""

from __future__ import annotations

import argparse
import base64
from datetime import datetime, timezone
import json
import mimetypes
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

import google.auth
from google import genai
from google.genai import errors, types

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(line_buffering=True)

DEFAULT_PROJECT = "agentic-478116"
DEFAULT_LOCATION = "global"
DEFAULT_VIDEO_MODEL = "gemini-omni-1.2-flash"
DEFAULT_MUSIC_MODEL = "lyria-3-clip-preview"
DEFAULT_MUSIC_FALLBACK_MODEL = "lyria-3-pro-preview"

DEFAULT_MONTHLY_CAP_USD = 10.00
DEFAULT_POLL_INTERVAL_S = 5.0
ENV_MONTHLY_BUDGET_USD = "LOOKDEV_MONTHLY_BUDGET_USD"
DEFAULT_LEDGER_PATH = Path(
    "C:/Users/marve/.antigravity/projects/personal-os/.state/media-cost-ledger.json"
)

# Estimated USD pricing table (non-contractual local guardrail estimates).
ESTIMATED_VIDEO_RATE_PER_SEC_USD: dict[str, float] = {
    "360p": 0.0232,
    "720p": 0.0695,
    "1080p": 0.1043,
    "4k": 0.2085,
}
ESTIMATED_MUSIC_RATE_PER_GEN_USD: dict[str, float] = {
    "lyria-3-clip-preview": 0.04,
    "lyria-3-pro-preview": 0.08,
}

MIN_DURATION_SECONDS = 3
MAX_DURATION_SECONDS = 15
MAX_INTERPOLATION_SECONDS = 10
MAX_REFERENCE_IMAGES = 6
VALID_RESOLUTIONS = ("360p", "720p", "1080p", "4k")
VALID_ASPECT_RATIOS = ("16:9", "9:16")

CLOUD_PLATFORM_SCOPE = "https://www.googleapis.com/auth/cloud-platform"

_IMAGE_MIME_FALLBACKS = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
}


def sanitize_error(err: Any) -> str:
    """Redact OAuth bearer tokens, API keys, and oversized dumps from errors.

    @purpose Prevent credential or token leakage in stderr logs.
    """
    if not err:
        return ""
    if isinstance(err, errors.APIError):
        parts: list[str] = []
        if getattr(err, "code", None):
            parts.append(str(err.code))
        if getattr(err, "status", None):
            parts.append(f"({err.status})")
        if getattr(err, "message", None):
            parts.append(f": {err.message}")
        elif getattr(err, "details", None):
            parts.append(f": {err.details}")
        msg = " ".join(parts) if parts else str(err)
    else:
        msg = str(err)

    msg = re.sub(r"AIza[0-9A-Za-z_\-]{30,}", "[REDACTED_KEY]", msg)
    msg = re.sub(r"AQ\.[0-9A-Za-z_\-]{20,}", "[REDACTED_KEY]", msg)
    msg = re.sub(r"ya29\.[0-9A-Za-z_\-]+", "[REDACTED_TOKEN]", msg)
    msg = re.sub(
        r"Bearer\s+[A-Za-z0-9_\-\.]+",
        "Bearer [REDACTED_TOKEN]",
        msg,
        flags=re.IGNORECASE,
    )
    msg = re.sub(r"\s+", " ", msg).strip()
    if len(msg) > 800:
        msg = msg[:797] + "..."
    return msg


def build_vertex_adc_client(
    project: str = DEFAULT_PROJECT,
    location: str = DEFAULT_LOCATION,
    timeout_s: int = 600,
) -> genai.Client:
    """Create a Vertex AI google-genai Client strictly using Google Cloud ADC.

    @purpose Authenticate Interactions API calls using google.auth.default() and
      explicit quota project without any static API key.
    @invariant Always sets vertexai=True and credentials.with_quota_project(project).
    """
    if timeout_s <= 0:
        raise ValueError(f"Timeout must be > 0 seconds (got {timeout_s}).")

    creds, detected_project = google.auth.default(scopes=[CLOUD_PLATFORM_SCOPE])
    target_project = (project or detected_project or DEFAULT_PROJECT).strip()
    if hasattr(creds, "with_quota_project"):
        creds = creds.with_quota_project(target_project)

    return genai.Client(
        vertexai=True,
        project=target_project,
        location=location,
        credentials=creds,
        http_options=types.HttpOptions(timeout=int(timeout_s) * 1000),
    )


def parse_duration(value: str | int | float) -> str:
    """Normalize and validate an integer video duration in seconds.

    @purpose Enforce Gemini Omni Flash duration bounds (3s-15s) and format as '<n>s'.
    """
    if isinstance(value, (int, float)):
        num = float(value)
    else:
        raw = str(value).strip().lower()
        if raw.endswith("s"):
            raw = raw[:-1]
        try:
            num = float(raw)
        except ValueError as exc:
            raise ValueError(
                f"Invalid duration '{value}'. Expected integer seconds (e.g., 3, 5, 10)."
            ) from exc

    if not num.is_integer():
        raise ValueError(f"Duration must be a whole number of seconds (got {value}).")

    sec = int(num)
    if sec < MIN_DURATION_SECONDS or sec > MAX_DURATION_SECONDS:
        raise ValueError(
            f"Duration must be between {MIN_DURATION_SECONDS}s and "
            f"{MAX_DURATION_SECONDS}s (got {sec}s)."
        )
    return f"{sec}s"


def parse_resolution(value: str) -> str:
    """Validate and normalize output video resolution.

    @purpose Enforce supported Gemini Omni Flash resolutions (360p, 720p, 1080p, 4k).
    """
    val = str(value).strip().lower()
    if val not in VALID_RESOLUTIONS:
        raise ValueError(
            f"Invalid resolution '{value}'. Supported: {', '.join(VALID_RESOLUTIONS)}."
        )
    return val


def validate_video_args(
    duration: str | int,
    first_frame: str | None,
    last_frame: str | None,
    ref_images: list[str] | None,
) -> tuple[str, list[str]]:
    """Validate keyframe pairing, interpolation duration, and reference image counts.

    @purpose Catch invalid generation combinations before sending Vertex AI requests.
    @invariant --last-frame requires --first-frame and caps duration at 10s.
    """
    if last_frame and not first_frame:
        raise ValueError("--last-frame requires --first-frame.")

    norm_dur = parse_duration(duration)
    dur_sec = int(norm_dur[:-1])
    if first_frame and last_frame and dur_sec > MAX_INTERPOLATION_SECONDS:
        raise ValueError(
            f"First+last frame transitions support {MIN_DURATION_SECONDS}s to "
            f"{MAX_INTERPOLATION_SECONDS}s max (got {norm_dur})."
        )

    refs = list(ref_images or [])
    if len(refs) > MAX_REFERENCE_IMAGES:
        raise ValueError(
            f"Up to {MAX_REFERENCE_IMAGES} --image references supported (got {len(refs)})."
        )
    return norm_dur, refs


def _infer_image_mime(path: Path) -> str:
    """Infer MIME type for a local image file."""
    ext = path.suffix.lower()
    if ext in _IMAGE_MIME_FALLBACKS:
        return _IMAGE_MIME_FALLBACKS[ext]
    guessed, _ = mimetypes.guess_type(str(path))
    return guessed or "image/png"


def encode_image_part(image_source: str) -> dict[str, Any]:
    """Build a Vertex Interactions API image content part from a local path or gs:// URI.

    @purpose Convert local image keyframes/references into inline base64 ImageContentParam
      blocks (or pass through gs:// / https:// URIs) for Vertex AI interactions.create.
    """
    if image_source.startswith(("gs://", "https://", "http://")):
        ext = Path(image_source.split("?")[0]).suffix.lower()
        mime_type = _IMAGE_MIME_FALLBACKS.get(ext, "image/png")
        return {"type": "image", "uri": image_source, "mime_type": mime_type}

    path = Path(image_source)
    if not path.is_file():
        raise FileNotFoundError(f"Image file not found: {image_source}")

    raw_bytes = path.read_bytes()
    b64 = base64.b64encode(raw_bytes).decode("ascii")
    return {
        "type": "image",
        "data": b64,
        "mime_type": _infer_image_mime(path),
    }


def _append_role_hint(prompt_text: str, hint: str) -> str:
    """Append a framing hint sentence cleanly without duplicating punctuation."""
    text = prompt_text.strip()
    if not text:
        return hint
    sep = "" if text[-1] in ".!?" else "."
    return f"{text}{sep} {hint}"


def build_video_prompt(
    prompt: str,
    first_frame: str | None,
    last_frame: str | None,
    ref_images: list[str],
) -> str:
    """Attach first/last frame role hints to the prompt when not already specified.

    @purpose Ensure gemini-omni-1.2-flash binds ordered image inputs to starting and
      final keyframes cleanly.
    """
    text = (prompt or "").strip()
    lower = text.lower()
    if "starting frame" in lower or "first frame" in lower:
        return text

    if first_frame and last_frame:
        if first_frame == last_frame:
            ref = "the first image" if ref_images else "this image"
            return _append_role_hint(
                text, f"Use {ref} as both the starting frame and the final frame."
            )
        return _append_role_hint(
            text,
            "Use the first image as the starting frame and the second image as the final frame.",
        )
    if first_frame:
        ref = "the first image" if ref_images else "this image"
        return _append_role_hint(text, f"Use {ref} as the starting frame.")
    return text


def _resolve_ffmpeg() -> str:
    """Locate ffmpeg binary using beat_compositor's resolver or PATH."""
    script_dir = Path(__file__).resolve().parent
    if str(script_dir) not in sys.path:
        sys.path.insert(0, str(script_dir))
    try:
        from beat_compositor import resolve_ffmpeg_binaries

        ffmpeg_bin, _ = resolve_ffmpeg_binaries()
        return ffmpeg_bin
    except Exception:
        import shutil

        found = shutil.which("ffmpeg")
        if found:
            return found
        raise FileNotFoundError(
            "ffmpeg is required for --strip-audio but was not found on PATH or winget."
        )


def _strip_audio_inplace(video_bytes: bytes, out_path: Path) -> None:
    """Write video bytes after stripping any audio stream via ffmpeg stream copy.

    @purpose Guarantee silent video headroom so beat_compositor.py audio remains authoritative.
    @sideEffects Spawns an ffmpeg subprocess and writes final MP4 to out_path.
    """
    ffmpeg_bin = _resolve_ffmpeg()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="vertex_strip_audio_") as tmp_dir:
        tmp_in = Path(tmp_dir) / "raw_input.mp4"
        tmp_in.write_bytes(video_bytes)
        cmd = [
            ffmpeg_bin,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(tmp_in),
            "-c:v",
            "copy",
            "-an",
            str(out_path),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
        if proc.returncode != 0:
            raise RuntimeError(
                f"ffmpeg failed stripping audio: {sanitize_error(proc.stderr)}"
            )


def _decode_media_data(data: Any) -> bytes:
    """Decode inline base64 string or raw bytes returned by Interactions API."""
    if isinstance(data, (bytes, bytearray, memoryview)):
        return bytes(data)
    if isinstance(data, str):
        return base64.b64decode(data)
    raise TypeError(f"Unsupported media payload type: {type(data)!r}")


def _format_usd(amount: float, decimals: int = 4) -> str:
    """Format a USD amount with explicit negative prefix when below zero."""
    if amount < 0:
        return f"-${abs(amount):.{decimals}f}"
    return f"${amount:.{decimals}f}"


def resolve_monthly_cap_usd(monthly_cap: float | None = None) -> float:
    """Resolve the active monthly USD spend cap from CLI, env, or default ($10.00).

    @purpose Enforce deterministic cap precedence (--monthly-cap > LOOKDEV_MONTHLY_BUDGET_USD > 10.00).
    """
    if monthly_cap is not None:
        val = float(monthly_cap)
    else:
        env_raw = os.environ.get(ENV_MONTHLY_BUDGET_USD, "").strip()
        val = float(env_raw) if env_raw else DEFAULT_MONTHLY_CAP_USD
    if val < 0:
        raise ValueError(f"Monthly budget cap must be >= 0 USD (got {val}).")
    return round(val, 4)


def current_utc_month_and_timestamp() -> tuple[str, str]:
    """Return current UTC (YYYY-MM, ISO-8601Z timestamp)."""
    now = datetime.now(timezone.utc)
    return now.strftime("%Y-%m"), now.strftime("%Y-%m-%dT%H:%M:%SZ")


def estimate_video_cost_usd(
    resolution: str, duration_sec: int, model: str = DEFAULT_VIDEO_MODEL
) -> float:
    """Compute estimated USD cost for a Gemini Omni Flash video generation call.

    @purpose Calculate pre-flight video cost using estimated per-second resolution rates.
    """
    norm_res = parse_resolution(resolution)
    rate = ESTIMATED_VIDEO_RATE_PER_SEC_USD[norm_res]
    _ = model
    return round(rate * int(duration_sec), 6)


def estimate_music_cost_usd(model: str = DEFAULT_MUSIC_MODEL) -> float:
    """Compute estimated USD cost for a Lyria 3 music generation call.

    @purpose Calculate pre-flight music cost using estimated per-generation rates.
    """
    if model in ESTIMATED_MUSIC_RATE_PER_GEN_USD:
        return ESTIMATED_MUSIC_RATE_PER_GEN_USD[model]
    return ESTIMATED_MUSIC_RATE_PER_GEN_USD[DEFAULT_MUSIC_MODEL]


def load_cost_ledger(ledger_path: Path | str = DEFAULT_LEDGER_PATH) -> dict[str, Any]:
    """Load the local media cost ledger JSON, initializing structure if absent.

    @purpose Read persisted monthly spend entries for budget guardrail checks.
    """
    path = Path(ledger_path)
    if not path.is_file():
        return {"version": 1, "currency": "USD", "rate_basis": "estimated", "entries": []}
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or not isinstance(data.get("entries"), list):
        raise ValueError(f"Malformed cost ledger JSON at {path}")
    return data


def save_cost_ledger_atomic(
    ledger: dict[str, Any], ledger_path: Path | str = DEFAULT_LEDGER_PATH
) -> Path:
    """Write the cost ledger JSON atomically via temp file + os.replace.

    @purpose Prevent partial/corrupted ledger writes across crashes or concurrent runs.
    @sideEffects Creates parent directory if needed and atomically replaces ledger file.
    """
    path = Path(ledger_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(ledger, indent=2) + "\n"
    fd, tmp_name = tempfile.mkstemp(
        prefix=f".{path.name}.", suffix=".tmp", dir=str(path.parent)
    )
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(payload)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_path, path)
    except Exception:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise
    return path


def sum_month_spend_usd(ledger: dict[str, Any], month: str) -> float:
    """Sum estimated_usd across all ledger entries matching YYYY-MM."""
    total = 0.0
    for entry in ledger.get("entries", []):
        if isinstance(entry, dict) and entry.get("month") == month:
            total += float(entry.get("estimated_usd", 0.0))
    return round(total, 6)


def append_cost_ledger_entry(
    *,
    ledger_path: Path | str,
    subcommand: str,
    model: str,
    resolution: str | None,
    duration_sec: int | None,
    estimated_usd: float,
    output_path: str | Path,
    project: str,
    interaction_id: str | None = None,
    timestamp: str | None = None,
    month: str | None = None,
) -> dict[str, Any]:
    """Append a completed API call entry to the local cost ledger atomically.

    @purpose Record verified live Vertex AI generation spend and interaction_id immediately after success.
    @sideEffects Updates the JSON ledger file atomically on disk.
    """
    now_month, now_ts = current_utc_month_and_timestamp()
    entry = {
        "timestamp": timestamp or now_ts,
        "month": month or now_month,
        "subcommand": subcommand,
        "model": model,
        "resolution": resolution,
        "duration_sec": duration_sec,
        "estimated_usd": round(float(estimated_usd), 6),
        "output_path": str(output_path),
        "project": project,
        "interaction_id": interaction_id or None,
    }
    ledger = load_cost_ledger(ledger_path)
    ledger["entries"].append(entry)
    save_cost_ledger_atomic(ledger, ledger_path)
    return entry


def enforce_preflight_budget(
    *,
    estimated_usd: float,
    ledger_path: Path | str = DEFAULT_LEDGER_PATH,
    monthly_cap_usd: float | None = None,
    force_over_budget: bool = False,
    estimate_only: bool = False,
    month: str | None = None,
) -> tuple[float, float, float]:
    """Print pre-flight spend estimate and enforce hard monthly cap before API calls.

    @purpose Prevent accidental cloud spend above monthly cap unless --force-over-budget.
    @invariant Raises RuntimeError before any Vertex AI client call when projected spend
      exceeds cap_usd and force_over_budget is False (unless estimate_only is True).
    """
    active_month = month or current_utc_month_and_timestamp()[0]
    cap_usd = resolve_monthly_cap_usd(monthly_cap_usd)
    ledger = load_cost_ledger(ledger_path)
    month_spent = sum_month_spend_usd(ledger, active_month)
    projected = round(month_spent + estimated_usd, 6)
    remaining_after = round(cap_usd - projected, 6)

    print(
        f"[BUDGET] Est: {_format_usd(estimated_usd, 4)} | "
        f"Month spent: {_format_usd(month_spent, 4)} / {_format_usd(cap_usd, 2)} | "
        f"Remaining after call: {_format_usd(remaining_after, 4)}"
    )

    if estimate_only:
        print("[BUDGET] --estimate-only active: skipping Vertex AI call and ledger write.")
        return month_spent, cap_usd, remaining_after

    if projected > cap_usd + 1e-9 and not force_over_budget:
        raise RuntimeError(
            f"Monthly budget cap exceeded for {active_month}: "
            f"projected {_format_usd(projected, 4)} > cap {_format_usd(cap_usd, 2)}. "
            f"Pass --force-over-budget or raise --monthly-cap / {ENV_MONTHLY_BUDGET_USD} to override."
        )
    if projected > cap_usd + 1e-9 and force_over_budget:
        print(
            "[BUDGET] WARNING: --force-over-budget set; proceeding above monthly cap.",
            file=sys.stderr,
        )
    return month_spent, cap_usd, remaining_after


def format_budget_report(
    *,
    ledger_path: Path | str = DEFAULT_LEDGER_PATH,
    monthly_cap_usd: float | None = None,
    month: str | None = None,
    limit: int = 10,
) -> str:
    """Format monthly spend summary and recent ledger entries for the 'budget' command.

    @purpose Give operators instant visibility into current monthly Vertex media spend.
    """
    active_month = month or current_utc_month_and_timestamp()[0]
    cap_usd = resolve_monthly_cap_usd(monthly_cap_usd)
    ledger = load_cost_ledger(ledger_path)
    entries = ledger.get("entries", [])
    month_entries = [
        e for e in entries if isinstance(e, dict) and e.get("month") == active_month
    ]
    month_spent = sum_month_spend_usd(ledger, active_month)
    remaining = round(cap_usd - month_spent, 6)

    lines = [
        f"=== Look-Dev Media Budget ({active_month}) ===",
        f"Ledger:      {Path(ledger_path)}",
        f"Monthly Cap: {_format_usd(cap_usd, 2)} USD (estimated rates)",
        f"Month Spent: {_format_usd(month_spent, 4)} USD ({len(month_entries)} call(s))",
        f"Remaining:   {_format_usd(remaining, 4)} USD",
    ]
    recent = entries[-max(1, limit) :] if entries else []
    if not recent:
        lines.append("Recent Entries: (none)")
    else:
        lines.append(f"Recent Entries (last {len(recent)}):")
        for item in recent:
            ts = item.get("timestamp", "?")
            sub = item.get("subcommand", "?")
            mdl = item.get("model", "?")
            res = item.get("resolution") or "-"
            dur = f"{item['duration_sec']}s" if item.get("duration_sec") is not None else "-"
            usd = _format_usd(float(item.get("estimated_usd", 0.0)), 4)
            out_name = Path(str(item.get("output_path", ""))).name or "?"
            iid = item.get("interaction_id")
            iid_part = f" | id={iid}" if iid else ""
            lines.append(
                f"  - {ts} | {sub:<5} | {mdl} | {res:<5} | {dur:<3} | {usd} | {out_name}{iid_part}"
            )
    return "\n".join(lines)


_TERMINAL_INTERACTION_STATUSES = frozenset(
    {"completed", "failed", "cancelled", "incomplete", "budget_exceeded", "requires_action"}
)
_FAILED_INTERACTION_STATUSES = frozenset(
    {"failed", "cancelled", "incomplete", "budget_exceeded"}
)


def _is_background_unsupported_error(exc: Exception) -> bool:
    """Return True if a Vertex AI error indicates background=True is unsupported.

    @purpose Enable graceful fallback to synchronous interactions.create() when a
      model or endpoint rejects background=True.
    """
    msg = sanitize_error(exc).lower()
    raw = str(exc).lower()
    combined = f"{msg} {raw}"
    mentions_bg = "background" in combined
    is_unsupported = any(
        tok in combined
        for tok in (
            "unsupported",
            "not supported",
            "not allowed",
            "unrecognized",
            "unknown field",
            "invalid",
        )
    )
    return mentions_bg and is_unsupported


def _run_interaction_with_background(
    client: genai.Client,
    create_kwargs: dict[str, Any],
    *,
    label: str,
    timeout_s: int = 600,
    poll_interval_s: float = DEFAULT_POLL_INTERVAL_S,
) -> Any:
    """Execute client.interactions.create(background=True) and poll until terminal status.

    @purpose Prevent long-running video/audio HTTP timeouts via async background=True
      and 5s polling via client.interactions.get(id), falling back to sync create if
      background=True is rejected as unsupported for the target model.
    @invariant Raises TimeoutError if timeout_s expires before terminal state, and
      RuntimeError if terminal status is failed/cancelled/incomplete/budget_exceeded.
    """
    start = time.monotonic()
    try:
        interaction = client.interactions.create(**create_kwargs, background=True)
    except Exception as exc:
        if _is_background_unsupported_error(exc):
            print(
                f"[vertex-adc:{label}] background=True unsupported for model "
                f"{create_kwargs.get('model')}; falling back to synchronous create."
            )
            return client.interactions.create(**create_kwargs)
        raise

    status = str(getattr(interaction, "status", "") or "").lower()
    interaction_id = getattr(interaction, "id", None)
    if status not in _TERMINAL_INTERACTION_STATUSES and interaction_id:
        print(f"[vertex-adc:{label}] poll 0s: status={status or 'queued'} (id={interaction_id})")

    while status not in _TERMINAL_INTERACTION_STATUSES:
        interaction_id = getattr(interaction, "id", None)
        if not interaction_id:
            break
        elapsed = time.monotonic() - start
        remaining = timeout_s - elapsed
        if remaining <= 0:
            raise TimeoutError(
                f"{label} interaction {interaction_id} timed out after {timeout_s}s "
                f"(last status={status or 'unknown'})."
            )
        time.sleep(min(poll_interval_s, remaining))
        interaction = client.interactions.get(interaction_id)
        status = str(getattr(interaction, "status", "") or "").lower()
        elapsed_int = int(round(time.monotonic() - start))
        print(f"[vertex-adc:{label}] poll {elapsed_int}s: status={status}")

    if status in _FAILED_INTERACTION_STATUSES:
        raise RuntimeError(
            f"Interaction {getattr(interaction, 'id', None) or 'n/a'} ended with status={status}."
        )
    return interaction


def generate_video_adc(
    prompt: str,
    out_path: str | Path | None = None,
    *,
    model: str = DEFAULT_VIDEO_MODEL,
    first_frame: str | None = None,
    last_frame: str | None = None,
    ref_images: list[str] | None = None,
    duration: str | int = 3,
    resolution: str = "360p",
    aspect_ratio: str = "16:9",
    strip_audio: bool = False,
    previous_interaction_id: str | None = None,
    project: str = DEFAULT_PROJECT,
    location: str = DEFAULT_LOCATION,
    timeout_s: int = 600,
    ledger_path: Path | str = DEFAULT_LEDGER_PATH,
    monthly_cap_usd: float | None = None,
    force_over_budget: bool = False,
    estimate_only: bool = False,
) -> Path:
    """Generate a video via Vertex AI ADC Interactions API and write it to out_path.

    @purpose Run gemini-omni-1.2-flash first/last-frame, reference-image, and
      multi-turn --previous-interaction-id video synthesis under ADC with async
      background=True + 5s polling, pre-flight budget guard, and atomic ledger logging.
    @invariant Authenticates strictly via ADC; never reads static API keys; blocks
      live calls above monthly cap unless force_over_budget=True.
    @sideEffects Calls Vertex AI Interactions API, writes MP4, and appends cost ledger.
    """
    norm_dur, refs = validate_video_args(duration, first_frame, last_frame, ref_images)
    norm_res = parse_resolution(resolution)
    dur_sec = int(norm_dur[:-1])
    if aspect_ratio not in VALID_ASPECT_RATIOS:
        raise ValueError(
            f"Invalid aspect ratio '{aspect_ratio}'. Supported: {', '.join(VALID_ASPECT_RATIOS)}."
        )
    if not estimate_only and not out_path:
        raise ValueError("--out <mp4> is required unless --estimate-only is set.")

    est_usd = estimate_video_cost_usd(norm_res, dur_sec, model=model)
    enforce_preflight_budget(
        estimated_usd=est_usd,
        ledger_path=ledger_path,
        monthly_cap_usd=monthly_cap_usd,
        force_over_budget=force_over_budget,
        estimate_only=estimate_only,
    )
    target = Path(out_path or "estimate_only.mp4")
    if estimate_only:
        return target

    input_parts: list[dict[str, Any]] = []
    if first_frame:
        input_parts.append(encode_image_part(first_frame))
    if last_frame:
        input_parts.append(encode_image_part(last_frame))
    for img in refs:
        input_parts.append(encode_image_part(img))

    final_prompt = build_video_prompt(prompt, first_frame, last_frame, refs)
    input_parts.append({"type": "text", "text": final_prompt})

    response_format = {
        "type": "video",
        "delivery": "inline",
        "aspect_ratio": aspect_ratio,
        "duration": norm_dur,
        "resolution": norm_res,
    }

    prev_part = (
        f" previous_interaction_id={previous_interaction_id}"
        if previous_interaction_id
        else ""
    )
    print(
        f"[vertex-adc:video] model={model} project={project} location={location} "
        f"duration={norm_dur} resolution={norm_res} aspect={aspect_ratio} "
        f"strip_audio={strip_audio}{prev_part}"
    )
    client = build_vertex_adc_client(project=project, location=location, timeout_s=timeout_s)
    create_kwargs: dict[str, Any] = {
        "model": model,
        "input": input_parts,
        "response_format": response_format,
    }
    if previous_interaction_id:
        create_kwargs["previous_interaction_id"] = previous_interaction_id

    try:
        interaction = _run_interaction_with_background(
            client, create_kwargs, label="video", timeout_s=timeout_s
        )
    except Exception as exc:
        raise RuntimeError(f"Vertex AI video generation failed: {sanitize_error(exc)}") from exc

    output_video = getattr(interaction, "output_video", None)
    if not output_video or not getattr(output_video, "data", None):
        raise RuntimeError(
            f"No inline video data returned (status={getattr(interaction, 'status', None)}, "
            f"id={getattr(interaction, 'id', None)})."
        )

    video_bytes = _decode_media_data(output_video.data)
    target.parent.mkdir(parents=True, exist_ok=True)
    if strip_audio:
        _strip_audio_inplace(video_bytes, target)
    else:
        target.write_bytes(video_bytes)

    interaction_id = getattr(interaction, "id", None) or None
    append_cost_ledger_entry(
        ledger_path=ledger_path,
        subcommand="video",
        model=model,
        resolution=norm_res,
        duration_sec=dur_sec,
        estimated_usd=est_usd,
        output_path=target,
        project=project,
        interaction_id=interaction_id,
    )
    print(
        f"[vertex-adc:video] Saved {target} ({target.stat().st_size} bytes, "
        f"interaction_id={interaction_id or 'n/a'})"
    )
    return target


def generate_music_adc(
    prompt: str,
    out_path: str | Path | None = None,
    *,
    model: str = DEFAULT_MUSIC_MODEL,
    fallback_model: str | None = DEFAULT_MUSIC_FALLBACK_MODEL,
    bpm: float | None = None,
    project: str = DEFAULT_PROJECT,
    location: str = DEFAULT_LOCATION,
    timeout_s: int = 300,
    ledger_path: Path | str = DEFAULT_LEDGER_PATH,
    monthly_cap_usd: float | None = None,
    force_over_budget: bool = False,
    estimate_only: bool = False,
) -> tuple[Path, str, str | None]:
    """Generate a BPM-locked music track via Vertex AI Lyria 3 ADC Interactions API.

    @purpose Generate instrumental or vocal music tracks via lyria-3-clip-preview
      (with automatic fallback to lyria-3-pro-preview), enforcing pre-flight monthly
      spend guardrails and atomic cost ledger logging.
    @invariant Authenticates strictly via ADC; never reads static API keys; blocks
      live calls above monthly cap unless force_over_budget=True.
    @sideEffects Calls Vertex AI Interactions API, writes audio bytes, and updates ledger.
    """
    final_prompt = (prompt or "").strip()
    if not final_prompt:
        raise ValueError("Music prompt must not be empty.")
    if bpm is not None and "bpm" not in final_prompt.lower():
        bpm_label = int(bpm) if float(bpm).is_integer() else bpm
        final_prompt = _append_role_hint(final_prompt, f"Locked tempo {bpm_label} BPM.")
    if not estimate_only and not out_path:
        raise ValueError("--out <audio> is required unless --estimate-only is set.")

    est_usd = estimate_music_cost_usd(model)
    month_spent, cap_usd, _ = enforce_preflight_budget(
        estimated_usd=est_usd,
        ledger_path=ledger_path,
        monthly_cap_usd=monthly_cap_usd,
        force_over_budget=force_over_budget,
        estimate_only=estimate_only,
    )
    target = Path(out_path or "estimate_only.mp3")
    if estimate_only:
        return target, model, None

    client = build_vertex_adc_client(project=project, location=location, timeout_s=timeout_s)
    models_to_try = [model]
    if fallback_model and fallback_model.lower() != "none" and fallback_model != model:
        models_to_try.append(fallback_model)

    last_err: Exception | None = None
    used_model = model
    interaction = None
    for idx, candidate in enumerate(models_to_try):
        used_model = candidate
        candidate_est = estimate_music_cost_usd(candidate)
        if idx > 0 and (month_spent + candidate_est) > cap_usd + 1e-9 and not force_over_budget:
            print(
                f"[BUDGET] Skipping fallback model {candidate} "
                f"(projected {_format_usd(month_spent + candidate_est, 4)} > cap {_format_usd(cap_usd, 2)}).",
                file=sys.stderr,
            )
            break
        print(
            f"[vertex-adc:music] model={candidate} project={project} location={location}"
        )
        try:
            interaction = _run_interaction_with_background(
                client,
                {"model": candidate, "input": final_prompt},
                label="music",
                timeout_s=timeout_s,
            )
            if getattr(interaction, "output_audio", None) and getattr(
                interaction.output_audio, "data", None
            ):
                break
            raise RuntimeError(
                f"Model {candidate} returned no output_audio data "
                f"(status={getattr(interaction, 'status', None)})."
            )
        except Exception as exc:
            last_err = exc
            print(
                f"[vertex-adc:music] Warning: {candidate} failed ({sanitize_error(exc)})",
                file=sys.stderr,
            )
            interaction = None

    if interaction is None:
        raise RuntimeError(
            f"Vertex AI music generation failed across {models_to_try}: {sanitize_error(last_err)}"
        )

    output_audio = interaction.output_audio
    audio_bytes = _decode_media_data(output_audio.data)
    mime_type = getattr(output_audio, "mime_type", None)

    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(audio_bytes)
    actual_usd = estimate_music_cost_usd(used_model)
    interaction_id = getattr(interaction, "id", None) or None
    append_cost_ledger_entry(
        ledger_path=ledger_path,
        subcommand="music",
        model=used_model,
        resolution=None,
        duration_sec=None,
        estimated_usd=actual_usd,
        output_path=target,
        project=project,
        interaction_id=interaction_id,
    )
    print(
        f"[vertex-adc:music] Saved {target} ({target.stat().st_size} bytes, "
        f"model={used_model}, mime_type={mime_type}, interaction_id={interaction_id or 'n/a'})"
    )
    return target, used_model, mime_type


def _build_parser() -> argparse.ArgumentParser:
    """Build CLI parser with 'video', 'music', and 'budget' subcommands."""
    budget_common = argparse.ArgumentParser(add_help=False)
    budget_common.add_argument(
        "--ledger",
        default=str(DEFAULT_LEDGER_PATH),
        help=f"Path to media cost ledger JSON (default: {DEFAULT_LEDGER_PATH}).",
    )
    budget_common.add_argument(
        "--monthly-cap",
        type=float,
        default=None,
        help=(
            f"Override monthly budget cap in USD (default: env {ENV_MONTHLY_BUDGET_USD} "
            f"or ${DEFAULT_MONTHLY_CAP_USD:.2f})."
        ),
    )

    adc_common = argparse.ArgumentParser(add_help=False)
    adc_common.add_argument(
        "--project",
        default=DEFAULT_PROJECT,
        help=f"Google Cloud project ID for Vertex AI & ADC quota (default: {DEFAULT_PROJECT})",
    )
    adc_common.add_argument(
        "--location",
        default=DEFAULT_LOCATION,
        help=f"Vertex AI location (default: {DEFAULT_LOCATION})",
    )
    adc_common.add_argument(
        "--estimate-only",
        action="store_true",
        help="Print pre-flight cost estimate and remaining monthly budget without calling Vertex AI or writing ledger.",
    )
    adc_common.add_argument(
        "--force-over-budget",
        action="store_true",
        help="Allow execution even if projected monthly spend exceeds --monthly-cap.",
    )

    parser = argparse.ArgumentParser(
        description="ADC-native Vertex AI media runner for gemini-omni-1.2-flash and lyria-3-clip-preview."
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    vid = subparsers.add_parser(
        "video",
        parents=[adc_common, budget_common],
        help="Generate 3s-10s motion video via gemini-omni-1.2-flash (Vertex AI ADC).",
    )
    vid.add_argument("prompt", help="Motion and visual style prompt.")
    vid.add_argument("--first-frame", "-f", help="Local path or URI for starting frame.")
    vid.add_argument(
        "--last-frame",
        "-l",
        help="Local path or URI for ending frame (requires --first-frame; max 10s).",
    )
    vid.add_argument(
        "--image",
        "--image-reference",
        "--ref-image",
        "-i",
        action="append",
        dest="images",
        default=[],
        help="Repeatable reference image path or URI (up to 6).",
    )
    vid.add_argument(
        "--duration",
        default="3",
        help="Duration in seconds (3-10s for first+last interpolation, default: 3).",
    )
    vid.add_argument(
        "--resolution",
        "-res",
        default="360p",
        choices=VALID_RESOLUTIONS,
        help="Output resolution (default: 360p for fast look-dev drafts).",
    )
    vid.add_argument(
        "--aspect-ratio",
        default="16:9",
        choices=VALID_ASPECT_RATIOS,
        help="Output aspect ratio (default: 16:9).",
    )
    vid.add_argument(
        "--strip-audio",
        "-a",
        action="store_true",
        help="Strip audio stream from generated MP4 using ffmpeg.",
    )
    vid.add_argument(
        "--previous-interaction-id",
        default=None,
        help="Prior Vertex AI interaction ID for multi-turn conversational editing or upscaling.",
    )
    vid.add_argument(
        "--model",
        default=DEFAULT_VIDEO_MODEL,
        help=f"Vertex AI video model ID (default: {DEFAULT_VIDEO_MODEL}).",
    )
    vid.add_argument(
        "--out",
        "--output",
        "-o",
        default=None,
        dest="out",
        help="Output MP4 file path (required unless --estimate-only is set).",
    )
    vid.add_argument(
        "--timeout",
        type=int,
        default=600,
        help="HTTP timeout in seconds (default: 600).",
    )

    mus = subparsers.add_parser(
        "music",
        parents=[adc_common, budget_common],
        help="Generate BPM-locked audio track via lyria-3-clip-preview (Vertex AI ADC).",
    )
    mus.add_argument("prompt", help="Musical style, instrumentation, and BPM prompt.")
    mus.add_argument(
        "--model",
        default=DEFAULT_MUSIC_MODEL,
        help=f"Primary Lyria model ID (default: {DEFAULT_MUSIC_MODEL}).",
    )
    mus.add_argument(
        "--fallback-model",
        default=DEFAULT_MUSIC_FALLBACK_MODEL,
        help=f"Fallback Lyria model ID or 'none' (default: {DEFAULT_MUSIC_FALLBACK_MODEL}).",
    )
    mus.add_argument(
        "--bpm",
        type=float,
        default=None,
        help="Optional explicit BPM hint appended if missing from prompt.",
    )
    mus.add_argument(
        "--out",
        "--output",
        "-o",
        default=None,
        dest="out",
        help="Output audio file path (required unless --estimate-only is set).",
    )
    mus.add_argument(
        "--timeout",
        type=int,
        default=300,
        help="HTTP timeout in seconds (default: 300).",
    )

    bud = subparsers.add_parser(
        "budget",
        parents=[budget_common],
        help="Print current month spend total, remaining balance, and recent ledger entries.",
    )
    bud.add_argument(
        "--month",
        default=None,
        help="Calendar month YYYY-MM to inspect (default: current UTC month).",
    )
    bud.add_argument(
        "--limit",
        type=int,
        default=10,
        help="Number of recent ledger entries to display (default: 10).",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    """CLI entrypoint for vertex_media_adc.py.

    @purpose Dispatch 'video', 'music', and 'budget' subcommands under ADC and budget controls.
    """
    parser = _build_parser()
    args = parser.parse_args(argv)

    try:
        if args.command == "budget":
            print(
                format_budget_report(
                    ledger_path=args.ledger,
                    monthly_cap_usd=args.monthly_cap,
                    month=args.month,
                    limit=args.limit,
                )
            )
            return 0
        if args.command == "video":
            if not args.estimate_only and not args.out:
                parser.error("--out <mp4> is required unless --estimate-only is set.")
            generate_video_adc(
                prompt=args.prompt,
                out_path=args.out,
                model=args.model,
                first_frame=args.first_frame,
                last_frame=args.last_frame,
                ref_images=args.images,
                duration=args.duration,
                resolution=args.resolution,
                aspect_ratio=args.aspect_ratio,
                strip_audio=args.strip_audio,
                previous_interaction_id=args.previous_interaction_id,
                project=args.project,
                location=args.location,
                timeout_s=args.timeout,
                ledger_path=args.ledger,
                monthly_cap_usd=args.monthly_cap,
                force_over_budget=args.force_over_budget,
                estimate_only=args.estimate_only,
            )
            return 0
        if args.command == "music":
            if not args.estimate_only and not args.out:
                parser.error("--out <audio> is required unless --estimate-only is set.")
            generate_music_adc(
                prompt=args.prompt,
                out_path=args.out,
                model=args.model,
                fallback_model=args.fallback_model,
                bpm=args.bpm,
                project=args.project,
                location=args.location,
                timeout_s=args.timeout,
                ledger_path=args.ledger,
                monthly_cap_usd=args.monthly_cap,
                force_over_budget=args.force_over_budget,
                estimate_only=args.estimate_only,
            )
            return 0
    except Exception as exc:
        print(f"Error: {sanitize_error(exc)}", file=sys.stderr)
        return 1
    return 1


if __name__ == "__main__":
    sys.exit(main())
