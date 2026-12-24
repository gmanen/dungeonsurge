#!/usr/bin/env python3
"""Lets a character's clothes fall on them in Blender, and keeps the cloth as it came to lie.

    python3 tools/kit/drape.py thessaly [garment ...]

Needs numpy, Pillow and Blender (its path in BLENDER). The character's module says what falls:
`GARMENTS` (in order, each over the ones before) and `body(s)`, what they fall on. The cloth is
kept in `draped/` as a coarse net; `drawn.hung` makes it smooth. Building the parts needs no Blender.
"""

import importlib
import json
import math
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
TAU = math.tau


def turns(joints):
    """Where the arms are while standing (see pose.ts): a little out from the body, the right one bent more."""
    rx = lambda a: np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]])
    rz = lambda a: np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]])
    out = {}
    for side, m, lift, bend in (("left", 1, 0.22, 0.34), ("right", -1, 0.30, 0.55)):
        up = rz(-m * (math.pi / 2 - lift))
        shoulder, elbow = joints[side + "UpperArm"], joints[side + "LowerArm"]
        at = up @ (elbow - shoulder) + shoulder
        low = rx(-bend) @ up
        out[side + "UpperArm"] = (up, shoulder - up @ shoulder)
        out[side + "LowerArm"] = (low, at - low @ elbow)
    return out


def posed(part, bones, build):
    """The points of a part on the standing body, and which of them are on an arm."""
    joints = {n: build(np.array(at, float)) for n, (_, at) in bones.items()}
    moved = turns(joints)

    def of(n):
        while n and n not in moved:
            n = bones[n][0]
        return moved.get(n)

    p, *_, idx, weights, _, names = part.finish()
    p = build(p)
    out, arm = np.zeros_like(p), np.zeros(len(p))
    for i, n in enumerate(names):
        w = np.where(idx == i, weights, 0).sum(1)
        if not w.any():
            continue
        m = of(n)
        out += w[:, None] * (p @ m[0].T + m[1] if m else p)
        if m:
            arm += w
    return out, arm > 0.5


def dummy(p, lo, hi, rows=40, cols=48, gap=0.0):
    """A tailor's dummy: a smooth closed skin round these points. Cloth crumples on the real body's edges."""
    ys, an = np.linspace(hi, lo, rows), np.arange(cols) * TAU / cols
    th, r = np.arctan2(p[:, 0], p[:, 2] + 0.01), np.hypot(p[:, 0], p[:, 2] + 0.01)
    wide = np.full((rows, cols), np.nan)
    for i, y in enumerate(ys):
        near = np.abs(p[:, 1] - y) < 0.022
        for j, a in enumerate(an):
            hit = np.abs((th[near] - a + math.pi) % TAU - math.pi) < 0.12
            if hit.any():
                wide[i, j] = r[near][hit].max()
    for i in range(rows):
        bad = np.isnan(wide[i])
        if bad.all():
            wide[i] = wide[i - 1] if i else 0.05
        elif bad.any():
            wide[i, bad] = np.interp(an[bad], an[~bad], wide[i, ~bad], period=TAU)
    for _ in range(3):
        wide = (np.roll(wide, 1, 1) + 2 * wide + np.roll(wide, -1, 1)) / 4
        wide[1:-1] = (wide[:-2] + 2 * wide[1:-1] + wide[2:]) / 4
    wide += gap
    return ys, an, wide, np.stack([wide * np.sin(an), np.repeat(ys[:, None], cols, 1), wide * np.cos(an) - 0.01], -1)


def coarse(q, rows, cols):
    """The same cloth with fewer knots: a few large folds instead of many small ones."""
    r, c = np.linspace(0, q.shape[0] - 1, rows), np.linspace(0, q.shape[1] - 1, cols)
    along = np.stack([[np.interp(c, np.arange(q.shape[1]), row[:, k]) for row in q] for k in range(3)], -1)
    return np.stack([[np.interp(r, np.arange(q.shape[0]), along[:, j, k]) for j in range(cols)] for k in range(3)], -1).transpose(1, 0, 2)


def clear(q, ys, an, wide):
    """Pushes the starting shape out of the dummy."""
    a, r = np.arctan2(q[..., 0], q[..., 2] + 0.01), np.hypot(q[..., 0], q[..., 2] + 0.01)
    i = np.clip(np.interp(-q[..., 1], -ys, np.arange(len(ys))).astype(int), 0, len(ys) - 2)
    at = lambda i: np.array([[np.interp(a[k, j], an, wide[i[k, j]], period=TAU) for j in range(q.shape[1])] for k in range(q.shape[0])])
    r = np.maximum(r, np.maximum(at(i), at(i + 1)) + 0.012)
    return np.stack([r * np.sin(a), q[..., 1], r * np.cos(a) - 0.01], -1)


def main(who, asked):
    sys.path.insert(0, str(HERE))
    from body import skeleton
    from outfits import Suit

    one = importlib.import_module(who)
    blender = os.environ.get("BLENDER", "blender")
    kept = HERE / "draped"
    kept.mkdir(exist_ok=True)
    s = Suit("dummy")
    # What is no person has bones of its own.
    getattr(one, "drape_on", one.body)(s)
    p, arm = posed(s.part, {**getattr(one, "skeleton", skeleton)(), **s.bones}, one.build)
    fallen = []
    for name, how in one.GARMENTS.items():
        file = kept / f"{who}-{name}.npz"
        if not asked or name in asked:
            on = p if how.get("arms") else p[~arm]
            on = np.vstack([on, *fallen])
            on = on[(on[:, 1] > how["low"] - 0.03) & (on[:, 1] < how["top"] + 0.03)]
            ys, an, wide, skin = dummy(on, how["low"], how["top"], gap=how.get("gap", 0))
            q = clear(coarse(one.build(how["start"]()), *how["net"]), ys, an, wide)
            plain = {k: v for k, v in how.items() if k != "start"}
            with tempfile.TemporaryDirectory() as t:
                np.savez(Path(t) / "in.npz", q=q, body=skin, how=json.dumps(plain))
                run = subprocess.run([blender, "-b", "--python-exit-code", "1", "--python", str(HERE / "fall.py"), "--", t], capture_output=True, text=True, timeout=150)
                if run.returncode or not (Path(t) / "out.npz").exists():
                    raise SystemExit(run.stdout[-2000:] + run.stderr[-2000:])
                got = np.load(Path(t) / "out.npz")["q"]
            np.savez_compressed(file, q=got.astype(np.float32))
            print(f"{name}: hem {np.linalg.norm(np.diff(got[-1], axis=0), axis=1).sum():.2f} m, lowest {got[..., 1].min():.2f}, across {np.ptp(got[..., 0]):.2f} by {np.ptp(got[..., 2]):.2f}", flush=True)
        fallen.append(np.load(file)["q"].reshape(-1, 3))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
