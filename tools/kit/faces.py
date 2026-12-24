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
DARK = "#1f1420"  # the lashes of drawn eyes
SKIN = (0, 0, 255)  # drawn as a darker shade of the skin, whatever that is
# Drawn eyes, in units of 1/280 of half their width, measured from the middle of the iris; x grows outwards.
# One entry is one kind of eye; any kind goes with any brow and mouth. `lash`: seven points along its
# upper edge from the nose outwards, then back along its lower edge.
EYES = {
    "sleepy": dict(
        size=0.0264,
        tall=1.2,
        lash=[(-262, 46), (-200, 112), (-110, 150), (10, 168), (146, 172), (268, 142), (384, 66), (252, 30), (130, 62), (-70, 70), (-180, 56), (-240, 34)],
        white=[(-228, 44), (-196, -30), (-140, -104), (-60, -146), (70, -150), (168, -104), (224, -20), (232, 60), (110, 80), (-180, 70)],
        iris=(-4, -36, 166, 172),
        side=([(226, 52), (234, -12), (208, -62), (172, -102)], [32, 21, 11, 3]),
        under=([(-110, -152), (-10, -163), (90, -152)], [3, 11, 3]),
        fold=([(-190, 182), (-90, 212), (40, 224), (190, 212)], [3, 13, 13, 3]),
        brow=([(-265, 238), (-120, 272), (70, 290), (310, 250)], [20, 46, 40, 6]),
        lashes=[[(196, -74), (226, -100), (248, -112)], [(150, -112), (174, -140), (194, -154)], [(236, 92), (286, 108), (330, 142)]],
        shut=([(-250, -30), (-110, -66), (60, -68), (200, -38), (300, 0)], [8, 28, 32, 26, 4]),
    ),
    # Narrow and sharp, its outer corner high, under a heavy brow.
    "hawk": dict(
        size=0.0228,
        tall=1.12,
        lash=[(-292, -52), (-214, 18), (-104, 66), (20, 88), (150, 98), (262, 96), (372, 92), (258, 52), (140, 50), (10, 42), (-104, 20), (-214, -26)],
        white=[(-250, -46), (-206, -72), (-130, -100), (-30, -114), (90, -104), (178, -62), (236, 8), (246, 60), (110, 62), (-110, 30)],
        iris=(6, -14, 112, 126),
        side=([(246, 60), (238, 14), (200, -36), (150, -74)], [26, 16, 9, 2]),
        under=([(-170, -98), (-40, -126), (90, -116)], [2, 9, 2]),
        fold=([(-170, 86), (-60, 128), (70, 146), (240, 138)], [3, 11, 11, 2]),
        brow=([(-300, 96), (-120, 190), (110, 262), (356, 214)], [58, 88, 66, 5]),
        shut=([(-280, -48), (-120, -72), (60, -64), (210, -26), (330, 26)], [8, 22, 26, 20, 3]),
    ),
    # Under a flat calm lid, its outer corner a little lower: a kind look, and not a child's.
    "gentle": dict(
        size=0.0240,
        tall=1.12,
        lash=[(-246, 20), (-194, 88), (-110, 124), (0, 138), (130, 138), (240, 106), (346, 36), (246, 40), (126, 76), (0, 78), (-110, 64), (-188, 36)],
        white=[(-220, 18), (-192, -54), (-134, -112), (-44, -144), (70, -142), (162, -100), (216, -28), (228, 42), (110, 72), (-120, 60)],
        iris=(-2, -28, 150, 160),
        side=([(224, 38), (228, -22), (204, -72), (160, -114)], [28, 18, 10, 3]),
        under=([(-112, -152), (-10, -170), (92, -162)], [3, 10, 3]),
        fold=([(-160, 162), (-50, 186), (90, 186), (232, 148)], [3, 11, 11, 3]),
        brow=([(-226, 252), (-88, 292), (90, 294), (286, 232)], [22, 34, 30, 5]),
        lashes=[[(270, 58), (310, 66), (346, 92)], [(222, 104), (258, 122), (290, 152)]],
        shut=([(-240, 0), (-110, -56), (40, -72), (190, -46), (290, 14)], [6, 24, 30, 26, 4]),
    ),
    # Open and direct, a straight heavy brow close above it: somebody who has already decided.
    "keen": dict(
        size=0.0246,
        tall=1.14,
        lash=[(-262, 4), (-206, 72), (-112, 114), (6, 130), (138, 132), (254, 112), (356, 72), (252, 54), (132, 78), (4, 78), (-112, 60), (-202, 26)],
        white=[(-232, 4), (-200, -58), (-136, -112), (-40, -138), (78, -134), (172, -92), (230, -16), (240, 54), (110, 80), (-116, 62)],
        iris=(0, -26, 138, 154),
        side=([(238, 50), (234, -10), (204, -64), (158, -106)], [29, 18, 10, 2]),
        under=([(-130, -140), (-14, -158), (92, -150)], [2, 10, 2]),
        fold=([(-168, 148), (-56, 176), (82, 180), (238, 156)], [3, 12, 12, 2]),
        brow=([(-300, 190), (-120, 226), (104, 252), (326, 206)], [46, 74, 60, 6]),
        shut=([(-258, -16), (-114, -62), (48, -72), (198, -40), (308, 18)], [8, 25, 29, 23, 3]),
    ),
    # Level and rather narrow under a heavy straight brow: tired, and not to be moved.
    "steady": dict(
        size=0.0234,
        tall=1.10,
        lash=[(-268, -10), (-206, 52), (-112, 92), (4, 108), (136, 108), (250, 84), (344, 40), (248, 34), (132, 60), (4, 60), (-112, 44), (-202, 10)],
        white=[(-236, -8), (-200, -60), (-134, -104), (-36, -124), (80, -118), (170, -78), (226, -12), (236, 40), (110, 66), (-116, 48)],
        iris=(2, -20, 128, 142),
        side=([(234, 36), (230, -14), (200, -60), (154, -96)], [28, 17, 9, 2]),
        under=([(-150, -118), (-20, -138), (92, -130)], [2, 10, 2]),
        fold=([(-168, 124), (-56, 152), (80, 154), (232, 126)], [3, 12, 12, 2]),
        brow=([(-316, 172), (-130, 204), (100, 226), (322, 178)], [50, 78, 62, 6]),
        shut=([(-262, -24), (-116, -64), (50, -70), (200, -36), (312, 18)], [8, 24, 28, 22, 3]),
    ),
}
# The finer drawing: a flat heavy lid, a tall iris that starts under it and runs out behind the lower one, so that hardly
# any white shows below. `flicks`: lashes at the outer end.
EYES["knight"] = {
    **EYES["steady"],
    "fine": True,
    "size": 0.0246,
    "tall": 1.13,
    "lash": [(-262, 4), (-206, 66), (-112, 102), (4, 114), (136, 113), (254, 96), (346, 52), (248, 34), (134, 56), (4, 54), (-112, 38), (-202, 10)],
    "white": [(-232, 2), (-202, -58), (-138, -112), (-40, -134), (80, -130), (172, -90), (226, -16), (236, 38), (110, 68), (-116, 52)],
    "iris": (0, -30, 150, 166),
    "side": ([(234, 36), (230, -18), (202, -68), (158, -106)], [24, 14, 7, 2]),
    "under": ([(-136, -126), (-18, -146), (92, -140)], [2, 9, 2]),
    "fold": ([(-150, 134), (-50, 154), (80, 156), (226, 132)], [2, 10, 10, 2]),
    "brow": ([(-290, 150), (-126, 190), (98, 220), (318, 172)], [58, 82, 64, 6]),
    "flicks": [],
}
EYES["warm"] = {
    **EYES["gentle"],
    "fine": True,
    "size": 0.0260,
    "tall": 1.18,
    "lash": [(-262, 26), (-202, 96), (-112, 136), (8, 152), (144, 154), (264, 126), (380, 66), (252, 32), (134, 70), (2, 76), (-108, 56), (-198, 26)],
    "white": [(-228, 24), (-198, -44), (-140, -108), (-54, -142), (72, -144), (168, -100), (224, -26), (232, 44), (110, 86), (-136, 64)],
    "iris": (0, -32, 162, 174),
    "side": ([(230, 44), (232, -16), (208, -68), (168, -108)], [22, 14, 8, 2]),
    "under": ([(-116, -146), (-10, -162), (92, -156)], [2, 9, 2]),
    "lashes": [],
    "fold": ([(-160, 172), (-50, 200), (90, 202), (236, 168)], [3, 11, 11, 3]),
    "brow": ([(-240, 214), (-104, 246), (90, 256), (300, 208)], [20, 36, 28, 3]),
    "flicks": [[(240, 122), (304, 132), (352, 160)]],
}
# Direct and sure of herself: a level lid that ends in a point.
EYES["sure"] = {
    **EYES["keen"],
    "fine": True,
    "size": 0.0256,
    "tall": 1.16,
    "lash": [(-268, 8), (-206, 80), (-112, 124), (6, 142), (142, 146), (264, 126), (386, 88), (256, 40), (134, 66), (4, 70), (-112, 50), (-202, 18)],
    "white": [(-234, 8), (-202, -54), (-138, -110), (-46, -140), (76, -140), (172, -96), (230, -20), (238, 48), (110, 80), (-116, 60)],
    "iris": (0, -32, 160, 170),
    "side": ([(236, 48), (234, -14), (206, -68), (162, -108)], [22, 14, 8, 2]),
    "under": ([(-126, -142), (-12, -160), (92, -152)], [2, 9, 2]),
    "fold": ([(-160, 160), (-52, 186), (86, 190), (240, 164)], [3, 11, 11, 2]),
    "brow": ([(-286, 184), (-118, 220), (104, 244), (330, 196)], [24, 42, 34, 3]),
    "flicks": [[(262, 116), (318, 122), (366, 146)]],
}
# Level like that, under the thin brows of a woman who lets nobody come near.
EYES["cool"] = {**EYES["sure"], "size": 0.0258, "brow": ([(-262, 190), (-112, 222), (98, 240), (314, 194)], [19, 33, 26, 3]), "flicks": [[(258, 112), (312, 114), (356, 134)]]}
# A man's, bold and rather wide open under a brow that runs out to a point.
EYES["bold"] = {**EYES["knight"], "size": 0.0244, "tall": 1.14, "fold": ([(-150, 140), (-50, 162), (80, 164), (226, 138)], [2, 9, 9, 2]), "brow": ([(-286, 172), (-124, 212), (100, 240), (322, 190)], [44, 70, 54, 5])}
# An old woman's: the lids lie lower, soft, and hold a smile.
EYES["mild"] = {**EYES["warm"], "size": 0.0248, "tall": 1.10, "lash": [(-250, 24), (-200, 80), (-112, 110), (6, 122), (142, 121), (256, 92), (336, 26), (246, 22), (134, 72), (2, 78), (-108, 58), (-198, 28)], "brow": ([(-226, 222), (-94, 256), (90, 262), (290, 206)], [16, 28, 22, 3]), "fold": ([(-176, 164), (-50, 194), (94, 194), (262, 146)], [3, 12, 12, 3]), "flicks": [[(238, 88), (284, 72), (316, 58)]]}
# Round and wide open, thin arched brows high above it: somebody who wants to see everything.
EYES["wide"] = {
    **EYES["gentle"],
    "size": 0.0236,
    "tall": 1.30,
    "lash": [(-232, 16), (-184, 100), (-104, 150), (0, 168), (124, 160), (224, 112), (318, 30), (234, 42), (122, 104), (0, 114), (-104, 96), (-178, 36)],
    "white": [(-208, 16), (-184, -62), (-128, -122), (-40, -152), (70, -150), (158, -106), (208, -30), (218, 46), (106, 100), (-112, 90)],
    "iris": (0, -18, 146, 158),
    "fold": ([(-150, 188), (-44, 212), (88, 208), (220, 164)], [3, 9, 9, 3]),
    "brow": ([(-200, 268), (-76, 312), (86, 312), (262, 250)], [16, 26, 22, 4]),
}
# The same, drawn finer and larger.
EYES["round"] = {
    **EYES["wide"],
    "fine": True,
    "size": 0.0256,
    "tall": 1.26,
    "lash": [(-240, 18), (-188, 98), (-106, 146), (4, 164), (132, 160), (240, 120), (346, 52), (240, 40), (128, 88), (0, 96), (-104, 76), (-184, 30)],
    "white": [(-212, 18), (-186, -56), (-130, -116), (-44, -148), (70, -148), (160, -104), (212, -30), (222, 46), (108, 92), (-118, 78)],
    "iris": (0, -28, 158, 168),
    "side": ([(222, 44), (222, -18), (200, -72), (160, -112)], [20, 13, 7, 2]),
    "under": ([(-112, -150), (-10, -166), (90, -160)], [2, 8, 2]),
    "lashes": [],
    "fold": ([(-150, 184), (-44, 208), (88, 206), (222, 166)], [3, 9, 9, 3]),
    "brow": ([(-200, 250), (-78, 288), (86, 290), (268, 232)], [16, 28, 22, 3]),
    "flicks": [[(232, 118), (288, 128), (326, 154)]],
}
# A man who squints a little into the wind: the lid low and straight, the brow close over it.
EYES["fierce"] = {**EYES["bold"], "size": 0.0240, "tall": 1.08, "brow": ([(-296, 176), (-130, 198), (100, 232), (336, 196)], [40, 74, 60, 5]), "fold": ([(-150, 134), (-50, 152), (80, 156), (228, 134)], [2, 9, 9, 2])}
# Tired and patient, under heavy brows that hang at the ends.
EYES["weary"] = {**EYES["knight"], "size": 0.0236, "tall": 1.06, "brow": ([(-280, 190), (-120, 222), (96, 224), (306, 158)], [54, 84, 66, 8])}
# Open and bright: she looks at people.
EYES["sunny"] = {**EYES["warm"], "size": 0.0262, "tall": 1.22, "brow": ([(-232, 236), (-96, 272), (92, 276), (296, 222)], [22, 36, 28, 3])}
# The lid half down, long lashes: awake, but in no hurry to show it.
EYES["drowsy"] = {**EYES["cool"], "size": 0.0262, "tall": 1.12, "lash": [(-268, 0), (-206, 66), (-112, 108), (6, 124), (142, 126), (264, 106), (392, 58), (256, 26), (134, 50), (4, 52), (-112, 34), (-202, 8)], "brow": ([(-252, 208), (-108, 236), (94, 244), (300, 196)], [18, 30, 23, 3]), "flicks": [[(262, 92), (320, 90), (368, 106)], [(236, 70), (300, 62), (340, 70)]]}
# What a face can show besides its everyday look. `lid`: how far the upper lid comes down, `rise` the lower one up;
# `brows` as in FACES; `squeeze`: which eye is pressed shut, 1 her left, -1 her right.
MOODS = {
    "effort": dict(lid=34, rise=22, brows=(92, -22, -34), mouth="set"),
    "hurt": dict(squeeze=-1, lid=58, rise=34, brows=(-84, -30, -44), mouth="wince"),
    "pleased": dict(lid=16, rise=52, brows=(8, 46, 38), mouth="glad", blush=0.3),
}
FACES = {
    "shade": dict(x=0.0382, y=0.0945, eyes="hawk", mouth="still", nose="drawn", brows=(30, 8, -14), smirk=-0.0004, wide=1.1, blush=0.0),
    "anselma": dict(x=0.0376, y=0.0935, eyes="mild", mouth="soft", smile=0.0032, wide=1.2, rise=8, nose="drawn", brows=(-10, 14, 16), blush=0.14, lines="kind"),
    "veska": dict(x=0.0378, y=0.0935, eyes="sure", mouth="soft", nose="drawn", brows=(48, 6, -14), smile=0.0014, wide=1.12, blush=0.0),
    "ysolt": dict(x=0.0378, y=0.0935, eyes="warm", mouth="soft", nose="drawn", brows=(16, 4, 4), smile=0.0035, wide=1.22, lid=5, rise=8, blush=0.16),
    "aldric": dict(x=0.0360, y=0.0940, eyes="knight", mouth="still", nose="strong", lines="lean", brows=(26, -6, -2), smirk=0.0, wide=1.55, blush=0.0),
    "tomas": dict(x=0.0384, y=0.0940, eyes="steady", mouth="still", nose="drawn", brows=(22, 2, 4), smirk=0.0010, wide=1.3, blush=0.0),
    "rurik": dict(x=0.0372, y=0.0942, eyes="bold", mouth="soft", smile=0.0036, nose="strong", brows=(30, 16, -4), rise=18, wide=1.4, blush=0.0, cut=True),
    "ilse": dict(x=0.0377, y=0.0935, eyes="cool", mouth="still", nose="drawn", brows=(34, 0, -8), smirk=0.0002, wide=1.3, blush=0.0),
    "wren": dict(x=0.0390, y=0.0935, eyes="keen", mouth="calm", smile=0.0020, wide=1.5, nose="drawn", brows=(20, 26, 8), blush=0.14, freckles=True),
    "pim": dict(x=0.0394, y=0.0930, eyes="wide", mouth="still", nose="drawn", brows=(28, 26, 6), smirk=0.0050, wide=1.6, blush=0.16),
    "orwen": dict(x=0.0384, y=0.0945, eyes="keen", mouth="still", nose="drawn", brows=(6, 30, 10), smirk=0.0046, wide=1.6, blush=0.0),
    "elin": dict(x=0.0382, y=0.0935, eyes="sunny", mouth="soft", smile=0.0040, wide=1.28, rise=9, nose="drawn", brows=(6, 14, 14), blush=0.22),
    "isolde": dict(x=0.0378, y=0.0935, eyes="drowsy", mouth="still", nose="drawn", brows=(10, 14, 2), smirk=0.0004, wide=1.05, blush=0.05),
    "quill": dict(x=0.0388, y=0.0925, eyes="round", mouth="soft", smile=0.0034, wide=1.15, rise=8, nose="drawn", brows=(26, 34, 26), blush=0.30, freckles=True),
    "odo": dict(x=0.0384, y=0.0940, eyes="steady", mouth="calm", smile=0.0014, wide=1.5, nose="drawn", brows=(-24, 14, 18), blush=0.0, lines="worn"),
    "finch": dict(x=0.0386, y=0.0945, eyes="keen", mouth="still", nose="drawn", brows=(-6, 26, 14), smirk=0.0036, wide=1.4, blush=0.12),
    "dorn": dict(x=0.0376, y=0.0942, eyes="weary", mouth="still", nose="strong", brows=(24, 2, -4), smirk=0.0, wide=1.0, blush=0.0, lines="worn"),
    "brakk": dict(x=0.0362, y=0.0942, eyes="fierce", mouth="soft", smile=0.0012, wide=1.25, nose="strong", brows=(40, -8, -8), blush=0.0),
    "hale": dict(x=0.0380, y=0.0945, eyes="steady", mouth="still", nose="drawn", brows=(72, -18, -24), smirk=-0.0006, wide=1.45, blush=0.0, lines="worn", hard=True, scar=True),
    "rhosyn": dict(x=0.0382, y=0.0945, eyes="steady", mouth="still", nose="drawn", brows=(36, -4, -14), smirk=-0.0004, wide=1.2, blush=0.0),
    "thessaly": dict(x=0.0385, y=0.0945, eyes="sleepy", mouth="still", nose="drawn", brows=(34, 26, -6), smirk=0.0022, blush=0.1),
    "corvin": dict(x=0.0375, y=0.0945, eyes="hawk", mouth="still", nose="drawn", brows=(0, 26, -4), smirk=0.0040, wide=1.45, blush=0.0, lines="worn"),
    "maren": dict(x=0.0385, y=0.0935, eyes="gentle", mouth="calm", smile=0.0013, wide=1.3, nose="drawn", brows=(6, 0, 0), blush=0.20),
    # eye: centre x, height above the chin, width, opening above and below its middle, tilt of the outer corner
    "calm": dict(x=0.0385, y=0.0945, w=0.0375, up=0.0142, low=0.0125, tilt=0.0014, iris=0.0132, lash=0.0036, brow=(0.1235, 0.0030, 0.0032), mouth="calm"),
    "bright": dict(x=0.0390, y=0.0940, w=0.0400, up=0.0172, low=0.0140, tilt=0.0004, iris=0.0148, lash=0.0042, brow=(0.1290, 0.0010, 0.0024), mouth="smile", blush=0.32),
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


def drawn_eye(c, m, x, y, kind, shut, brows=(0, 0, 0), lid=0, rise=0, squeeze=0):
    """An eye drawn after its outline in EYES: a level lid, a tall oval iris that the lid cuts, a thin line round it."""
    e = EYES[kind]
    k = e["size"] / 280
    at = lambda pts: [(m * (x + a * k), y + b * k * e.get("tall", 1)) for a, b in pts]
    line = lambda pts, widths: c.shape(at(stroke(pts, widths)))
    # `brows`: how far their inner ends sink, and how much higher her left and right one sit.
    curve, widths = e["brow"]
    up = brows[1] if m > 0 else brows[2]
    c.lay(line([(a, b + up - brows[0] * max(0, -a) / 265) for a, b in curve], widths), (58, 58, 58), (0, 255, 0))
    # The lid moves most over the middle of the eye, hardly at its corners.
    mid = lambda a: 0.3 + 0.7 * math.cos(min(1, abs(a - 20) / 300) * math.pi / 2)
    down = lambda pts: [(a, b - lid * mid(a)) if b > 0 else (a, b) for a, b in pts]
    lift = lambda pts: [(a, b + rise * mid(a)) if b < 0 else (a, b) for a, b in pts]
    c.lay(line([(a, b - lid * 0.7 * mid(a)) for a, b in e["fold"][0]], e["fold"][1]), (120, 120, 120), SKIN, 0.85)
    if squeeze == m:
        # Pressed shut: the lid's line rises outwards, the cheek pushes up under it, creases at the nose.
        c.lay(line([(-262, -46), (-140, -34), (20, -6), (170, 30), (306, 84)], [8, 30, 42, 34, 5]), DARK)
        for pts in ([(-240, -62), (-120, -92), (20, -92), (120, -70)], [(-262, -20), (-292, 20), (-300, 66)], [(-268, -74), (-300, -104), (-308, -140)], [(250, 26), (300, 28), (344, 46)]):
            c.lay(line(pts, [3, 12, 2]), (92, 92, 92), SKIN)
        return
    if shut:
        c.lay(line(*e["shut"]), DARK)
        return
    whites = lift(down(e["white"]))
    loop = np.array([*whites, whites[0]], float)
    white = c.shape(at(spline(loop, 90)))
    c.lay(white, "#fbf8f8")
    ix, iy, rx, ry = e["iris"]
    oval = lambda dx, dy, a, b: c.shape(at(disc(ix + dx, iy + dy, a, b, 72)))
    both = ImageChops.multiply
    ball = both(white, oval(0, 0, rx, ry))
    # Darkest under the lid, clear at the foot, in flat steps with soft edges.
    v = ((LOW + H - (np.arange(SIZE[1]) + 0.5) / PX) - y) / k / e.get("tall", 1)
    t = np.clip((iy + ry - v) / (2 * ry), 0, 1)
    g = np.interp(t, [0, 0.38, 0.44, 0.58, 0.68, 1], [40, 58, 132, 172, 222, 238]).astype(np.uint8)
    c.lay(ball, Image.merge("RGB", (Image.fromarray(g[:, None]),) * 3).resize(SIZE), (255, 0, 0))
    # The light gathers at the foot, in a fan.
    fan = both(oval(0, -ry * 0.62, rx * 0.66, ry * 0.36), ball).filter(ImageFilter.GaussianBlur(2))
    c.lay(fan, (232, 232, 232), (255, 0, 0), 0.8)
    # Rays run in from the rim, uneven as a pen draws them.
    for j, a in enumerate(np.linspace(math.radians(188), math.radians(352), 13)):
        r0, r1 = 0.90, (0.60, 0.48, 0.68, 0.54)[j % 4]
        c.lay(both(ball, line([(ix + rx * r * math.cos(a), iy + ry * r * math.sin(a)) for r in (r0, (r0 + r1) / 2, r1)], [13, 8, 1])), (104, 104, 104), (255, 0, 0), 0.75)
    if e.get("fine"):
        # A paler ring round the pupil, open above.
        ring = ImageChops.subtract(oval(0, 0, rx * 0.44, ry * 0.52), oval(0, ry * 0.05, rx * 0.36, ry * 0.45))
        c.lay(both(ring, ball).filter(ImageFilter.GaussianBlur(2)), (214, 214, 214), (255, 0, 0), 0.55)
    c.lay(oval(0, ry * 0.02, rx * 0.27, ry * 0.36).filter(ImageFilter.GaussianBlur(2)), (34, 34, 34), (255, 0, 0))
    c.lay(both(ImageChops.subtract(ball, oval(0, ry * 0.05, rx * 0.87, ry * 0.93)), ball), (36, 36, 36), (255, 0, 0), 0.95)
    # The lid's shadow on the white and the iris.
    c.lay(both(both(white, ImageChops.invert(ball)), c.shape(at([(-300, 200), (300, 200), (300, 78), (110, 92), (-90, 92), (-300, 70)]))), "#b9b2cc", strength=0.8)
    c.lay(line(lift(e["side"][0]), e["side"][1]), DARK)
    c.lay(line(lift(e["under"][0]), e["under"][1]), DARK, strength=0.85)
    for pts in e.get("lashes", ()):
        c.lay(line(lift(pts), [15, 9, 1]), DARK)
    edge = np.array(down(e["lash"]), float)
    c.lay(c.shape(at(np.vstack([spline(edge[:7], 50), spline(edge[6:], 40)]))), DARK)
    if e.get("fine"):
        for pts in e["flicks"]:
            c.lay(line(down(pts), [26, 14, 1]), DARK)
        # The lid's lower edge is warmer where the skin shines through.
        rim = np.array(down(e["lash"]), float)[[11, 10, 9, 8, 7]] + [0, 7]
        c.lay(both(line(rim, [2, 10, 12, 12, 2]), c.shape(at(np.vstack([spline(edge[:7], 50), spline(edge[6:], 40)])))), "#7a3a34", strength=0.85)
        c.lay(oval(-m * rx * 0.44, ry * 0.42 - lid * 0.8, 29, 35), "#ffffff")
        c.lay(oval(m * rx * 0.44, -ry * 0.50 + rise * 0.6, 14, 17), "#ffffff", strength=0.85)
        return
    # The light falls from the same side in both eyes.
    c.lay(oval(-m * rx * 0.5, ry * 0.5 - lid * 0.8, 21, 25), "#ffffff")
    c.lay(oval(m * rx * 0.46, -ry * 0.56 + rise * 0.6, 10, 12), "#ffffff", strength=0.9)


def paint(look, shut=False, mood=None):
    c = Canvas()
    f = {**FACES[look], **(MOODS[mood] if mood else {})}
    for k in {"w", "up", "low", "iris"} & f.keys():
        f[k] *= 1.12
    f["y"] -= 0.003
    # A breath of red on the cheeks.
    for m in (-1, 1):
        blush = c.shape(disc(m * 0.050, 0.064, 0.013, 0.005)).filter(ImageFilter.GaussianBlur(34))
        c.lay(blush, "#e0705c", strength=f.get("blush", 0.2))
    for m in (-1, 1):
        if "eyes" in f:
            drawn_eye(c, m, f["x"], f["y"], f["eyes"], shut, f.get("brows", (0, 0, 0)), f.get("lid", 0), f.get("rise", 0), f.get("squeeze", 0))
            continue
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
    if f.get("nose") == "drawn":
        # One pen stroke down the far side of the tip, and a wedge of shade beside it.
        c.lay(c.shape([(0.0012, 0.0760), (0.0050, 0.0640), (0.0030, 0.0606), (0.0002, 0.0600), (0.0016, 0.0650)]), (168, 168, 168), SKIN, 0.75)
        c.lay(c.shape(stroke([(-0.0030, 0.0606), (0.0004, 0.0594), (0.0036, 0.0612)], [0.0002, 0.0013, 0.0003])), (84, 84, 84), SKIN)
    if f.get("nose") == "strong":
        # A grown man's: the bridge begins under the brow, a broad flat shade beside it, the wing and the tip in line.
        c.lay(c.shape([(0.0040, 0.0960), (0.0058, 0.0890), (0.0050, 0.0780), (0.0022, 0.0780)]), (172, 172, 172), SKIN, 0.36)
        c.lay(c.shape([(0.0050, 0.0780), (0.0078, 0.0650), (0.0052, 0.0596), (0.0004, 0.0592), (0.0026, 0.0660), (0.0022, 0.0780)]), (172, 172, 172), SKIN, 0.75)
        c.lay(c.shape(stroke([(-0.0050, 0.0606), (-0.0008, 0.0586), (0.0044, 0.0594), (0.0074, 0.0628)], [0.0002, 0.0017, 0.0014, 0.0003])), (84, 84, 84), SKIN)
    if f.get("lines") == "lean":
        # A stroke under each eye.
        for m in (-1, 1):
            c.lay(c.shape(stroke([(m * 0.0230, 0.0765), (m * 0.0320, 0.0735), (m * 0.0410, 0.0750)], [0.0002, 0.0006, 0.0002])), (160, 160, 160), SKIN, 0.4)
    if f.get("lines") == "worn":
        # Fifty years: hollow cheeks in flat shade, a stroke from the nose, one under each eye, one on the brow.
        for m in (-1, 1):
            c.lay(c.shape([(m * 0.0740, 0.0760), (m * 0.0600, 0.0640), (m * 0.0490, 0.0480), (m * 0.0620, 0.0590)]), (168, 168, 168), SKIN, 0.55)
            c.lay(c.shape(stroke([(m * 0.0125, 0.0600), (m * 0.0190, 0.0530), (m * 0.0205, 0.0440)], [0.0002, 0.0011, 0.0002])), (112, 112, 112), SKIN, 0.9)
            c.lay(c.shape(stroke([(m * 0.0230, 0.0770), (m * 0.0340, 0.0735), (m * 0.0450, 0.0760)], [0.0002, 0.0009, 0.0002])), (128, 128, 128), SKIN, 0.8)
        c.lay(c.shape(stroke([(0.0060, 0.1130), (0.0052, 0.1200), (0.0068, 0.1270)], [0.0002, 0.0011, 0.0002])), (112, 112, 112), SKIN, 0.8)
    if f.get("lines") == "kind":
        # Seventy years of smiling: a stroke beside the mouth, one at the outer corner of each eye. No more.
        for m in (-1, 1):
            c.lay(c.shape(stroke([(m * 0.0155, 0.0585), (m * 0.0212, 0.0525), (m * 0.0230, 0.0465)], [0.0002, 0.0011, 0.0002])), (132, 132, 132), SKIN, 0.85)
            c.lay(c.shape(stroke([(m * 0.0600, 0.0875), (m * 0.0650, 0.0850), (m * 0.0690, 0.0810)], [0.0002, 0.0010, 0.0002])), (112, 112, 112), SKIN, 0.85)
    if f.get("hard"):
        # Deeper beside the mouth, two creases where the brows meet, one under the lip's corner.
        for m in (-1, 1):
            c.lay(c.shape(stroke([(m * 0.0135, 0.0605), (m * 0.0205, 0.0530), (m * 0.0228, 0.0430), (m * 0.0215, 0.0365)], [0.0003, 0.0019, 0.0016, 0.0002])), (88, 88, 88), SKIN, 0.95)
            c.lay(c.shape(stroke([(m * 0.0046, 0.1010), (m * 0.0058, 0.1075), (m * 0.0050, 0.1130)], [0.0002, 0.0015, 0.0002])), (92, 92, 92), SKIN, 0.9)
    if f.get("freckles"):
        rng = np.random.default_rng(5)
        for m in (-1, 1):
            for _ in range(11):
                x, y, r = m * rng.uniform(0.012, 0.060), rng.uniform(0.056, 0.071), rng.uniform(0.0008, 0.0014)
                c.lay(c.shape(disc(x, y, r, r)), (128, 128, 128), SKIN, 0.75)
    if f.get("cut"):
        # Across the bridge of the nose, long healed.
        c.lay(c.shape(stroke([(0.0250, 0.0800), (0.0040, 0.0765), (-0.0205, 0.0685)], [0.0003, 0.0036, 0.0003])), (222, 222, 222), SKIN)
        c.lay(c.shape(stroke([(0.0255, 0.0788), (0.0040, 0.0750), (-0.0210, 0.0672)], [0.0002, 0.0019, 0.0002])), (92, 92, 92), SKIN)
    if f.get("scar"):
        # An old cut through the left brow, bare of hair, and its end on the cheekbone.
        c.lay(c.shape(stroke([(0.0560, 0.1300), (0.0495, 0.1170), (0.0470, 0.1085)], [0.0008, 0.0042, 0.0018])), (222, 222, 222), SKIN)
        c.lay(c.shape(stroke([(0.0578, 0.1290), (0.0512, 0.1165), (0.0484, 0.1080)], [0.0002, 0.0018, 0.0002])), (92, 92, 92), SKIN)
        c.lay(c.shape(stroke([(0.0475, 0.0745), (0.0448, 0.0690), (0.0436, 0.0600)], [0.0003, 0.0025, 0.0002])), (92, 92, 92), SKIN)
    line, corner = (84, 84, 84), 0.0165
    if f["mouth"] == "smile":
        m = [(-corner * 0.72, 0.0407), (-corner * 0.35, 0.0377), (corner * 0.35, 0.0377), (corner * 0.72, 0.0407)]
        opened = np.vstack([spline(m, 30), spline([m[-1], (0.004, 0.0333), (-0.004, 0.0333), m[0]], 30)])
        c.lay(c.shape(opened), "#a8444a")
        c.lay(ImageChops.multiply(c.shape(opened), c.shape(disc(0, 0.0333, 0.006, 0.0022))), "#e08a84")
        c.lay(c.shape(stroke([(-corner * 0.85, 0.0419), *m[1:3], (corner * 0.85, 0.0419)], [0.0004, 0.0013, 0.0013, 0.0004])), line, SKIN)
    elif f["mouth"] in ("set", "wince", "glad"):
        # An open mouth: its upper line bends one way and its lower another; dark inside, teeth above, a tongue below.
        top, low, teeth = {
            "set": ([(-0.0098, 0.0372), (-0.0040, 0.0386), (0.0044, 0.0384), (0.0104, 0.0362)], [(0.0060, 0.0332), (-0.0052, 0.0338)], 1.0),
            "wince": ([(-0.0104, 0.0350), (-0.0046, 0.0384), (0.0034, 0.0376), (0.0096, 0.0354)], [(0.0052, 0.0312), (-0.0062, 0.0310)], 0.42),
            "glad": ([(-0.0132, 0.0410), (-0.0054, 0.0381), (0.0058, 0.0381), (0.0140, 0.0416)], [(0.0062, 0.0322), (-0.0050, 0.0322)], 0.34),
        }[f["mouth"]]
        inside = c.shape(np.vstack([spline(top, 30), spline([top[-1], *low, top[0]], 30)]))
        c.lay(inside, "#6e2a33")
        if teeth < 1:
            c.lay(ImageChops.multiply(inside, c.shape(disc(0.0004, low[0][1] - 0.0002, 0.0052, 0.0022))), "#c9686a")
        white = np.array(top) - [0, 0.0009]
        c.lay(ImageChops.multiply(inside, c.shape(np.vstack([spline(np.array(top) + [0, 0.001], 30), spline(white - [0, 0.0052 * teeth], 30)[::-1]]))), "#f4ecea")
        if teeth == 1:  # clenched: the two rows meet in a line
            c.lay(ImageChops.multiply(inside, c.shape(stroke(np.array(top) - [0, 0.0027], [0.0004, 0.0007, 0.0004]))), "#7d4a50")
        c.lay(c.shape(stroke(top, [0.0005, 0.0015, 0.0015, 0.0005])), (60, 60, 60), SKIN)
        c.lay(c.shape(stroke([(low[0][0] - 0.001, low[0][1] - 0.0002), (0, low[0][1] - 0.0008), (low[1][0] + 0.001, low[1][1] - 0.0002)], [0.0003, 0.0011, 0.0003])), (88, 88, 88), SKIN)
    elif f["mouth"] == "still":
        # Two short strokes that hardly bend and barely touch, and the shade under the lower lip.
        # Finer faces keep it level: ends that hang look cross.
        end = 0.0390 if EYES.get(f.get("eyes"), {}).get("fine") else 0.0374
        for m in (-1, 1):
            c.lay(c.shape(stroke([(m * 0.0102 * f.get("wide", 1), end + (f.get("smirk", 0) if m > 0 else 0)), (m * 0.0050 * f.get("wide", 1), 0.0383), (0.0, 0.0376)], [0.0004, 0.0014, 0.0007])), (74, 74, 74), SKIN)
        c.lay(c.shape(stroke([(-0.0042, 0.0312), (0, 0.0308), (0.0042, 0.0312)], [0.0002, 0.0010, 0.0002])), (150, 150, 150), SKIN, 0.6)
    elif f["mouth"] == "soft":
        # Closed and at ease: one thin line, nearly level, that rises a little (`smile`) and fades out before its corners could curl.
        wide, tip = 0.0112 * f.get("wide", 1), f.get("smile", 0)
        c.lay(c.shape(stroke([(-wide, 0.0379 + tip * 0.8), (-wide * 0.5, 0.0377 + tip * 0.26), (0, 0.0376), (wide * 0.5, 0.0377 + tip * 0.30), (wide, 0.0379 + tip)], [0.0002, 0.0012, 0.0015, 0.0012, 0.0002])), (78, 78, 78), SKIN)
        c.lay(c.shape(stroke([(-0.0040, 0.0315), (0, 0.0311), (0.0040, 0.0315)], [0.0002, 0.0010, 0.0002])), (150, 150, 150), SKIN, 0.6)
    elif f["mouth"] == "firm":
        c.lay(c.shape(stroke([(-corner * 0.8, 0.0377), (-0.003, 0.0369), (0.006, 0.0374), (corner * 0.86, 0.0403)], [0.0007, 0.0014, 0.0013, 0.0006])), (70, 70, 70), SKIN)
        c.lay(c.shape(stroke([(-0.005, 0.0310), (0, 0.0303), (0.005, 0.0310)], [0.0002, 0.001, 0.0002])), (150, 150, 150), SKIN, 0.7)
    else:
        c.lay(c.shape(stroke([(-corner * 0.66 * f.get("wide", 1), 0.0387 + f.get("smile", 0)), (-0.003, 0.0374), (0.003, 0.0374), (corner * 0.7 * f.get("wide", 1), 0.0392 + f.get("smile", 0))], [0.0003, 0.0012, 0.0012, 0.0003])), line, SKIN)
        c.lay(c.shape(stroke([(-0.005, 0.0317), (0, 0.0311), (0.005, 0.0317)], [0.0002, 0.001, 0.0002])), (155, 155, 155), SKIN, 0.7)
    if EYES.get(f.get("eyes"), {}).get("fine") and f["mouth"] in ("still", "soft", "calm", "smile"):
        # From the side only the corner of the mouth is left to see: a short dark line there.
        for m in (-1, 1):
            if f["mouth"] == "still":
                x, y = 0.0102 * f.get("wide", 1), end + (f.get("smirk", 0) if m > 0 else 0)
            elif f["mouth"] == "soft":
                x, y = wide * 0.96, 0.0379 + tip * (0.95 if m > 0 else 0.75)
            elif f["mouth"] == "calm":
                x, y = corner * 0.68 * f.get("wide", 1), 0.0389 + f.get("smile", 0)
            else:
                x, y = corner * 0.85, 0.0419
            c.lay(c.shape(stroke([(m * (x - 0.0036), y + (0.0 if f["mouth"] == "still" else -0.0010)), (m * (x - 0.0006), y), (m * (x + 0.0013), y + (0.0002 if f["mouth"] == "still" else 0.0 if f["mouth"] == "soft" else 0.0010))], [0.0003, 0.0007 if f["mouth"] == "soft" else 0.0015, 0.0004])), (52, 52, 52), SKIN)
    small = [i.resize(OUT, Image.Resampling.LANCZOS) for i in (c.rgb, c.mask, c.alpha)]
    return small


def face_part(look, shut=False, net=(57, 45), mood=None):
    part = Part(Atlas(1024, 1024))
    patch = part.atlas.patch(*OUT)
    patch.rgb, patch.mask, patch.alpha = paint(look, shut, mood)
    # The colour runs on under the clear parts, so the edges stay clean.
    x = np.linspace(-W / 2, W / 2, net[0])
    h = np.linspace(LOW + H, LOW, net[1])
    xx, hh = np.meshgrid(x, h)
    z = front_of_face(xx, hh)
    p = np.stack([xx, hh + CHIN, z + 0.0009], -1)
    part.grid(p, patch, "head", away=(0, CHIN + 0.09, -0.2))
    # Past the side of the head there is nothing to paint on.
    return part
