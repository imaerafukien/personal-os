---
name: local-llm-hillclimb
description: >
  Scout, evaluate feasibility, download, noise-controlled hill-climb, qualify, and wire new open-weight LLMs
  for this Windows RTX 5060 Ti 16GB + Ryzen 7 5700X (32GB DDR4) llama.cpp rig and Pi coding agent.
  Use whenever the user brings a newly spotted open model (from X, Reddit, YouTube, Hugging Face) and asks
  "can I run this?", "is this worth downloading?", "how fast would it run at 128K?", or asks to benchmark,
  hill-climb, tune, or wire a local LLM into `llm` and Pi (`models.json`).
---

# Local LLM Scout & Hill-Climb Protocol (RTX 5060 Ti 16GB Windows Rig)

End-to-end workflow for turning a cool open model spotted on X / Reddit / YouTube into a verified, ceiling-calibrated, production-wired local server preset.

```mermaid
flowchart TD
    Spot["User spots new model\n(X / Reddit / YouTube / HF)"] --> S1["1. Scout & Feasibility Gate\n(Web + HF API + Exact VRAM/Ceiling Math)"]
    S1 --> Decide{"Beats current rig bar\n& fits memory budget?"}
    Decide -->|No| ReportSkip["Explain exact bottleneck\n& recommend alternative"]
    Decide -->|Yes + User OK| S2["2. Download & GGUF Audit\n(curl.exe -C -, inspect_gguf.py, THEORY.md)"]
    S2 --> S3["3. Windows Hill-Climb\n(win_bench.py + nvidia-smi + WDDM Shared check)"]
    S3 --> S4["4. C-A-C & Long-Context Gate\n(Greedy eq, 50%/90% 3-needle, warm cache)"]
    S4 --> S5["5. Wire Daily Ergonomics\n(start-*.ps1 + PowerShell llm + Pi models.json)"]
```

---

## 0. Pinned Rig Inventory & Current Reference Baselines

Do **not** trust spec sheets or re-guess hardware numbers unless hardware/drivers changed:

- **GPU**: NVIDIA GeForce RTX 5060 Ti 16 GB (16,311 MiB total; ~14.8–15.1 GiB desktop idle; **~14.5 GiB safe WDDM cap** before Windows silently spills into Shared GPU Memory over PCIe)
  - Measured D2D VRAM bandwidth: **373.4 GB/s** (83.3% of 448 GB/s GDDR7 spec)
  - Measured FP16 (FP32-acc) GEMM: **50.7 TFLOPS** (48.7 at 4096^3, 50.7 at 8192^3)
  - Measured PCIe 4.0 x8 H2D pinned: **14.1 GB/s**
- **CPU / Host RAM**: AMD Ryzen 7 5700X (8C/16T single-CCD Zen 3), 32 GB DDR4-3200 dual-channel
  - Measured host RAM read bandwidth: **39.0 GB/s** (**~9.5× slower than VRAM**)
