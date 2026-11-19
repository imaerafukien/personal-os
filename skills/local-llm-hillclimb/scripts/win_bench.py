#!/usr/bin/env python3
"""Windows-native hill-climb harness for llama-server.exe with nvidia-smi VRAM watchdog
and WDDM Shared GPU Memory spill detection. Adapted from inference-optimisation/scripts/bench.py.

Usage:
  python win_bench.py run configs/00-baseline.json [--reps 6] [--max-tokens 256] [--long N] [--skip-prefill]
  python win_bench.py show [ledger.jsonl]
"""
import json, os, random, re, statistics, string, subprocess, sys, threading, time, urllib.request

WORKDIR = os.path.dirname(os.path.abspath(__file__))
PROMPTS = [
    "Write a Python implementation of an LRU cache with O(1) get and put, with docstrings and tests.",
    "Explain, step by step, how TCP congestion control works, including slow start and fast recovery.",
    "Write a short story (about 600 words) about a lighthouse keeper who finds a message in a bottle.",
    "Compare B-trees and LSM-trees for a write-heavy database workload. Use a table and give a recommendation.",
    "Write a bash script that backs up a directory to a timestamped tar.gz and keeps only the last 7 backups.",
    "Summarise the causes and consequences of the 1929 stock market crash in five paragraphs.",
]
WORDS = ("river stone paper cloud engine garden silver market winter orange signal harbor violet "
         "candle forest mirror thunder copper meadow lantern").split()


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def query_gpu():
    """Return dict with vram_used_mib, vram_total_mib, vram_free_mib, gpu_util, temp_c, clk_gr, clk_mem, power_w."""
    out = subprocess.check_output(
        ["nvidia-smi",
         "--query-gpu=memory.used,memory.total,memory.free,utilization.gpu,temperature.gpu,clocks.current.graphics,clocks.current.memory,power.draw",
         "--format=csv,noheader,nounits"],
        text=True, timeout=15
    ).strip().splitlines()[0]
    parts = [p.strip() for p in out.split(",")]
    return {
        "vram_used_mib": int(float(parts[0])),
        "vram_total_mib": int(float(parts[1])),
        "vram_free_mib": int(float(parts[2])),
        "gpu_util": int(float(parts[3])),
        "temp_c": int(float(parts[4])),
        "clk_gr_mhz": int(float(parts[5])),
        "clk_mem_mhz": int(float(parts[6])),
        "power_w": float(parts[7]),
    }


def query_pid_gpu_mem_mib(pid):
    """Query Windows WDDM per-process Dedicated and Shared GPU memory (MiB) via perf counters."""
    try:
        ps = (
            f"$d=(Get-Counter '\\GPU Process Memory(pid_{pid}_*)\\Dedicated Usage' -EA SilentlyContinue).CounterSamples | Measure-Object CookedValue -Sum; "
            f"$s=(Get-Counter '\\GPU Process Memory(pid_{pid}_*)\\Shared Usage' -EA SilentlyContinue).CounterSamples | Measure-Object CookedValue -Sum; "
            f"Write-Output \"$([math]::Round($d.Sum/1MB,1)),$([math]::Round($s.Sum/1MB,1))\""
        )
        out = subprocess.check_output(["powershell", "-NoProfile", "-Command", ps], text=True, timeout=15).strip()
        if "," in out:
            d, s = out.split(",", 1)
            return float(d or 0), float(s or 0)
    except Exception:
        pass
    return None, None


def get_power_scheme():
    try:
        return subprocess.check_output(["powercfg", "/getactivescheme"], text=True, timeout=10).strip()
    except Exception:
        return "unknown"


