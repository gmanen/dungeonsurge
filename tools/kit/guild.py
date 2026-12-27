"""Clothes a guild hands out, worn by people of the town: a leather jerkin for those who work, train or set out for it, and a plate
over a quilted coat for those who stand guard. New, in pairs that match, and dyed: the main colour the leather, the coat and the skirts,
the trim colour the scarf and every edge. What a player wears at first is patched, brown and blue: nobody should take one for the other.

As cheap as the rest of `folk.py`: one mesh, and nothing here swings.
"""

import numpy as np

import hale
import relief
from body import boot_point, hand, leg, leg_x, on_torso, sleeve, trunk
from drawn import tone, under, wedge
from folk import SHADE, cloth, inside, skirt_at
from mesh import METALS, smooth
from outfits import BOOT, BOOT_CUFF, D, IRON, LEATHER, LEATHER_DARK, LINEN, MAIN, SOLE, TRIM, WOOL, boots, bracer, drawn_folds, gloves, legs, stitches, weave

BELT = 1.028
# Under the blue shade of the city a bluish steel turns as blue as a dyed coat: this one is warm.
STEEL, STEEL_LOW, STEEL_EDGE = "#c3beb5", "#8d877e", "#dcd7cd"


def leather(s, w, h, seed, light=188):
    p = s.patch(w, h, (MAIN, light))
    weave(p, seed, 0.030)
    return p


def scarf(s, out=0.030):
    """Wound twice round the neck and knotted behind the left shoulder, where its two ends hang down the back: the camera sees backs
    as often as faces. `out`: how far off the back they lie."""
    p = cloth(s, 460, 110, (TRIM, 188), 31)
    relief.creased(p, [[(0.04, 0.3), (0.28, 0.55), (0.52, 0.4)], [(0.42, 0.65), (0.7, 0.35), (0.97, 0.6)], [(0.10, 0.8), (0.30, 0.72), (0.46, 0.86)]], 9, 1.2, 0.62)
    b = np.linspace(-180, 180, 25)[:-1]
    c = np.cos(b * D)
    for r, y, tilt, fat in ((0.089, 1.392, 0.022, 0.0230), (0.079, 1.418, 0.012, 0.0195)):
        line = np.stack([np.sin(b * D) * r, y - tilt * c, (r - 0.004) * c - 0.012], 1)
        s.part.tube(line, fat + 0.003 * np.cos(b * D * 3 + r * 90), p, "chest", sides=8, up=(0, 1, 0), loop=True, flat=1.2)
    knot = s.plain((TRIM, 176))
    at, _ = on_torso(152 * D, 1.372, out + 0.004)
    s.part.blob(at, (0.021, 0.019, 0.017), knot, "chest", n=6)
    for k, (to, long) in enumerate(((139, 0.150), (163, 0.205))):
        e = cloth(s, 120, 260, (TRIM, 188), 33 + k)
        relief.creased(e, [[(0.35, 0.02), (0.42, 0.45), (0.32, 0.85)], [(0.68, 0.02), (0.62, 0.35), (0.70, 0.70)]], 9, 1.2, 0.64)
        e.rect(0, 0.90, 1, 1, (TRIM, 128))
        v = np.linspace(0, 1, 7)
        wide = np.interp(v, [0, 0.35, 1], [2.5, 7.5, 9.5])
        turn = np.interp(v, [0, 0.4, 1], [152, 0.4 * 152 + 0.6 * to, to])
        g = np.stack([[on_torso((c_ + w * u) * D, 1.370 - long * h, out + 0.004 * np.cos(3 * u + k))[0] for u in (-1, -0.33, 0.33, 1)] for h, w, c_ in zip(v, wide, turn)])
        s.part.sheet(g, 0.005, e, trunk, away=(0, 1.3, 0), lining_patch=knot)


def edged(p, deep, colour=(TRIM, 178), sides=0.0):
    """A band sewn on along the lower edge, and beside the slits."""
    p.rect(0, 1 - deep, 1, 1, colour)
    lines = [[(0, 1 - deep * 1.12), (0.5, 1 - deep * 1.12), (1, 1 - deep * 1.12)]]
    if sides:
        p.rect(0, 0, sides, 1, colour).rect(1 - sides, 0, 1, 1, colour)
        lines += [[(m, 0), (m, 0.5), (m, 1 - deep)] for m in (sides * 1.15, 1 - sides * 1.15)]
    relief.creased(p, lines, 6, 1.2, 0.62)
    return p


