#!/usr/bin/env python3
"""Inspect local GGUF metadata, per-layer sizes (dense vs MoE experts), special tensors, and MTP layer.

Usage:
  python inspect_gguf.py C:\AI\models\...\model.gguf
"""
import os, struct, sys


def inspect(path):
    with open(path, "rb") as f:
        assert f.read(4) == b"GGUF", "Not a GGUF file"
        ver, nt, nkv = struct.unpack("<IQQ", f.read(20))

        def rstr():
            return f.read(struct.unpack("<Q", f.read(8))[0]).decode("utf-8", "replace")

        def rval(t):
            if t == 0: return struct.unpack("<B", f.read(1))[0]
            if t == 1: return struct.unpack("<b", f.read(1))[0]
            if t == 2: return struct.unpack("<H", f.read(2))[0]
            if t == 3: return struct.unpack("<h", f.read(2))[0]
            if t == 4: return struct.unpack("<I", f.read(4))[0]
            if t == 5: return struct.unpack("<i", f.read(4))[0]
            if t == 6: return struct.unpack("<f", f.read(4))[0]
            if t == 7: return struct.unpack("<?", f.read(1))[0]
            if t == 8: return rstr()
            if t == 9:
                at, al = struct.unpack("<IQ", f.read(12))
                if al > 32:
                    s = {0:1,1:1,2:2,3:2,4:4,5:4,6:4,7:1,10:8,11:8,12:8}
                    if at in s: f.seek(s[at] * al, 1)
                    elif at == 8:
                        for _ in range(al): f.seek(struct.unpack("<Q", f.read(8))[0], 1)
                    return f"<array type={at} len={al}>"
                return [rval(at) for _ in range(al)]
            if t == 10: return struct.unpack("<Q", f.read(8))[0]
            if t == 11: return struct.unpack("<q", f.read(8))[0]
            if t == 12: return struct.unpack("<d", f.read(8))[0]

        meta = {}
        for _ in range(nkv):
            k = rstr()
            v = rval(struct.unpack("<I", f.read(4))[0])
            if not isinstance(v, str) or len(v) < 120:
                meta[k] = v

        ts = []
        for _ in range(nt):
            n = rstr()
            nd = struct.unpack("<I", f.read(4))[0]
            dims = struct.unpack(f"<{nd}Q", f.read(8 * nd))
            tt, off = struct.unpack("<IQ", f.read(12))
            ts.append((n, dims, tt, off))
        dpos = f.tell()
        fsize = os.path.getsize(path)

    print(f"=== {os.path.basename(path)} ({fsize/1e9:.3f} GB / {fsize/2**30:.3f} GiB, {nt} tensors) ===")
    for k in sorted(meta):
        if any(w in k for w in ["arch", "block_count", "embed", "expert", "head_count", "key_length", "value_length", "nextn", "ssm", "full_attention", "context_length"]):
            print(f"  {k}: {meta[k]}")

    ts.sort(key=lambda x: x[3])
    by_cat, layer_exps, layer_dense = {}, {}, {}
    for i, (n, dims, tt, off) in enumerate(ts):
        nxt = ts[i + 1][3] if i + 1 < len(ts) else (fsize - ((dpos + 31) // 32 * 32))
        sz = max(0, nxt - off)
        parts = n.split(".")
        if parts[0] == "blk":
            lid = int(parts[1])
            sub = ".".join(parts[2:])
            if "_exps" in sub:
                layer_exps[lid] = layer_exps.get(lid, 0) + sz
            else:
                layer_dense[lid] = layer_dense.get(lid, 0) + sz
            by_cat[sub] = by_cat.get(sub, 0) + sz
        else:
            by_cat[n] = by_cat.get(n, 0) + sz

    print(f"\n  Layer count: {len(set(layer_dense) | set(layer_exps))}")
    if layer_exps:
        print(f"  Total routed experts: {sum(layer_exps.values())/1e9:.3f} GB ({sum(layer_exps.values())/2**30:.3f} GiB)")
        print(f"  Total dense in blks : {sum(layer_dense.values())/1e9:.3f} GB ({sum(layer_dense.values())/2**30:.3f} GiB)")
        keys = sorted(layer_exps)
        print(f"  Expert layer MB (first 6): {[(k, round(layer_exps[k]/1e6, 1)) for k in keys[:6]]}")
        print(f"  Expert layer MB (last 6) : {[(k, round(layer_exps[k]/1e6, 1)) for k in keys[-6:]]}")
    elif layer_dense:
        keys = sorted(layer_dense)
        print(f"  Total block weights : {sum(layer_dense.values())/1e9:.3f} GB ({sum(layer_dense.values())/2**30:.3f} GiB)")
        print(f"  Layer MB (first 6)  : {[(k, round(layer_dense[k]/1e6, 1)) for k in keys[:6]]}")
        print(f"  Layer MB (last 6)   : {[(k, round(layer_dense[k]/1e6, 1)) for k in keys[-6:]]}")
    print("\n  Top tensor categories:")
    for k, v in sorted(by_cat.items(), key=lambda x: -x[1])[:15]:
        print(f"    {k:32s}: {v/1e9:.4f} GB ({v/1e6:.1f} MB)")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    inspect(sys.argv[1])