class Server:
    def __init__(self, cfg):
        self.cfg = cfg
        self.base = cfg.get("base_url", "http://127.0.0.1:9931").rstrip("/")

    def get(self, path, timeout=5):
        with urllib.request.urlopen(self.base + path, timeout=timeout) as r:
            return json.loads(r.read() or b"{}")

    def healthy(self):
        try:
            d = self.get("/health", timeout=3)
            if d.get("status") == "ok":
                return True
        except Exception:
            pass
        try:
            return bool(self.get("/v1/models", timeout=3).get("data"))
        except Exception:
            return False

    def chat(self, prompt, max_tokens, temperature=None, timeout=1800):
        body = {
            "model": self.cfg["model"],
            "messages": [{"role": "user", "content": prompt}],
            "max_tokens": max_tokens,
            "stream": True,
            "stream_options": {"include_usage": True},
            "temperature": self.cfg.get("temperature", 0.7) if temperature is None else temperature,
            "cache_prompt": False,
        }
        body.update(self.cfg.get("extra_body", {}))
        req = urllib.request.Request(
            self.base + "/v1/chat/completions",
            data=json.dumps(body).encode(),
            headers={"Content-Type": "application/json"},
        )
        t0 = time.monotonic()
        t_first = None
        text = []
        usage = {}
        timings = {}
        with urllib.request.urlopen(req, timeout=timeout) as r:
            for raw in r:
                line = raw.decode("utf-8", "replace").strip()
                if not line.startswith("data:"):
                    continue
                data = line[5:].strip()
                if data == "[DONE]":
                    break
                ev = json.loads(data)
                if ev.get("usage"):
                    usage = ev["usage"]
                if ev.get("timings"):
                    timings = ev["timings"]
                for ch in ev.get("choices") or []:
                    d = ch.get("delta") or {}
                    piece = (d.get("content") or "") + (d.get("reasoning_content") or d.get("reasoning") or "")
                    if piece:
                        if t_first is None:
                            t_first = time.monotonic()
                        text.append(piece)
        t_end = time.monotonic()
        ct, pt = usage.get("completion_tokens"), usage.get("prompt_tokens")
        if t_first is None:
            t_first = t_end
        decode = (ct - 1) / (t_end - t_first) if ct and ct > 1 and t_end > t_first else None
        return {
            "ttft": t_first - t0,
            "decode": decode,
            "completion_tokens": ct,
            "prompt_tokens": pt,
            "wall": t_end - t0,
            "text": "".join(text),
            "timings": timings,
        }


def looping(text, n=8, thresh=0.5):
    w = text.split()
    grams = [tuple(w[i:i + n]) for i in range(max(0, len(w) - n))]
    return len(grams) > 50 and 1 - len(set(grams)) / len(grams) > thresh


def document(tokens, seed, needles=3):
    rng = random.Random(seed)
    n_words = int(tokens / 1.45)
    words = [rng.choice(WORDS) for _ in range(n_words)]
    codes = ["".join(rng.choices(string.ascii_uppercase + string.digits, k=8)) for _ in range(needles)]
    for i, c in enumerate(codes):
        pos = int(n_words * (i + 1) / (needles + 1))
        words.insert(pos, f". The secret code number {i + 1} is {c}. ")
    head = f"[doc {seed}-{time.time_ns()}] "
    q = "\n\nList every secret code number and its value that appears in the document above. Answer only with the codes."
    return head + " ".join(words) + q, codes


class VramWatch(threading.Thread):
    def __init__(self, cap_mib, interval_s, on_trip):
        super().__init__(daemon=True)
        self.cap_mib = cap_mib
        self.interval_s = interval_s
        self.on_trip = on_trip
        self.peak_vram_mib = 0
        self.peak_temp_c = 0
        self.max_util = 0
        self.samples = 0
        self.tripped = False
        self.stop_ev = threading.Event()

    def run(self):
        while not self.stop_ev.wait(self.interval_s):
            try:
                g = query_gpu()
            except Exception:
                continue
            self.samples += 1
            self.peak_vram_mib = max(self.peak_vram_mib, g["vram_used_mib"])
            self.peak_temp_c = max(self.peak_temp_c, g["temp_c"])
            self.max_util = max(self.max_util, g["gpu_util"])
            if g["vram_used_mib"] > self.cap_mib and not self.tripped:
                self.tripped = True
                log(f"VRAM CAP EXCEEDED: {g['vram_used_mib']} MiB > {self.cap_mib} MiB")
                self.on_trip()


def parse_server_log(log_path):
    info = {}
    try:
        txt = open(log_path, encoding="utf-8", errors="replace").read()
    except Exception:
        return info
    m = re.search(r"CUDA0 \(.*?\)\s*\|\s*(\d+)\s*=\s*(\d+)\s*\+\s*\(\s*(\d+)\s*=\s*(\d+)\s*\+\s*(\d+)\s*\+\s*(\d+)\)", txt)
    if m:
        info["cuda0_self_mib"] = int(m.group(3))
        info["cuda0_model_mib"] = int(m.group(4))
        info["cuda0_ctx_mib"] = int(m.group(5))
        info["cuda0_compute_mib"] = int(m.group(6))
    m2 = re.search(r"Host\s*\|\s*(\d+)\s*=\s*(\d+)\s*\+\s*(\d+)\s*\+\s*(\d+)", txt)
    if m2:
        info["host_self_mib"] = int(m2.group(1))
        info["host_model_mib"] = int(m2.group(2))
        info["host_ctx_mib"] = int(m2.group(3))
        info["host_compute_mib"] = int(m2.group(4))
    m3 = re.search(r"splits = (\d+) / (\d+)", txt)
    if m3:
        info["splits_pp"] = int(m3.group(1))
        info["splits_tg"] = int(m3.group(2))
    m4 = re.search(r"offloaded (\d+)/(\d+) layers to GPU", txt)
    if m4:
        info["offloaded"] = f"{m4.group(1)}/{m4.group(2)}"
    return info