def skirts(s, long, off, make, spans, near=None, thick=0.006, rows=8, folds=0.35):
    """What hangs from the belt in pieces, each cut straight and slit between."""
    for k, (lo, hi) in enumerate(spans):
        a, t = np.meshgrid(np.linspace(lo, hi, max(9, int((hi - lo) / 7))), np.linspace(0, 1, rows))
        q = skirt_at(a, t, off, 0.95, folds, long)
        s.part.sheet(q, thick, make(k), near, away=inside(q), lining_patch=s.plain((MAIN, 96)))


def belt(s, off, wide=0.044, colour=LEATHER_DARK):
    p = s.patch(700, 70, colour)
    relief.tooled(p, "#b9966a", stitches=70)
    s.belt(BELT, wide, 0.007, off, p, whole=True)
    at, f = on_torso(0, BELT, off + 0.009)
    s.buckle(at, f, 0.020, 0.024, s.plain(STEEL_EDGE, "metal"), trunk, 0.0040)


METALS.update((STEEL, STEEL_LOW, STEEL_EDGE))


# --- leather -----------------------------------------------------------------------------------------------------------


def jerkin(s):
    """Two rows of buttons down the front, a yoke stitched over the shoulders, no sleeves."""
    lo, hi = BELT - 0.02, lambda a: 1.398 - 0.040 * np.exp(-((a / 14) ** 2)) - 0.030 * np.exp(-(((np.abs(a) - 90) / 28) ** 2))
    p = leather(s, 900, 420, 5)
    tone(p, [wedge(0.36, 0.52, 0.39, 1.0, 0.045), wedge(0.65, 0.52, 0.62, 1.0, 0.045), wedge(0.86, 0.46, 0.90, 1.0, 0.05), wedge(0.13, 0.46, 0.09, 1.0, 0.05)], SHADE)
    for u in (0.250, 0.750):
        relief.creased(p, [[(u, 0.0), (u + 0.003, 0.5), (u, 1.0)]], 9, 1.4, 0.60)
    # The front laps over: its edge runs down left of the middle, bound in the trim.
    p.line([(0.540, 0.0), (0.548, 0.45), (0.532, 1.0)], 0.013, (TRIM, 178))
    relief.creased(p, [[(0.530, 0.0), (0.538, 0.45), (0.522, 1.0)]], 7, 1.3, 0.60)
    # The yoke.
    foot = [(0.0, 0.36), (0.12, 0.33), (0.25, 0.27), (0.38, 0.33), (0.5, 0.40), (0.62, 0.33), (0.75, 0.27), (0.88, 0.33), (1.0, 0.36)]
    p.poly([(0, 0), *foot, (1, 0)], (MAIN, 150))
    p.line([(0.540, 0.0), (0.546, 0.40)], 0.013, (TRIM, 178))
    relief.creased(p, [foot], 9, 1.6, 0.56)
    stitches(p, [(u, v - 0.035) for u, v in foot], (TRIM, 214), 0.0030, 70)
    out = lambda a, t: 0.022 + 0.008 * np.exp(-((a / 62) ** 2)) * np.exp(-(((t - 0.42) / 0.28) ** 2)) - 0.005 * np.exp(-(((t - 0.90) / 0.14) ** 2))
    s.wrap(lo, hi, out, p, rows=15, cols=57, thick=0.007, lining=s.plain((MAIN, 96)))
    brass = s.plain("#c79f58", "metal")
    for y in (1.282, 1.222, 1.162, 1.102):
        for a in (-9, 24):
            q, f = on_torso(a * D, y, float(out(np.array(a), (1.36 - y) / 0.35)) + 0.0085)
            s.knob(q, f, 0.0078, brass, trunk)


def shoulders(s):
    """A cap of the same leather over each, bound in the trim."""
    m = s.part.mark()
    p = edged(leather(s, 460, 260, 9, 176), 0.15)
    hale.plate(s, p, 0.094, -12, 74, 62, flare=0.10, point=5, seed=5.0, follow=65, edge="#c79f58", grid=(17, 8))
    s.part.mirror(m)


