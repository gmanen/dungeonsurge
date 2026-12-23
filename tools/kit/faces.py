"""Faces: eyes, brows and mouth painted on a thin skin over the head. Red is the eyes' colour, green the hair's."""

import math

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

from body import CHIN, front_of_face
from mesh import Atlas, Part, spline

W, H = 0.152, 0.13  # what the picture covers, in metres
LOW = 0.022  # its lower edge, above the chin
PX = 1400 / W  # drawn large, then made smaller
SIZE = (1400, round(H * PX))
OUT = (840, round(840 * H / W))

LASH = "#33191c"
SKIN = (0, 0, 255)  # drawn as a darker shade of the skin, whatever that is
FACES = {
    # eye: centre x, height above the chin, width, opening above and below its middle, tilt of the outer corner
    "calm": dict(x=0.0385, y=0.0945, w=0.0375, up=0.0142, low=0.0125, tilt=0.0014, iris=0.0132, lash=0.0036, brow=(0.1235, 0.0030, 0.0032), mouth="calm"),
    "bright": dict(x=0.0390, y=0.0940, w=0.0400, up=0.0172, low=0.0140, tilt=0.0004, iris=0.0148, lash=0.0042, brow=(0.1290, 0.0010, 0.0024), mouth="smile"),
    "stern": dict(x=0.0380, y=0.0940, w=0.0400, up=0.0146, low=0.0124, tilt=0.0026, iris=0.0142, lash=0.0044, brow=(0.1180, 0.0064, 0.0042), mouth="firm"),
}


class Canvas:
    """Colour, dye mask and cover, drawn together in metres from the middle of the face."""

    def __init__(self):
        self.rgb = Image.new("RGB", SIZE, "#b07060")
        self.mask = Image.new("RGB", SIZE)
        self.alpha = Image.new("L", SIZE)

    def px(self, pts):
        return [((x + W / 2) * PX, (LOW + H - y) * PX) for x, y in pts]

    def shape(self, pts):
        s = Image.new("L", SIZE)
        ImageDraw.Draw(s).polygon(self.px(pts), fill=255)
        return s

    def lay(self, stencil, colour, dye=(0, 0, 0), strength=1.0):
        if strength < 1:
            stencil = stencil.point(lambda v: int(v * strength))
        if isinstance(colour, Image.Image):
            self.rgb.paste(colour, (0, 0), stencil)
        else:
            self.rgb.paste(colour, (0, 0, *SIZE), stencil)
        self.mask.paste(dye, (0, 0, *SIZE), stencil)
        self.alpha = ImageChops.lighter(self.alpha, stencil)


def stroke(points, widths):
    """A brush stroke: a closed outline round a curve, as wide as `widths` say along it."""
    p = spline(points, 40)
    w = np.interp(np.linspace(0, 1, 40), np.linspace(0, 1, len(widths)), widths)
    d = np.gradient(p, axis=0)
    n = np.stack([-d[:, 1], d[:, 0]], 1)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    return np.vstack([p + n * w[:, None] / 2, (p - n * w[:, None] / 2)[::-1]])


def disc(x, y, rx, ry, n=48):
    a = np.linspace(0, math.tau, n, endpoint=False)
    return np.stack([x + np.cos(a) * rx, y + np.sin(a) * ry], 1)