def stop_proc_cleanly(proc):
    if proc is None:
        return
    try:
        if proc.poll() is None:
            # Wait briefly for any in-flight work to drain before graceful terminate
            time.sleep(1.0)
            proc.terminate()
            try:
                proc.wait(timeout=15)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=10)
    except Exception:
        pass


def run(cfg_path, reps=6, max_tokens=256, long_ctx=None, skip_prefill=False, keep_alive=False):
    cfg = json.load(open(cfg_path, encoding="utf-8-sig"))
    srv = Server(cfg)
    flags = []
    res = {
        "name": cfg["name"],
        "time": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "config": os.path.basename(cfg_path),
        "reps": reps,
        "max_tokens": max_tokens,
    }

    pre_gpu = query_gpu()
    res["pre_vram_mib"] = pre_gpu["vram_used_mib"]
    res["pre_temp_c"] = pre_gpu["temp_c"]
    res["power_scheme"] = get_power_scheme()

    if pre_gpu["gpu_util"] > 20:
        log(f"WARNING: GPU not idle before run (util={pre_gpu['gpu_util']}%)")
        flags.append("GPU_BUSY_START")

    log_path = os.path.join(WORKDIR, "logs", f"{cfg['name']}_{int(time.time())}.log")
    proc = None
    log_f = None

    def on_trip():
        stop_proc_cleanly(proc)

    cap_mib = int(cfg.get("vram_cap_mib", 15600))
    watch = VramWatch(cap_mib, cfg.get("watch_interval_s", 2.0), on_trip)

    try:
        if cfg.get("launch"):
            cmd = cfg["launch"]
            log("Launching:", " ".join(cmd))
            log_f = open(log_path, "w", encoding="utf-8", errors="replace")
            t0 = time.monotonic()
            proc = subprocess.Popen(cmd, stdout=log_f, stderr=subprocess.STDOUT)
            watch.start()
            deadline = t0 + cfg.get("health_timeout_s", 300)
            while not srv.healthy():
                if proc.poll() is not None:
                    res.update(ok=False, error=f"server exited rc={proc.returncode}")
                    flags.append("CRASH")
                    return finish(res, flags, watch, proc, log_f, log_path, keep_alive=False)
                if time.monotonic() > deadline or watch.tripped:
                    res.update(ok=False, error="server did not become healthy")
                    flags.append("HEALTH_TIMEOUT")
                    return finish(res, flags, watch, proc, log_f, log_path, keep_alive=False)
                time.sleep(0.5)
            res["startup_s"] = round(time.monotonic() - t0, 1)
            log(f"Healthy after {res['startup_s']}s (PID {proc.pid})")
        else:
            if not srv.healthy():
                sys.exit("Server not reachable and no launch command given")
            watch.start()

        # Check WDDM dedicated vs shared GPU memory immediately after load
        if proc is not None:
            ded, shd = query_pid_gpu_mem_mib(proc.pid)
            res["wddm_dedicated_mib"] = ded
            res["wddm_shared_mib"] = shd
            log(f"WDDM PID {proc.pid}: dedicated={ded} MiB, shared={shd} MiB")
            if shd is not None and shd > 1024:
                flags.append("WDDM_SHARED_SPILL")

        # Warm-up (not measured)
        srv.chat("Say hello.", 16, temperature=0.0)
        r = srv.chat("Reply with the single word: ready", 8, temperature=0.0)
        res["ttft_short_ms"] = round(r["ttft"] * 1000, 1)
        log(f"Short TTFT: {res['ttft_short_ms']} ms | reply={r['text'].strip()!r}")

        # Decode panel (fixed 6 prompts)
        c1 = []
        srv_tps = []
        draft_n_tot = 0
        draft_acc_tot = 0
        for i in range(reps):
            # Unique prefix to prevent any accidental slot cache reuse
            prompt = f"[run-{i}-{time.time_ns()}] " + PROMPTS[i % len(PROMPTS)]
            r = srv.chat(prompt, max_tokens)
            if r["decode"]:
                c1.append(round(r["decode"], 2))
            t = r.get("timings") or {}
            if t.get("predicted_per_second"):
                srv_tps.append(round(t["predicted_per_second"], 2))
            if t.get("draft_n"):
                draft_n_tot += t["draft_n"]
                draft_acc_tot += t.get("draft_n_accepted", 0)
            if looping(r["text"]):
                flags.append("LOOP")
            if not r["completion_tokens"] or r["completion_tokens"] < 8:
                flags.append("SHORT_OUT")
            log(f"  rep {i+1}/{reps}: decode={r['decode'] and round(r['decode'],2)} tok/s "
                f"(srv={t.get('predicted_per_second') and round(t['predicted_per_second'],2)}) "
                f"toks={r['completion_tokens']} ttft={round(r['ttft']*1000,0)}ms")

        res["c1_decode"] = round(statistics.median(c1), 2) if c1 else None
        res["c1_all"] = c1
        if srv_tps:
            res["c1_srv_median"] = round(statistics.median(srv_tps), 2)
        if draft_n_tot > 0:
            res["draft_n"] = draft_n_tot
            res["draft_accepted"] = draft_acc_tot
            res["draft_accept_rate"] = round(draft_acc_tot / draft_n_tot, 3)
        log(f"c1 median: {res['c1_decode']} tok/s | all={c1}")

        # Cold unique-prompt prefill
        if not skip_prefill:
            for L in cfg.get("prefill_lengths", [4096]):
                prompt, _ = document(L, seed=L)
                r = srv.chat(prompt, 1, temperature=0.0)
                t = r.get("timings") or {}
                res[f"prefill_{L}"] = round(r["prompt_tokens"] / r["ttft"], 1) if r["prompt_tokens"] and r["ttft"] > 0 else None
                res[f"prefill_{L}_tokens"] = r["prompt_tokens"]
                if t.get("prompt_per_second"):
                    res[f"prefill_{L}_srv"] = round(t["prompt_per_second"], 1)
                log(f"prefill ~{L}: {res[f'prefill_{L}']} tok/s (srv={res.get(f'prefill_{L}_srv')}) over {r['prompt_tokens']} toks (ttft={r['ttft']:.2f}s)")

        # Long-context needle retrieval
        if long_ctx:
            prompt, codes = document(long_ctx, seed=7)
            r = srv.chat(prompt, 256, temperature=0.0)
            found = sum(c in r["text"] for c in codes)
            res["long"] = {
                "prompt_tokens": r["prompt_tokens"],
                "ttft_s": round(r["ttft"], 2),
                "prefill": round(r["prompt_tokens"] / r["ttft"], 1) if r["prompt_tokens"] and r["ttft"] > 0 else None,
                "decode": round(r["decode"], 2) if r["decode"] else None,
                "retrieval": f"{found}/{len(codes)}",
                "codes_expected": codes,
                "reply_excerpt": r["text"][:200],
            }
            log("long:", res["long"])

        # Re-check WDDM shared memory at end of run (under load / full KV)
        if proc is not None:
            ded2, shd2 = query_pid_gpu_mem_mib(proc.pid)
            res["wddm_dedicated_end_mib"] = ded2
            res["wddm_shared_end_mib"] = shd2

        res["ok"] = True
    except Exception as e:
        res.update(ok=False, error=repr(e))
        flags.append("REQ_FAIL")
        log("ERROR:", repr(e))

    return finish(res, flags, watch, proc, log_f, log_path, keep_alive=keep_alive)