def tails(s):
    near = s.hinges(BELT, 0.085, 0.10, -0.10, 92)

    def make(k):
        p = edged(leather(s, 520, 300, 21 + k), 0.12, sides=0.035)
        tone(p, [under(0.12, 0.012, 2)], SHADE)
        return p

    skirts(s, 0.235, 0.020, make, ((6, 88), (-88, -6), (92, 176), (184, 268)), near)


def working(s):
    """For everybody with a trade: linen sleeves, the jerkin, laced leather on the forearms."""
    trousers = legs(s, WOOL, puff=0.012, low=0.16, cols=21, rows=10)
    drawn_folds(s, trousers, boots(s, BOOT, top=0.34, cuff=BOOT_CUFF, cuff_drop=0.050, sole=SOLE, drawn=True, cols=21, rows=16), 0.34)
    m = s.part.mark()
    skin = s.patch(200, 200, (2, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin)
    q = s.patch(380, 460, LINEN)
    weave(q, 43, 0.012)
    tone(q, [wedge(0.24, 0.10, 0.27, 0.62, 0.05), wedge(0.70, 0.08, 0.66, 0.60, 0.05), wedge(0.44, 0.95, 0.46, 0.62, 0.05)])
    relief.creased(q, [[(0.24, 0.10), (0.27, 0.36), (0.25, 0.62)], [(0.70, 0.08), (0.65, 0.34), (0.68, 0.60)], [(0.40, 0.99), (0.46, 0.84), (0.42, 0.72)]], 8, 1.0, 0.66)
    x = np.linspace(0.150, 0.482, 16)
    sleeve(s.part, x, np.interp(x, [0.150, 0.26, 0.375, 0.45, 0.482], [0.013, 0.021, 0.028, 0.030, 0.014]), q, push=lambda a, xx: 0.004 * np.cos(5 * a + 0.4) * smooth(0.36, 0.46, xx), drop=0.012 * smooth(0.20, 0.45, x) * smooth(0.49, 0.46, x))
    s.part.mirror(m)
    bracer(s, LEATHER, s.plain(IRON, "metal"), 2, lo=0.462, hi=0.604, off=0.018)
    jerkin(s)
    tails(s)
    shoulders(s)
    belt(s, 0.034)
    s.low = "hips"
    s.pouch(-62, BELT - 0.048, 0.050, (0.036, 0.040, 0.022), s.plain(LEATHER), s.plain("#c79f58", "metal"), tilt=0.05)
    scarf(s, 0.034)


# --- plate -------------------------------------------------------------------------------------------------------------


def polished(s, w, h, seed, rim=0.05):
    p = s.patch(w, h, STEEL)
    return relief.plated(p, rim, seed=seed, dent=0)


def coat(s):
    """Quilted wool under the steel: its sleeves, and skirts to the middle of the thigh."""
    q = cloth(s, 560, 200, (MAIN, 186), 51)
    s.wrap(1.26, lambda a: 1.405 - 0.030 * np.exp(-((a / 14) ** 2)), 0.013, q, rows=7, cols=45)
    m = s.part.mark()
    p = cloth(s, 420, 420, (MAIN, 190), 52)
    relief.creased(p, [[(u, 0.0), (u + 0.01, 0.5), (u, 1.0)] for u in np.linspace(0.06, 0.94, 9)], 9, 1.4, 0.66)
    x = np.linspace(0.150, 0.482, 15)
    sleeve(s.part, x, np.interp(x, [0.150, 0.26, 0.375, 0.45, 0.482], [0.015, 0.022, 0.026, 0.026, 0.014]), p)
    s.part.mirror(m)
    near = s.hinges(BELT, 0.085, 0.10, -0.10, 92)

    def make(k):
        f = cloth(s, 900, 330, (MAIN, 190), 53 + k)
        relief.creased(f, [[(u, 0.03), (u, 0.5), (u, 0.88)] for u in np.linspace(0.05, 0.95, 13)], 9, 1.4, 0.64)
        tone(f, [under(0.14, 0.012, 3)], SHADE)
        return edged(f, 0.12, sides=0.016)

    skirts(s, 0.290, 0.012, make, ((4, 176), (184, 356)), near, rows=9, folds=0.6)


def breastplate(s):
    p = polished(s, 900, 420, 7, 0.0)
    p.rect(0, 0.90, 1, 1, STEEL_LOW)
    relief.creased(p, [[(0, 0.895), (0.5, 0.895), (1, 0.895)]], 7, 1.4, 0.56)
    # Two flutes that run up from the waist, and the ridge between them.
    relief.engraved(p, [[(0.5 + m * 0.018, 0.88), (0.5 + m * 0.060, 0.50), (0.5 + m * 0.120, 0.16)] for m in (-1, 1)], 7 / p.w, 1.6, 0.54)
    for u in (0.25, 0.75):
        relief.creased(p, [[(u, 0.0), (u, 0.5), (u, 0.90)]], 8, 1.5, 0.52)
    hi = lambda a: 1.385 - 0.075 * np.exp(-((a / 26) ** 2)) - 0.055 * np.exp(-(((np.abs(a) - 90) / 34) ** 2)) - 0.025 * np.exp(-(((180 - np.abs(a)) / 40) ** 2))
    out = lambda a, t: 0.024 + 0.010 * np.exp(-((a / 70) ** 2)) * np.sin(np.clip(t * 1.15, 0, 1) * np.pi) + 0.006 * np.exp(-((a / 7) ** 2)) * np.sin(np.clip(t, 0, 1) * np.pi) ** 0.6
    g = s.wrap(1.062, hi, out, p, rows=13, cols=57, thick=0.006, lining=s.plain(STEEL_LOW))
    s.rim(g[0][:-1], 0.0050, s.plain("#c79f58", "metal"), trunk, up=(0, 1, 0))


def pauldrons(s):
    m = s.part.mark()
    hale.plate(s, polished(s, 480, 180, 13), 0.100, 58, 100, 62, flare=0.07, point=5, seed=3.0, follow=75, edge=STEEL_EDGE, grid=(17, 6))
    points, centre = hale.plate(s, polished(s, 560, 360, 17), 0.110, -14, 68, 66, flare=0.05, point=6, seed=5.0, follow=60, edge="#c79f58", grid=(17, 8))
    hale.rivets(s, points, centre, ((1, 1), (1, 15)), r=0.0070, follow=60)
    s.part.mirror(m)


def shins(s):
    m = s.part.mark()
    a, y = np.linspace(-112, 112, 17), np.linspace(0.430, 0.135, 8)
    aa, yy = np.meshgrid(a, y)
    q = boot_point(aa * D, yy, 0.016 + 0.006 * np.exp(-((aa / 9) ** 2)) + 0.004 * smooth(0.2, 0.135, yy))
    s.part.sheet(q, 0.004, polished(s, 260, 300, 41), leg, away=np.stack([leg_x(y), y, y * 0], 1), lining_patch=s.plain(STEEL_LOW))
    s.part.tube(boot_point(a * D, np.full(17, 0.430), 0.018), 0.0036, s.plain("#c79f58", "metal"), leg, sides=6, up=(0, 1, 0))
    s.part.mirror(m)


def hung_plates(s):
    """One plate over each thigh, on the skirts."""
    near = s.hinges(BELT, 0.085, 0.10, -0.10, 92)
    skirts(s, 0.165, 0.030, lambda k: polished(s, 360, 260, 31 + k, 0.06), ((14, 78), (-78, -14)), near, thick=0.007, rows=6, folds=0)


def guarding(s):
    trousers = legs(s, WOOL, puff=0.016, low=0.16, cols=21, rows=10)
    drawn_folds(s, trousers, boots(s, BOOT, top=0.34, sole=SOLE, drawn=True, cols=21, rows=16), 0.34)
    shins(s)
    coat(s)
    gloves(s, LEATHER_DARK)
    hale.forearms(s, STEEL, STEEL_EDGE, face=lambda p: relief.plated(p, 0.08, seed=23, dent=0))
    breastplate(s)
    pauldrons(s)
    hung_plates(s)
    belt(s, 0.040, 0.046)
    scarf(s, 0.050)


OUTFITS = {"town:jerkin": working, "town:guard": guarding}
