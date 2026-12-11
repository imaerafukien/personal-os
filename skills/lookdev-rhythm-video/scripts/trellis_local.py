#!/usr/bin/env python3
"""Local stdlib-only ComfyUI TRELLIS.2 CLI runner for image-to-GLB mesh generation.

@purpose Convert Nano Banana concept art (PNG/JPG) into textured PBR .glb 3D meshes
  locally ($0.00) via a running ComfyUI HTTP API with visualbruno/ComfyUI-Trellis2.
@invariant Strictly Python stdlib only (no third-party pip packages required);
  Trellis2LoadModel defaults to modelname='visualbruno/TRELLIS.2-4B-FP8',
  backend='sdpa', and low_vram=True for 16GB VRAM GPUs (RTX 5060 Ti).
@sideEffects Uploads the input image to ComfyUI's input directory, submits and
  polls a prompt graph on ComfyUI (which may download HuggingFace weights into
  ComfyUI/models/ on first run), and copies the exported .glb to --out.
@whyNot Running raw TRELLIS.2 directly from this repo's Python would duplicate
  PyTorch/CUDA/CuMesh/nvdiffrast/o_voxel environments; delegating via HTTP to the
  already-configured ComfyUI Portable server keeps this runner dependency-free.
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
import shutil
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path
from typing import Any

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(line_buffering=True)

DEFAULT_SERVER = "http://127.0.0.1:8188"
DEFAULT_MODEL = "visualbruno/TRELLIS.2-4B-FP8"
DEFAULT_BACKEND = "sdpa"
DEFAULT_SEED = 42
DEFAULT_TIMEOUT_S = 1800
DEFAULT_POLL_INTERVAL_S = 10.0
DEFAULT_COMFY_OUTPUT_DIR = "D:/ai-3d/ComfyUI_windows_portable/ComfyUI/output"
DEFAULT_PIPELINE_TYPE = "1024_cascade"
DEFAULT_TEXTURE_SIZE = 2048
DEFAULT_TARGET_FACES = 500000

VALID_MODELS = (
    "visualbruno/TRELLIS.2-4B-FP8",
    "microsoft/TRELLIS.2-4B",
    "TencentARC/Pixal3D",
)
VALID_BACKENDS = ("sdpa", "flash_attn", "xformers", "flash_attn_3")
VALID_PIPELINE_TYPES = ("512", "1024", "1024_cascade", "1536_cascade")


def http_json(
    url: str,
    *,
    method: str = "GET",
    payload: dict[str, Any] | None = None,
    timeout: float = 30.0,
) -> dict[str, Any]:
    """Perform an HTTP request returning parsed JSON with descriptive error messages.

    @purpose Centralize ComfyUI JSON GET/POST calls and surface HTTP error payloads.
    @sideEffects Performs network I/O against the ComfyUI HTTP server.
    """
    data: bytes | None = None
    headers: dict[str, str] = {"Accept": "application/json"}
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        body = ""
        try:
            body = exc.read().decode("utf-8", errors="replace")
        except Exception:
            pass
        raise RuntimeError(f"HTTP {exc.code} from {url}: {body or exc.reason}") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Connection failed for {url}: {exc.reason}") from exc


def check_server_health(server: str) -> dict[str, Any]:
    """Query /system_stats to verify ComfyUI is reachable and report GPU VRAM.

    @purpose Fail fast with actionable diagnostics if ComfyUI is down or unreachable.
    """
    stats = http_json(f"{server}/system_stats", timeout=10.0)
    system = stats.get("system", {})
    devices = stats.get("devices", [])
    comfy_ver = system.get("comfyui_version", "unknown")
    torch_ver = system.get("pytorch_version", "unknown")
    print(f"[HEALTH] ComfyUI v{comfy_ver} | PyTorch {torch_ver} | Server: {server}")
    for dev in devices:
        name = dev.get("name", "unknown")
        vram_free_gb = dev.get("vram_free", 0) / (1024**3)
        vram_total_gb = dev.get("vram_total", 0) / (1024**3)
        print(
            f"[HEALTH] Device: {name} | VRAM free: {vram_free_gb:.2f} / {vram_total_gb:.2f} GB"
        )
    return stats


def upload_image(server: str, image_path: Path) -> str:
    """Upload a local PNG/JPG image via multipart POST /upload/image.

    @purpose Place the local concept art into ComfyUI's input directory so
      LoadImage can reference it by filename.
    @sideEffects Writes the uploaded image into ComfyUI's input/ folder.
    """
    if not image_path.is_file():
        raise FileNotFoundError(f"Input image not found: {image_path}")

    boundary = f"----TrellisLocalBoundary{uuid.uuid4().hex}"
    mime_type, _ = mimetypes.guess_type(str(image_path))
    if not mime_type:
        mime_type = "application/octet-stream"

    file_bytes = image_path.read_bytes()
    parts: list[bytes] = []

    # Form field: overwrite=true
    parts.append(f"--{boundary}\r\n".encode("utf-8"))
    parts.append(b'Content-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n')

    # Form field: type=input
    parts.append(f"--{boundary}\r\n".encode("utf-8"))
    parts.append(b'Content-Disposition: form-data; name="type"\r\n\r\ninput\r\n')

    # Form field: image=@<filename>
    safe_name = image_path.name.replace('"', "_")
    parts.append(f"--{boundary}\r\n".encode("utf-8"))
    parts.append(
        f'Content-Disposition: form-data; name="image"; filename="{safe_name}"\r\n'
        f"Content-Type: {mime_type}\r\n\r\n".encode("utf-8")
    )
    parts.append(file_bytes)
    parts.append(f"\r\n--{boundary}--\r\n".encode("utf-8"))

    body = b"".join(parts)
    req = urllib.request.Request(
        f"{server}/upload/image",
        data=body,
        headers={
            "Content-Type": f"multipart/form-data; boundary={boundary}",
            "Content-Length": str(len(body)),
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=60.0) as resp:
            result = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Image upload failed ({exc.code}): {err_body}") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Image upload connection error: {exc.reason}") from exc

    name = result.get("name", "")
    subfolder = result.get("subfolder", "")
    if not name:
        raise RuntimeError(f"Unexpected /upload/image response: {result}")
    uploaded_ref = f"{subfolder}/{name}" if subfolder else name
    print(f"[UPLOAD] Uploaded {image_path.name} ({len(file_bytes):,} bytes) -> {uploaded_ref}")
    return uploaded_ref


def build_workflow(
    *,
    image_name: str,
    out_prefix: str,
    model: str = DEFAULT_MODEL,
    backend: str = DEFAULT_BACKEND,
    seed: int = DEFAULT_SEED,
    pipeline_type: str = DEFAULT_PIPELINE_TYPE,
    texture_size: int = DEFAULT_TEXTURE_SIZE,
    target_faces: int = DEFAULT_TARGET_FACES,
    remove_background: bool = True,
) -> dict[str, Any]:
    """Construct the ComfyUI API prompt graph for TRELLIS.2 textured GLB export.

    @purpose Assemble the validated 6-node ComfyUI prompt graph matching
      /object_info and ComfyUI-Trellis2/nodes.py contracts.
    @invariant Sets low_vram=True, conv_backend='flex_gemm', and
      sparse_backend='flash_attn' (which safely falls back to PyTorch SDPA when
      flash_attn is absent on Windows) so 16GB VRAM RTX 5060 Ti executes cleanly.
    """
    if remove_background:
        loader_node: dict[str, Any] = {
            "class_type": "LoadImage",
            "inputs": {"image": image_name},
        }
        loader_image_slot = ["1", 0]
    else:
        # Preserve original RGBA alpha channel when background removal is skipped.
        loader_node = {
            "class_type": "Trellis2LoadImageWithTransparency",
            "inputs": {"image": image_name},
        }
        loader_image_slot = ["1", 2]

    return {
        "1": loader_node,
        "2": {
            "class_type": "Trellis2PreProcessImage",
            "inputs": {
                "image": loader_image_slot,
                "padding": 10,
                "remove_background": remove_background,
                "max_size": 1024,
            },
        },
        "3": {
            "class_type": "Trellis2LoadModel",
            "inputs": {
                "modelname": model,
                "backend": backend,
                "device": "cuda",
                "low_vram": True,
                "keep_models_loaded": True,
                "conv_backend": "flex_gemm",
                "sparse_backend": "flash_attn",
                "use_reconviagen": False,
                "pixal3d_multiview": False,
            },
        },
        "4": {
            "class_type": "Trellis2MeshWithVoxelGenerator",
            "inputs": {
                "pipeline": ["3", 0],
                "image": ["2", 0],
                "seed": int(seed),
                "pipeline_type": pipeline_type,
                "sparse_structure_steps": 12,
                "shape_steps": 12,
                "texture_steps": 12,
                "max_num_tokens": 49152,
                "max_views": 4,
                "sparse_structure_resolution": 32,
                "generate_texture_slat": True,
                "use_tiled_decoder": True,
                "sampler": "euler",
                "fill_holes": True,
                "hole_iterations": 1,
                "hole_fill_algorithm": "flood_fill",
                "keep_only_shell": True,
            },
        },
        "5": {
            "class_type": "Trellis2PostProcessAndUnWrapAndRasterizer",
            "inputs": {
                "mesh": ["4", 0],
                "bvh": ["4", 1],
                "mesh_cluster_threshold_cone_half_angle_rad": 60.0,
                "mesh_cluster_refine_iterations": 0,
                "mesh_cluster_global_iterations": 1,
                "mesh_cluster_smooth_strength": 1,
                "texture_size": int(texture_size),
                "remesh": True,
                "remesh_band": 1.0,
                "remesh_project": 0.0,
                "target_face_num": int(target_faces),
                "simplify_method": "Cumesh",
                "fill_holes": True,
                "texture_alpha_mode": "OPAQUE",
                "dual_contouring_resolution": "1024",
                "double_side_material": False,
                "remove_floaters": True,
                "bake_on_vertices": False,
                "use_custom_normals": False,
                "remove_inner_faces": True,
                "inpainting": "telea",
                "reorient_vertices": "90 degrees",
            },
        },
        "6": {
            "class_type": "Trellis2ExportMesh",
            "inputs": {
                "trimesh": ["5", 0],
                "filename_prefix": out_prefix,
                "file_format": "glb",
            },
        },
    }


def submit_prompt(server: str, workflow: dict[str, Any], client_id: str) -> str:
    """Submit a workflow prompt graph to POST /prompt and return prompt_id.

    @purpose Queue the TRELLIS.2 job and surface schema/node validation errors immediately.
    @sideEffects Enqueues a prompt execution job on the ComfyUI server.
    """
    resp = http_json(
        f"{server}/prompt",
        method="POST",
        payload={"prompt": workflow, "client_id": client_id},
        timeout=30.0,
    )
    node_errors = resp.get("node_errors")
    if node_errors:
        raise RuntimeError(
            f"ComfyUI rejected prompt with node_errors: {json.dumps(node_errors, indent=2)}"
        )
    prompt_id = resp.get("prompt_id")
    if not prompt_id:
        raise RuntimeError(f"ComfyUI /prompt did not return prompt_id: {resp}")
    number = resp.get("number", "?")
    print(f"[PROMPT] Queued prompt_id={prompt_id} (queue_number={number})")
    return str(prompt_id)


def _format_execution_error(status: dict[str, Any]) -> str:
    """Extract a concise error message from ComfyUI history status messages.

    @purpose Surface node type and traceback summary on ComfyUI execution failure.
    """
    messages = status.get("messages", [])
    for msg_entry in messages:
        if isinstance(msg_entry, list) and len(msg_entry) >= 2:
            kind, data = msg_entry[0], msg_entry[1]
            if kind == "execution_error" and isinstance(data, dict):
                node_type = data.get("node_type", "unknown")
                node_id = data.get("node_id", "?")
                exc_msg = data.get("exception_message", "")
                exc_type = data.get("exception_type", "")
                return f"Node {node_id} ({node_type}) raised {exc_type}: {exc_msg}".strip()
    return json.dumps(status)


def poll_until_complete(
    server: str,
    prompt_id: str,
    *,
    timeout_s: float,
    poll_interval_s: float = DEFAULT_POLL_INTERVAL_S,
) -> dict[str, Any]:
    """Poll /history/<prompt_id> and /queue every 10s until completion or timeout.

    @purpose Provide live queue/execution progress and return the prompt's history record.
    """
    start = time.monotonic()
    last_log = -poll_interval_s

    while True:
        elapsed = time.monotonic() - start
        history_all = http_json(f"{server}/history/{prompt_id}", timeout=15.0)
        entry = history_all.get(prompt_id)
        if isinstance(entry, dict):
            status = entry.get("status", {})
            status_str = status.get("status_str", "")
            completed = bool(status.get("completed", False))
            if status_str == "error":
                raise RuntimeError(
                    f"ComfyUI execution failed after {elapsed:.1f}s: {_format_execution_error(status)}"
                )
            if completed or entry.get("outputs"):
                print(f"[DONE] Prompt {prompt_id} completed in {elapsed:.1f}s")
                return entry

        if elapsed >= timeout_s:
            raise TimeoutError(
                f"Timed out after {timeout_s:.0f}s waiting for prompt {prompt_id}"
            )

        if elapsed - last_log >= poll_interval_s - 0.1:
            last_log = elapsed
            state_desc = "waiting"
            try:
                q = http_json(f"{server}/queue", timeout=10.0)
                running = q.get("queue_running", [])
                pending = q.get("queue_pending", [])
                if any(len(item) > 1 and item[1] == prompt_id for item in running):
                    state_desc = "RUNNING (downloading weights or generating mesh/textures)"
                else:
                    pending_idx = next(
                        (
                            idx + 1
                            for idx, item in enumerate(pending)
                            if len(item) > 1 and item[1] == prompt_id
                        ),
                        None,
                    )
                    if pending_idx is not None:
                        state_desc = f"PENDING (position {pending_idx}/{len(pending)})"
                    else:
                        state_desc = (
                            f"active (running={len(running)}, pending={len(pending)})"
                        )
            except Exception as exc:
                state_desc = f"queue poll error: {exc}"
            print(f"[PROGRESS] {elapsed:6.1f}s / {timeout_s:.0f}s | {state_desc}")

        sleep_for = min(poll_interval_s, max(0.5, timeout_s - (time.monotonic() - start)))
        time.sleep(sleep_for)


def locate_and_copy_glb(
    server: str,
    history_entry: dict[str, Any],
    *,
    comfy_output_dir: Path,
    out_path: Path,
    started_epoch: float,
    out_prefix: str,
) -> Path:
    """Locate the exported .glb in ComfyUI/output/ and copy it to --out.

    @purpose Resolve the generated .glb via history UI metadata (with directory scan
      and HTTP /view fallbacks) and atomically copy it to the caller's target path.
    @sideEffects Creates parent directories for --out and copies the .glb file.
    """
    outputs = history_entry.get("outputs", {})
    ui_records: list[dict[str, Any]] = []
    for node_out in outputs.values():
        if isinstance(node_out, dict):
            for rec in node_out.get("3d", []):
                if isinstance(rec, dict) and rec.get("filename"):
                    ui_records.append(rec)

    out_path.parent.mkdir(parents=True, exist_ok=True)

    for rec in ui_records:
        filename = str(rec["filename"])
        subfolder = str(rec.get("subfolder", "") or "")
        rec_type = str(rec.get("type", "output") or "output")
        candidate = (
            comfy_output_dir / subfolder / filename
            if subfolder
            else comfy_output_dir / filename
        )
        if candidate.is_file():
            shutil.copy2(candidate, out_path)
            print(f"[OUTPUT] Copied {candidate} -> {out_path}")
            return out_path

        # Fallback: download via ComfyUI /view endpoint if output dir is remote
        params = urllib.parse.urlencode(
            {"filename": filename, "subfolder": subfolder, "type": rec_type}
        )
        view_url = f"{server}/view?{params}"
        try:
            with urllib.request.urlopen(view_url, timeout=60.0) as resp:
                out_path.write_bytes(resp.read())
            print(f"[OUTPUT] Downloaded {view_url} -> {out_path}")
            return out_path
        except Exception:
            pass

    # Fallback: scan comfy_output_dir for newest .glb created after submission
    prefix_leaf = Path(out_prefix).name
    candidates = [
        p
        for p in comfy_output_dir.rglob("*.glb")
        if p.stat().st_mtime >= started_epoch - 5.0
    ]
    matching = [p for p in candidates if prefix_leaf in p.name] or candidates
    if matching:
        newest = max(matching, key=lambda p: p.stat().st_mtime)
        shutil.copy2(newest, out_path)
        print(f"[OUTPUT] Copied newest match {newest} -> {out_path}")
        return out_path

    raise FileNotFoundError(
        f"Could not locate exported .glb in {comfy_output_dir} (history ui={ui_records})"
    )


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    """Parse CLI arguments for trellis_local.py.

    @purpose Define the CLI interface for local ComfyUI TRELLIS.2 execution.
    """
    parser = argparse.ArgumentParser(
        description="Turn Nano Banana concept art (PNG/JPG) into a textured .glb mesh locally via ComfyUI TRELLIS.2."
    )
    parser.add_argument(
        "--image",
        required=True,
        help="Path to input concept art PNG/JPG.",
    )
    parser.add_argument(
        "--out",
        required=True,
        help="Destination path for the exported .glb mesh.",
    )
    parser.add_argument(
        "--model",
        default=DEFAULT_MODEL,
        choices=VALID_MODELS,
        help=f"TRELLIS.2 model checkpoint (default: {DEFAULT_MODEL}).",
    )
    parser.add_argument(
        "--backend",
        default=DEFAULT_BACKEND,
        choices=VALID_BACKENDS,
        help=f"Attention backend for Trellis2LoadModel (default: {DEFAULT_BACKEND}).",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=DEFAULT_SEED,
        help=f"Deterministic generation seed (default: {DEFAULT_SEED}).",
    )
    parser.add_argument(
        "--server",
        default=DEFAULT_SERVER,
        help=f"ComfyUI server base URL (default: {DEFAULT_SERVER}).",
    )
    parser.add_argument(
        "--timeout",
        type=float,
        default=DEFAULT_TIMEOUT_S,
        help=f"Max seconds to wait for generation / model download (default: {DEFAULT_TIMEOUT_S}).",
    )
    parser.add_argument(
        "--comfy-output-dir",
        default=DEFAULT_COMFY_OUTPUT_DIR,
        help=f"Local ComfyUI output directory (default: {DEFAULT_COMFY_OUTPUT_DIR}).",
    )
    parser.add_argument(
        "--pipeline-type",
        default=DEFAULT_PIPELINE_TYPE,
        choices=VALID_PIPELINE_TYPES,
        help=f"TRELLIS.2 voxel pipeline resolution (default: {DEFAULT_PIPELINE_TYPE}).",
    )
    parser.add_argument(
        "--texture-size",
        type=int,
        default=DEFAULT_TEXTURE_SIZE,
        help=f"Baked PBR texture size in pixels (default: {DEFAULT_TEXTURE_SIZE}).",
    )
    parser.add_argument(
        "--target-faces",
        type=int,
        default=DEFAULT_TARGET_FACES,
        help=f"Target face count for mesh simplification (default: {DEFAULT_TARGET_FACES}).",
    )
    parser.add_argument(
        "--no-remove-bg",
        action="store_true",
        help="Skip rembg background removal (use only for RGBA PNGs with existing alpha).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Print the ComfyUI workflow prompt JSON without uploading or running.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    """Run the TRELLIS.2 local ComfyUI image-to-GLB workflow.

    @purpose Coordinate health check, image upload, prompt submission, polling, and .glb copy.
    """
    args = parse_args(argv)
    server = args.server.rstrip("/")
    image_path = Path(args.image)
    out_path = Path(args.out)
    out_prefix = f"trellis_local/{out_path.stem}"

    if args.dry_run:
        workflow = build_workflow(
            image_name=image_path.name,
            out_prefix=out_prefix,
            model=args.model,
            backend=args.backend,
            seed=args.seed,
            pipeline_type=args.pipeline_type,
            texture_size=args.texture_size,
            target_faces=args.target_faces,
            remove_background=not args.no_remove_bg,
        )
        print(json.dumps(workflow, indent=2))
        return 0

    check_server_health(server)
    uploaded_name = upload_image(server, image_path)
    workflow = build_workflow(
        image_name=uploaded_name,
        out_prefix=out_prefix,
        model=args.model,
        backend=args.backend,
        seed=args.seed,
        pipeline_type=args.pipeline_type,
        texture_size=args.texture_size,
        target_faces=args.target_faces,
        remove_background=not args.no_remove_bg,
    )

    started_epoch = time.time()
    client_id = f"trellis-local-{uuid.uuid4().hex[:12]}"
    prompt_id = submit_prompt(server, workflow, client_id)
    history_entry = poll_until_complete(
        server,
        prompt_id,
        timeout_s=args.timeout,
        poll_interval_s=DEFAULT_POLL_INTERVAL_S,
    )
    final_path = locate_and_copy_glb(
        server,
        history_entry,
        comfy_output_dir=Path(args.comfy_output_dir),
        out_path=out_path,
        started_epoch=started_epoch,
        out_prefix=out_prefix,
    )
    size_mb = final_path.stat().st_size / (1024 * 1024)
    print(f"[SUCCESS] Wrote {final_path} ({size_mb:.2f} MB) | Cost: $0.00 (local)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