def finish(res, flags, watch, proc, log_f, log_path, keep_alive=False):
    watch.stop_ev.set()
    res["peak_vram_mib"] = watch.peak_vram_mib
    res["peak_temp_c"] = watch.peak_temp_c
    if watch.tripped:
        flags.append("MEM_CAP")
        res["ok"] = False

    if not keep_alive:
        stop_proc_cleanly(proc)
    if log_f:
        log_f.flush()
        log_f.close()
    res["server_info"] = parse_server_log(log_path)
    res["log_path"] = log_path
    res["post_power_scheme"] = get_power_scheme()
    if res["post_power_scheme"] != res["power_scheme"]:
        flags.append("POWER_CHANGED")
    res["flags"] = sorted(set(flags))

    ledger_path = os.path.join(WORKDIR, "ledger.jsonl")
    with open(ledger_path, "a", encoding="utf-8") as f:
        f.write(json.dumps(res) + "\n")
    print(json.dumps(res, indent=2))
    return res


def show(path=None):
    path = path or os.path.join(WORKDIR, "ledger.jsonl")
    rows = [json.loads(l) for l in open(path, encoding="utf-8-sig") if l.strip()]
    cols = ["c1_decode", "prefill_4096", "ttft_short_ms", "startup_s", "peak_vram_mib", "wddm_shared_mib"]
    print("name".ljust(26) + "".join(k[:13].rjust(14) for k in cols) + "  flags")
    for d in rows:
        print(d["name"][:26].ljust(26) + "".join(str(d.get(k, "-"))[:13].rjust(14) for k in cols) + "  " + ",".join(d.get("flags", [])))


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a or a[0] not in ("run", "show"):
        sys.exit(__doc__)
    if a[0] == "show":
        show(a[1] if len(a) > 1 else None)
    else:
        opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
        run(
            a[1],
            reps=int(opt("--reps", 6)),
            max_tokens=int(opt("--max-tokens", 256)),
            long_ctx=int(opt("--long")) if opt("--long") else None,
            skip_prefill="--skip-prefill" in a,
            keep_alive="--keep-alive" in a,
        )