def paint(look, shut=False):
    c = Canvas()
    f = dict(FACES[look])
    for k in ("w", "up", "low", "iris"):
        f[k] *= 1.12
    f["y"] -= 0.003
    # A breath of red on the cheeks.
    for m in (-1, 1):
        blush = c.shape(disc(m * 0.050, 0.064, 0.013, 0.005)).filter(ImageFilter.GaussianBlur(34))
        c.lay(blush, "#e0705c", strength=0.2 if look != "bright" else 0.32)
    for m in (-1, 1):
        at = lambda pts: [(m * (f["x"] + x), f["y"] + y) for x, y in pts]
        w, up, low, tilt = f["w"] / 2, f["up"], f["low"], f["tilt"]
        inner, outer = (-w, -tilt * 0.9), (w, tilt)
        lid = [inner, (-w * 0.62, up * 0.62), (-w * 0.1, up), (w * 0.5, up * 0.82 + tilt * 0.4), outer]
        under = [outer, (w * 0.62, -low * 0.72 + tilt * 0.3), (0.0, -low), (-w * 0.6, -low * 0.7), inner]
        if shut:
            y = -low * 0.45
            arc = [(-w, y + 0.002), (-w * 0.4, y - 0.0028), (w * 0.35, y - 0.0028), (w, y + 0.0014 + tilt * 0.5), (w * 1.14, y + 0.003 + tilt * 0.6)]
            c.lay(c.shape(at(stroke(arc, [0.0008, 0.003, 0.0036, 0.0036, 0.0006]))), LASH)
        else:
            opening = c.shape(at(np.vstack([spline(lid, 40), spline(under, 40)])))
            c.lay(opening, "#fbf7f6")
            shade = c.shape(at([(-w * 1.2, up * 1.5), (w * 1.2, up * 1.5), (w * 1.2, up * 0.5), (-w * 1.2, up * 0.42)])).filter(ImageFilter.GaussianBlur(10))
            c.lay(ImageChops.multiply(opening, shade), "#a9a0b8", strength=0.75)
            # The iris: dark above, light below, in the eyes' own colour.
            r = f["iris"]
            ix, iy = -0.0012, 0.0004
            ball = ImageChops.multiply(opening, c.shape(at(disc(ix, iy, r * 0.88, r * 1.1))))
            grad = Image.new("L", (1, SIZE[1]))
            top = (LOW + H - (f["y"] + r * 1.1)) * PX
            deep = 2.2 * r * PX
            for j in range(SIZE[1]):
                t = min(1, max(0, (j - top) / deep))
                grad.putpixel((0, j), int(96 + 156 * t**0.95))
            c.lay(ball, Image.merge("RGB", (grad,) * 3).resize(SIZE), (255, 0, 0))
            edge = ImageChops.subtract(ball, c.shape(at(disc(ix, iy, r * 0.79, r * 1.0))))
            c.lay(edge.filter(ImageFilter.GaussianBlur(2)), (58, 58, 58), (255, 0, 0), 0.85)
            pupil = ImageChops.multiply(opening, c.shape(at(disc(ix, iy + r * 0.06, r * 0.30, r * 0.46))))
            c.lay(pupil.filter(ImageFilter.GaussianBlur(2)), (26, 26, 26), (255, 0, 0))
            glint = c.shape(at(disc(ix, iy - r * 0.66, r * 0.56, r * 0.34))).filter(ImageFilter.GaussianBlur(5))
            c.lay(ImageChops.multiply(glint, ball), (244, 244, 244), (255, 0, 0), 0.8)
            # The light falls from the same side in both eyes.
            sx = -m
            for dx, dy, a, b in ((0.42, 0.5, 0.27, 0.31), (-0.38, -0.42, 0.13, 0.15)):
                c.lay(ImageChops.multiply(opening, c.shape(at(disc(ix + sx * -dx * r * 0.86, iy + dy * r, a * r, b * r)))), "#ffffff")
            # Lashes: heavy above, drawn out at the corner; a thread below.
            top_lid = [(-w * 1.04, -tilt * 0.9 - 0.0012), *lid[1:4], (w * 1.02, tilt + 0.0006), (w * 1.22, tilt + 0.0042)]
            t = f["lash"]
            c.lay(c.shape(at(stroke(top_lid, [t * 0.3, t * 0.75, t, t * 1.05, t * 1.0, t * 0.12]))), LASH)
            c.lay(c.shape(at(stroke([(w * 0.98, tilt), (w * 0.62, -low * 0.76 + tilt * 0.3), (w * 0.05, -low * 1.02)], [t * 0.6, t * 0.3, t * 0.12]))), "#5a3034")
            fold = [(-w * 0.55, up * 0.62 + 0.0042), (-w * 0.05, up + 0.0042), (w * 0.6, up * 0.8 + 0.0046 + tilt * 0.4), (w * 1.05, tilt + 0.0056)]
            c.lay(c.shape(at(stroke(fold, [0.0003, 0.0009, 0.001, 0.0003]))), (128, 128, 128), SKIN, 0.8)
        # Brows, in the hair's colour, a little darker.
        by, slope, thick = f["brow"]
        b = [(-w * 0.92, by - f["y"] - slope * 0.55), (-w * 0.2, by - f["y"] + slope * 0.2 + 0.0008), (w * 0.62, by - f["y"] + slope * 0.62 + 0.0006), (w * 1.18, by - f["y"] + slope * 0.42 - 0.0016)]
        c.lay(c.shape(at(stroke(b, [thick * 0.7, thick, thick * 0.8, thick * 0.12]))), (112, 112, 112), (0, 255, 0))
    # The nose: a touch of shade under its tip, no more.
    c.lay(c.shape([(-0.0010, 0.0632), (0.0036, 0.0608), (0.0002, 0.0592)]), (150, 150, 150), SKIN, 0.9)
    line, corner = (84, 84, 84), 0.0165
    if f["mouth"] == "smile":
        m = [(-corner * 0.72, 0.0407), (-corner * 0.35, 0.0377), (corner * 0.35, 0.0377), (corner * 0.72, 0.0407)]
        opened = np.vstack([spline(m, 30), spline([m[-1], (0.004, 0.0333), (-0.004, 0.0333), m[0]], 30)])
        c.lay(c.shape(opened), "#a8444a")
        c.lay(ImageChops.multiply(c.shape(opened), c.shape(disc(0, 0.0333, 0.006, 0.0022))), "#e08a84")
        c.lay(c.shape(stroke([(-corner * 0.85, 0.0419), *m[1:3], (corner * 0.85, 0.0419)], [0.0004, 0.0013, 0.0013, 0.0004])), line, SKIN)
    elif f["mouth"] == "firm":
        c.lay(c.shape(stroke([(-corner * 0.8, 0.0377), (-0.003, 0.0369), (0.006, 0.0374), (corner * 0.86, 0.0403)], [0.0007, 0.0014, 0.0013, 0.0006])), (70, 70, 70), SKIN)
        c.lay(c.shape(stroke([(-0.005, 0.0310), (0, 0.0303), (0.005, 0.0310)], [0.0002, 0.001, 0.0002])), (150, 150, 150), SKIN, 0.7)
    else:
        c.lay(c.shape(stroke([(-corner * 0.66, 0.0387), (-0.003, 0.0374), (0.003, 0.0374), (corner * 0.7, 0.0392)], [0.0003, 0.0012, 0.0012, 0.0003])), line, SKIN)
        c.lay(c.shape(stroke([(-0.005, 0.0317), (0, 0.0311), (0.005, 0.0317)], [0.0002, 0.001, 0.0002])), (155, 155, 155), SKIN, 0.7)
    small = [i.resize(OUT, Image.Resampling.LANCZOS) for i in (c.rgb, c.mask, c.alpha)]
    return small


def face_part(look, shut=False):
    part = Part(Atlas(1024, 1024))
    patch = part.atlas.patch(*OUT)
    patch.rgb, patch.mask, patch.alpha = paint(look, shut)
    # The colour runs on under the clear parts, so the edges stay clean.
    x = np.linspace(-W / 2, W / 2, 57)
    h = np.linspace(LOW + H, LOW, 45)
    xx, hh = np.meshgrid(x, h)
    z = front_of_face(xx, hh)
    p = np.stack([xx, hh + CHIN, z + 0.0009], -1)
    part.grid(p, patch, "head", away=(0, CHIN + 0.09, -0.2))
    # Past the side of the head there is nothing to paint on.
    return part
