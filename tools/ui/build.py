"""Draws the frames of the interface: worn leather and paper with uneven edges.

    python3 tools/ui/build.py

Writes the SVG files of apps/client/src/ui. Each is a nine-slice picture for
CSS `border-image`: the outer 30 units of 120 keep their shape, the middle
stretches. Same script, same pictures: the chance in them is seeded.
"""

import random
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "apps/client/src/ui"
SIZE = 120
INK = "#0d0908"


def points(rng, inset, corner, wobble):
    """A square with cut corners whose sides are not quite straight, clockwise."""
    lo, hi = inset, SIZE - inset
    out = []
    for turn in range(4):
        cut_in = corner * rng.uniform(0.6, 1.3)
        cut_out = corner * rng.uniform(0.6, 1.3)
        side = [(lo + cut_out, 0.0)]
        side += [(x, rng.uniform(-wobble, wobble)) for x in (30, 48, 66, 90)]
        side += [(hi - cut_in, 0.0), (hi - cut_in * 0.35, cut_in * 0.3)]
        for x, off in side:
            y = lo + off
            for _ in range(turn):
                x, y = SIZE - y, x
            out.append((x, y))
    return out


def path(pts, close=True):
    return "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + ("Z" if close else "")


def frame(name, seed, fill, shade, light, inner=None, corner=7, wobble=1.0, line=2.6):
    rng = random.Random(seed)
    edge = points(rng, 3, corner, wobble)
    body = [f'<path d="{path(edge)}" fill="{fill}"/>']
    # Two flat tones, as on everything else in the game: the lower edge is in shade.
    low = [(3, 109), (30, 110.5), (60, 109.5), (90, 111), (117, 109), (117, 117), (3, 117)]
    body.append(f'<path d="{path(low)}" fill="{shade}" clip-path="url(#c)"/>')
    # Where hands have worn it: broken strokes of light along the upper edge and at the corners.
    for x0, x1 in ((10, 27), (32, 74), (80, 88), (95, 109)):
        a, b = 6.2 + rng.uniform(-0.5, 0.5), 6.2 + rng.uniform(-0.5, 0.5)
        body.append(
            f'<path d="M{x0} {a:.1f}L{(x0 + x1) / 2:.1f} {a - 0.9:.1f}L{x1} {b:.1f}'
            f'L{(x0 + x1) / 2:.1f} {b + 0.9:.1f}Z" fill="{light}"/>'
        )
    for cx, cy, dx, dy in ((5, 5, 1, 1), (115, 5, -1, 1), (5, 115, 1, -1), (115, 115, -1, -1)):
        a, b = rng.uniform(5, 11), rng.uniform(5, 11)
        scuff = [(cx, cy), (cx + dx * a, cy), (cx + dx * a * 0.4, cy + dy * b * 0.45), (cx, cy + dy * b)]
        body.append(f'<path d="{path(scuff)}" fill="{light}" clip-path="url(#c)"/>')
    if inner:
        ring = points(rng, 11, 4, 0.5)
        body.append(
            f'<path d="{path(ring)}" fill="none" stroke="{inner}" stroke-width="1.3"'
            ' stroke-dasharray="37 3 19 2 53 4"/>'
        )
    body.append(
        f'<path d="{path(edge)}" fill="none" stroke="{INK}" stroke-width="{line}"'
        ' stroke-linejoin="round"/>'
    )
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{SIZE}" height="{SIZE}"'
        f' viewBox="0 0 {SIZE} {SIZE}"><clipPath id="c"><path d="{path(edge)}"/></clipPath>'
        + "".join(body)
        + "</svg>\n"
    )
    (OUT / f"{name}.svg").write_text(svg)


OUT.mkdir(parents=True, exist_ok=True)
frame("panel", 3, "#1f1714", "#17110f", "#5a4130", inner="#4a3628")
frame("button", 8, "#33271f", "#261c17", "#7d5c3d", corner=11, wobble=2.2)
frame("button-on", 8, "#46352a", "#33271f", "#b98548", corner=11, wobble=2.2)
frame("slot", 5, "#2b211c", "#1f1714", "#6d4f37", inner="#443226", corner=9, wobble=1.4)
frame("paper", 11, "#d9c7a3", "#bfa77f", "#efe3c6", corner=11, wobble=2.6)


def portrait(name, seed, fill, light):
    """A frame with a hole in it, to lie over a picture."""
    rng = random.Random(seed)
    outer, hole = points(rng, 3, 9, 1.4), points(rng, 15, 6, 1.2)
    ring = f'<path d="{path(outer)}{path(hole)}" fill-rule="evenodd"'
    worn = "".join(
        f'<path d="M{x0} 7L{(x0 + x1) / 2} 6L{x1} 7.4L{(x0 + x1) / 2} 9Z" fill="{light}"/>'
        for x0, x1 in ((14, 44), (50, 84), (92, 106))
    )
    (OUT / f"{name}.svg").write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{SIZE}" height="{SIZE}"'
        f' viewBox="0 0 {SIZE} {SIZE}">{ring} fill="{fill}"/>{worn}'
        f'{ring} fill="none" stroke="{INK}" stroke-width="3.4" stroke-linejoin="round"/></svg>\n'
    )


portrait("portrait", 21, "#5a4130", "#8d6a48")
portrait("portrait-on", 21, "#b98548", "#efd296")