- **Engine & Environment**:
  - `C:\AI\llama-b12532-bin-win-cuda-13.5-x64\llama-server.exe` (CUDA 13.5; check if newer llama.cpp release is needed for newly released architectures)
  - Power scheme: `AMD Ryzen High Performance` (AC desktop)
  - Canonical paths: models in `C:\AI\models\<slug>\`, experiments in `C:\AI\hillclimb-<slug>\`, launch scripts in `C:\AI\start-*.ps1`, PowerShell `llm` dispatcher in `C:\Users\marve\OneDrive\Documents\WindowsPowerShell\Microsoft.PowerShell_profile.ps1`, Pi config in `C:\Users\marve\.pi\agent\models.json` (port `9931`).

### Current Rig Bar (Beat or Complement These to Justify Downloading)

| Role | Model & Preset | Context / KV | c1 Decode (idle) | Code Decode | Cold Prefill (3.1K) | Long-Context Gate |
|---|---|---|---:|---:|---:|---|
| **128K Coding Speed Champ (`llm code`)** | `Qwen3.6-35B-A3B-UD-IQ4_XS` (MoE, MTP `k=2`, `-ot` late 9 layers) | 128K / `q4_0` *(lossy)* | **69.7 tok/s** | **76–78 tok/s** | 1,441 tok/s | 3/3 @ 58K (75 tok/s) & 110K (36.8 tok/s); warm turn-2 **0.56 s** |
| **128K Lossless-KV Champ (`llm code-q8`)** | `Qwen3.6-35B-A3B-UD-IQ4_XS` (MoE, no MTP, `-ot` late 8 layers) | 128K / `q8_0` | **61.3 tok/s** | 58–63 tok/s | **1,619 tok/s** | Bit-exact greedy; 3/3 @ 58K & 110K (31.7 tok/s) |
| **32K Max Agent IQ (`llm pi`)** | `Qwen3.8-27B-UD-Q4_K_XL` + `pi-lora-F16` (Dense, MTP `k=3`, `-ngl 50`) | 32K / `q8_0` | **11.1 tok/s** | 12–14 tok/s | 434 tok/s | Bit-exact greedy; 3/3 @ 15.4K & 28.4K |

---

## Stage 1: Scout & Feasibility Gate (Always First — Before Downloading!)

When the user brings a model name, link, or question ("can I run X?"):

1. **Research Architecture & Benchmarks (`search_web` + HF API)**:
   - Run `python <skill_dir>/scripts/hf_inspect.py <gguf_repo> [base_repo]` to pull **exact** GGUF file sizes (GiB) and `config.json` fields (`num_hidden_layers`, `num_key_value_heads`, `head_dim`, `num_experts`, `num_experts_per_tok`, `layer_types` / `full_attention_interval`, `max_position_embeddings`).
   - Check `harness-hub` / community LoRAs if the user uses Pi coding agent, and check SWE-bench Verified/Pro, LiveCodeBench, Terminal-Bench, and tool-calling reliability.
   - Verify whether `llama-server.exe` b12532 supports the model architecture (or if a newer llama.cpp release is required).
2. **Compute Exact VRAM & Bandwidth Ceilings First**:
   - **KV cache math**: `bytes_per_tok (f16) = n_full_attn_layers × 2 × n_kv_heads × head_dim × 2`. (`q8_0` ≈ 0.53× f16; `q4_0` ≈ 0.28× f16; add +1 KV layer if built-in MTP is enabled).
   - **Fixed GPU overheads**: `~0.50 GiB` compute buffer (`-ub 512`) + recurrent/SSM state (`~0.08–0.15 GiB`) + LoRA (if any) + MTP overhead (`~0.25 GiB`). Subtract `token_embd` (`~0.5–0.7 GiB`, stays on CPU).
   - **Hybrid Decode Ceiling**:
     - `t_step_min = B_gpu_active / 373.4 + B_cpu_active / 39.0`
     - **Dense CPU offload penalty**: reads 100% of offloaded layer weights every token (~25.6 ms/GB). Only practical for ~10–15 tok/s unless 100% in VRAM.
     - **MoE CPU expert offload advantage**: reads only `top_k / n_experts` of offloaded experts (e.g. `8/256 = 3.125%`), so offloading 8–12 expert layers costs only ~3–4 ms/tok while keeping 128K KV 100% in VRAM!
3. **Present GO / SKIP / TRADEOFF Decision Table & Ask Before Downloading**:
   - Show exact GGUF size, 128K/64K/32K KV footprint, realistic tok/s vs the Current Rig Bar, coding/agent quality delta, and free disk space on `C:`.
   - Confirm: (a) target quant, (b) target context length (`-c`), (c) whether lossy KV (`q4_0`) is acceptable if needed, and (d) that any running `llama-server.exe` (`llm stop`) can be stopped before benchmarking.

---

## Stage 2: Download & GGUF Checkpoint Audit

1. **Download cleanly with resume**:
   - Use `curl.exe -L -C - --fail --retry 5 -sS -o <dst> <url>` into `C:\AI\models\<slug>\`.
   - **Never run benchmarks concurrently with downloads** (violates idle-host rule).
2. **Inspect exact tensor sizes**:
   - Run `python <skill_dir>/scripts/inspect_gguf.py <path.gguf>` to see per-layer byte sizes (Unsloth Dynamic Quants often make late layers 20–35% larger!), `output.weight`, `token_embd.weight`, and MTP layer (`blk.N`) presence.
3. **Create experiment directory `C:\AI\hillclimb-<slug>\`**:
   - Copy `<skill_dir>/scripts/win_bench.py` into it, and write `THEORY.md` (exact ceilings) and `PLAN.md` (targets, constraints, log).

---

## Stage 3: Noise-Controlled Windows Hill-Climbing

Follow `C:\AI\inference-optimisation-skill\skills\inference-optimisation\SKILL.md` ground rules using Windows-native tooling:

- **VRAM & WDDM Watchdog**: Always monitor **both** `nvidia-smi` total VRAM (`<= 16,100 MiB`) **and** Windows WDDM per-process Shared GPU Memory (`\GPU Process Memory(pid_*)\Shared Usage`). A jump of `>= +64 MiB` in WDDM Shared signals **silent Windows Sysmem Fallback** over 14.1 GB/s PCIe, which cliffs decode and prefill!
- **One change per experiment**: Fixed 6-prompt panel (`temp=0.7`, `--reasoning-budget 0 --no-reasoning-preserve`, `cache_prompt: false`, server `usage` token counts) + cold unique-document prefill (`~3.1K` tokens).
- **Clean shutdown**: Never force-kill mid-batch; `win_bench.py` stops cleanly by exact PID.

### Measured Rig Playbooks (Proven on RTX 5060 Ti 16GB + Ryzen 7 5700X)

1. **Partial-Offload Sparse MoE (e.g. `Qwen3.6-35B-A3B`)**:
   - Prefer **`-ot` offloading the largest/late expert layers** (`blk.(N..last).ffn_(gate|up|down)_exps=CPU`) over `-ncmoe` (early layers) — saves 350–400 MiB VRAM (= +1 GPU layer) and speeds up startup.
   - Keep default **`-t 8` and default `--poll 50 --prio 0`**. (`--poll 100 --prio 2` and `-t 12` hurt MoE decode by starving CUDA submission on fast ~16 ms steps!)
   - Sweep MTP **`k = 0 (off), 1, 2`** with `--spec-draft-n-ubatch 64 -ctkd <kv> -ctvd <kv>`. Avoid `k >= 3` on partial-offload MoE (CPU routed-expert union grows ~`k+1`×).
   - Compare lossless `q8_0/q8_0` KV vs labelled lossy `q4_0/q4_0` KV (at 128K, `q4_0` frees ~700 MiB = +2 GPU expert layers).
2. **Partial-Offload Dense (e.g. `Qwen3.8-27B`)**:
   - Push `-ngl` up to the exact zero-WDDM-spill ceiling.
   - Enable built-in MTP (`--spec-type draft-mtp --spec-draft-n-max 3 --spec-draft-n-ubatch 64 -ctkd q8_0 -ctvd q8_0`) — amortizes dense CPU reads across ~2.6 accepted tokens (+55–70% decode!).
   - **Never shrink main `-ub 512` to `256`** (regresses cold prefill by -26%); shrink only `--spec-draft-n-ubatch 64`.
   - Use Zen 3 SMT **`-t 12 --poll 100 --prio 2`** (+15–20% on dense MTP's `M=4` batched CPU verify steps!).
3. **100%-VRAM Models**:
   - `-ngl 99 --fit off`, sweep MTP `k = 1..5`, test `-ub 1024`/`2048` for prefill (watch WDDM shared!), keep `q8_0` or `f16` KV if headroom allows.
4. **Known Windows Traps**:
   - `--mlock` fails non-admin (`rc=1`, Windows `VirtualLock` quota).
   - PowerShell 5.1 `Set-Content -Encoding UTF8` writes a UTF-8 BOM — always read configs with `utf-8-sig` in Python and write JSON for Node/Pi without BOM (`python json.dump`).
   - Check `--load-mode none` vs default `mmap` when CPU tensor overrides are active if startup/decode shows page-fault overhead.

---

## Stage 4: Interleaved C-A-C Confirmation & Qualification Gates

Before promoting any winner to `best-config.json`:

1. **Interleaved C-A-C**: Run `ctl-a → candidate(s) → ctl-b` back-to-back. Accept only if the candidate beats **both** neighbouring controls on its target metric without >3% regression on other metrics (or clearly label any trade-off).
2. **Stability & Quality Gates**:
   - **Greedy output equivalence (`temp=0.0`)**: Baseline vs winner on prose + code prompts (bit-exact required for lossless claims; any `q4_0` KV drift explicitly reported).
   - **Long-context 3-needle retrieval** at **~50% context** and **~90% context** (must find **3/3 exact codes**, zero OOM/crash, check decode tok/s at full context).
   - **Warm Turn-2 prefix cache**: Re-send the 50%-context doc with `cache_prompt: true` and verify `cached_n > 0` (~99% hit) and TTFT collapse (`< 1–2 s`).
3. **Clean Idle Verification**: Stop server, confirm zero `llama-server.exe` processes, verify `nvidia-smi` idle VRAM & temp, and confirm power scheme is untouched.

---

## Stage 5: Ship & Wire Into Daily Workflow

1. **Launch script**: Write `C:\AI\start-<model>.ps1` with duplicate port `9931` guard and `-Mode` param if offering both fast/lossy and lossless variants. Validate 0 PowerShell syntax errors via `[System.Management.Automation.Language.Parser]::ParseFile`.
2. **PowerShell `llm` dispatcher**: Add the new preset to `$presets` (using **hashtable splatting** `Params = @{ ... }`, never array splatting!) and `[ValidateSet(...)]` in `C:\Users\marve\OneDrive\Documents\WindowsPowerShell\Microsoft.PowerShell_profile.ps1`. Smoke-test launch.
3. **Pi coding agent**: Add the new model ID (matching `--alias`) and exact `contextWindow` to `C:\Users\marve\.pi\agent\models.json` (UTF-8 without BOM).
4. **Report**: Start with the metric table (baseline vs winner vs ceiling + measurement method), explain what drove gains and what was rejected, state what was not verified, and update the **Current Rig Bar** table in this skill if a new champion was crowned!
