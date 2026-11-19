#!/usr/bin/env python3
"""Inspect Hugging Face GGUF sizes and optional base repo config.json KV cache math.

Usage:
  python hf_inspect.py unsloth/Qwen3.6-35B-A3B-MTP-GGUF [Qwen/Qwen3.6-35B-A3B]
"""
import json, sys, urllib.request


def hf_get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "curl/8.0"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read())


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    gguf_repo = sys.argv[1]
    base_repo = sys.argv[2] if len(sys.argv) > 2 else None

    print(f"=== GGUF files in {gguf_repo} ===")
    items = hf_get(f"https://huggingface.co/api/models/{gguf_repo}/tree/main")
    for it in sorted(items, key=lambda x: x.get("size", 0)):
        p = it.get("path", "")
        sz = it.get("size", 0)
        if p.endswith(".gguf") and sz > 1e8:
            print(f"  {p:52s} {sz/1e9:6.2f} GB ({sz/2**30:6.2f} GiB)")

    if base_repo:
        print(f"\n=== Architecture & 128K KV math from {base_repo}/config.json ===")
        cfg = hf_get(f"https://huggingface.co/{base_repo}/raw/main/config.json")
        tc = cfg.get("text_config", cfg)
        for k in [
            "model_type", "num_hidden_layers", "hidden_size", "num_attention_heads",
            "num_key_value_heads", "head_dim", "num_experts", "num_experts_per_tok",
            "full_attention_interval", "max_position_embeddings",
        ]:
            if k in tc:
                print(f"  {k}: {tc[k]}")
        n_layers = tc.get("num_hidden_layers", 0)
        if "layer_types" in tc:
            n_kv_layers = sum("full" in x for x in tc["layer_types"])
            print(f"  full_attn_layers (from layer_types): {n_kv_layers}/{len(tc['layer_types'])}")
        elif tc.get("full_attention_interval"):
            n_kv_layers = n_layers // tc["full_attention_interval"]
            print(f"  full_attn_layers (from interval): {n_kv_layers}/{n_layers}")
        else:
            n_kv_layers = n_layers
        n_kv_heads = tc.get("num_key_value_heads") or tc.get("num_attention_heads", 0)
        head_dim = tc.get("head_dim") or (tc.get("hidden_size", 0) // max(tc.get("num_attention_heads", 1), 1))
        if n_kv_layers and n_kv_heads and head_dim:
            b_tok_f16 = n_kv_layers * 2 * n_kv_heads * head_dim * 2
            print(f"\n  KV bytes/tok (f16): {b_tok_f16:,} B")
            for ctx in [32768, 65536, 131072]:
                f16_gib = b_tok_f16 * ctx / 2**30
                print(f"    {ctx//1024:3d}K KV -> f16: {f16_gib:5.2f} GiB | q8_0: {f16_gib*0.53:5.2f} GiB | q4_0: {f16_gib*0.28:5.2f} GiB")


if __name__ == "__main__":
    main()
