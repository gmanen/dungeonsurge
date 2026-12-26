"""Faces: eyes, brows and mouth painted on a thin skin over the head. Red is the eyes' colour, green the hair's."""

import math

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

from body import CHIN, MOUTH, front_of_face, mouth, round_face, smooth
from mesh import Atlas, Part, spline

W, H = 0.152, 0.13  # what the picture covers, in metres
LOW = 0.022  # its lower edge, above the chin
PX = 2600 / W  # drawn large, then made smaller
SIZE = (2600, round(H * PX))
SOFT = 2600 / 1400  # the blurs below are in pixels of a picture 1400 wide
OUT = (1012, 1000)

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
# Drawn in depth, for a face that fills the screen (`deep_eye`). `lid`: the lower edge of the upper lid, from the nose
# outwards; `foot`: the lower lid, from outside back to the nose. `heavy`: how thick the lashes are at two thirds of their
# way. `iris`: its middle, half its width and height: an upright oval with white on both sides. `second`: the colour it
# turns to at its foot. `points`: where groups of lashes leave the lid, 0 to 1 along it, how far they reach and how wide
# they are. `ticks`: the same for the lower lid, from outside.
# Long and level under a heavy lid: sure of herself. Wine red that turns to copper.
EYES["tender"] = {
    "deep": True,
    "size": 0.0256,
    "tall": 1.10,
    "lid": [(-244, -6), (-198, 48), (-112, 86), (4, 100), (122, 98), (214, 74), (272, 34)],
    "foot": [(258, 6), (228, -46), (166, -106), (70, -140), (-50, -140), (-138, -108), (-202, -48)],
    "heavy": 86,
    "iris": (0, 22, 168, 166),
    "second": "#cf4a36",
    "fold": ([(-150, 152), (-40, 198), (100, 214), (232, 184)], [1, 8, 10, 1]),
    "brow": ([(-236, 230), (-104, 266), (90, 282), (302, 234)], [20, 36, 28, 3]),
    "points": [(1.0, (84, 34), 50), (0.90, (84, 62), 44), (0.78, (62, 66), 30)],
    "ticks": [(0.10, (30, -22), 13), (0.26, (22, -30), 11)],
    "shut": ([(-250, -8), (-120, -66), (44, -80), (194, -52), (296, 8)], [6, 22, 34, 30, 4]),
}
# Eager: tall and round, the lid far above the pupil and the lower one pushed up a little by the smile. Raised soft brows.
EYES["eager"] = {
    "deep": True,
    "neat": True,
    "size": 0.0262,
    "tall": 1.17,
    "lid": [(-231, 29), (-185, 115), (-98, 166), (6, 180), (117, 160), (197, 103), (243, 29)],
    "foot": [(236, -14), (222, -48), (166, -82), (55, -109), (-55, -109), (-160, -72), (-215, -24)],
    "heavy": 66,
    "iris": (-7, 24, 144, 170),
    "second": "#f6bf3c",
    "ramp": [(0, "#4e1f12"), (0.22, "#74300f"), (0.40, "#b85a12"), (0.55, "#e6951f"), (0.74, "#fbc842"), (1, "#ffe888")],
    "fold": ([(-185, 194), (-80, 250), (37, 262), (160, 238), (234, 184)], [1, 7, 10, 7, 1]),
    "brow": ([(-228, 392), (-98, 409), (74, 394), (264, 329)], [8, 26, 24, 3]),
    "points": [(1.0, (70, 26), 34), (0.90, (72, 48), 32), (0.76, (54, 62), 24)],
    "ticks": [(0.12, (26, -20), 12), (0.30, (16, -28), 10)],
    "shut": ([(-256, -14), (-122, -62), (42, -74), (194, -48), (294, 4)], [6, 22, 32, 28, 4]),
}
# Tall, round and wide open under high thin brows. Amber that turns to yellow gold.
EYES["curious"] = {
    "deep": True,
    "size": 0.0262,
    "tall": 1.17,
    "lid": [(-218, 0), (-178, 62), (-100, 98), (4, 110), (112, 102), (194, 70), (242, 20)],
    "foot": [(230, -4), (204, -62), (148, -118), (62, -150), (-42, -150), (-126, -118), (-182, -56)],
    "heavy": 74,
    "iris": (0, 8, 154, 158),
    "second": "#f6c040",
    "fold": ([(-128, 172), (-30, 210), (90, 212), (206, 172)], [1, 8, 9, 1]),
    "brow": ([(-196, 264), (-78, 304), (86, 306), (266, 246)], [14, 25, 20, 3]),
    "points": [(1.0, (70, 20), 44), (0.88, (70, 54), 38), (0.74, (48, 62), 26)],
    "ticks": [(0.12, (26, -20), 12), (0.30, (16, -28), 10)],
    "shut": ([(-226, -4), (-112, -66), (36, -82), (172, -54), (268, 8)], [5, 20, 30, 26, 4]),
}
# A man who squints a little into the wind: small, level and sharp, the brow close over it. Green that turns to moss gold.
EYES["fierce"] = {
    "deep": True,
    "size": 0.0244,
    "tall": 1.02,
    "lid": [(-238, -26), (-190, 34), (-104, 72), (6, 90), (122, 97), (212, 86), (270, 54)],
    "foot": [(252, 14), (222, -44), (160, -98), (62, -128), (-50, -126), (-138, -96), (-200, -56)],
    "heavy": 62,
    "iris": (2, 10, 152, 160),
    "second": "#a9bf4c",
    "fold": ([(-150, 138), (-40, 162), (90, 170), (226, 152)], [1, 8, 9, 1]),
    "brow": ([(-296, 176), (-130, 198), (100, 232), (336, 196)], [40, 74, 60, 5]),
    "points": [(1.0, (54, 24), 40)],
    "shut": ([(-246, -22), (-116, -62), (44, -70), (190, -40), (284, 14)], [5, 20, 28, 24, 4]),
}
# Tired and patient: the lid hangs at its outer end, under heavy brows that hang there too. Hazel that turns to amber.
EYES["weary"] = {
    "deep": True,
    "size": 0.0240,
    "tall": 1.02,
    "lid": [(-234, 6), (-186, 54), (-100, 80), (6, 85), (118, 74), (206, 44), (262, -4)],
    "foot": [(246, -26), (212, -68), (150, -110), (56, -132), (-52, -130), (-138, -98), (-198, -38)],
    "heavy": 60,
    "iris": (0, -4, 148, 154),
    "second": "#c8964a",
    "fold": ([(-150, 138), (-44, 160), (86, 156), (228, 108)], [1, 9, 10, 1]),
    "brow": ([(-280, 190), (-120, 222), (96, 224), (306, 158)], [54, 84, 66, 8]),
    "points": [(1.0, (46, -6), 38)],
    "shut": ([(-240, 0), (-114, -52), (40, -72), (186, -60), (276, -26)], [5, 20, 28, 24, 4]),
}
# Open and bright: she looks at people. Blue that turns to the green of shallow water.
EYES["sunny"] = {
    "deep": True,
    "size": 0.0262,
    "tall": 1.15,
    "lid": [(-228, -4), (-184, 58), (-102, 98), (4, 112), (116, 107), (204, 78), (258, 30)],
    "foot": [(246, 4), (218, -54), (158, -112), (66, -144), (-46, -144), (-132, -112), (-192, -52)],
    "heavy": 78,
    "iris": (0, 12, 160, 162),
    "second": "#4fb8d2",
    "fold": ([(-140, 164), (-34, 204), (96, 210), (220, 180)], [1, 8, 9, 1]),
    "brow": ([(-232, 240), (-96, 276), (92, 280), (296, 226)], [20, 34, 26, 3]),
    "points": [(1.0, (72, 44), 46), (0.88, (68, 66), 40)],
    "ticks": [(0.12, (26, -22), 12)],
    "shut": ([(-234, -6), (-114, -68), (40, -84), (184, -54), (282, 10)], [5, 21, 32, 28, 4]),
}
# The lid half down, long lashes: awake, but in no hurry to show it. Ice blue that turns to mint.
EYES["drowsy"] = {
    "deep": True,
    "size": 0.0264,
    "tall": 1.06,
    "lid": [(-246, -12), (-198, 34), (-112, 66), (6, 78), (124, 77), (218, 58), (280, 22)],
    "foot": [(264, 0), (232, -50), (168, -106), (70, -138), (-50, -138), (-140, -106), (-206, -52)],
    "heavy": 88,
    "iris": (0, 4, 162, 160),
    "second": "#86d8d4",
    "fold": ([(-160, 138), (-44, 172), (98, 182), (238, 154)], [1, 9, 11, 1]),
    "brow": ([(-252, 208), (-108, 236), (94, 244), (300, 196)], [18, 30, 23, 3]),
    "points": [(1.0, (96, 20), 48), (0.90, (92, 40), 42), (0.79, (66, 50), 28)],
    "ticks": [(0.10, (34, -14), 13)],
    "shut": ([(-252, -12), (-122, -62), (44, -76), (196, -54), (300, -6)], [6, 22, 34, 30, 4]),
}
# Bold and good humoured: wide, the lower lid a little raised, the brows arched like wings. Garnet that turns to ember.
EYES["hearty"] = {
    "deep": True,
    "size": 0.0244,
    "tall": 1.06,
    "lid": [(-232, -8), (-186, 48), (-102, 84), (6, 98), (120, 95), (208, 70), (264, 26)],
    "foot": [(248, -2), (216, -52), (154, -98), (60, -122), (-50, -122), (-136, -94), (-196, -48)],
    "heavy": 60,
    "iris": (0, 6, 150, 156),
    "second": "#dc7434",
    "fold": ([(-150, 142), (-44, 172), (88, 176), (224, 146)], [1, 8, 9, 1]),
    "brow": ([(-284, 176), (-126, 226), (98, 252), (326, 186)], [44, 74, 58, 5]),
    "points": [(1.0, (52, 14), 40)],
    "shut": ([(-240, -8), (-114, -60), (42, -74), (188, -48), (280, 2)], [5, 20, 28, 24, 4]),
}
# Clear and upright, straight brows close above: a man who has sworn something. Deep blue that turns to sky.
EYES["earnest"] = {
    "deep": True,
    "size": 0.0242,
    "tall": 1.07,
    "lid": [(-234, -14), (-188, 44), (-104, 80), (6, 92), (120, 92), (210, 76), (264, 40)],
    "foot": [(248, 6), (218, -50), (156, -104), (60, -134), (-50, -132), (-136, -100), (-198, -52)],
    "heavy": 62,
    "iris": (0, 6, 150, 160),
    "second": "#6fb2e6",
    "fold": ([(-150, 136), (-42, 158), (88, 164), (226, 144)], [1, 8, 9, 1]),
    "brow": ([(-290, 176), (-128, 204), (98, 222), (324, 184)], [48, 74, 56, 5]),
    "points": [(1.0, (50, 20), 38)],
    "shut": ([(-242, -14), (-114, -58), (44, -70), (188, -46), (280, 6)], [5, 20, 28, 24, 4]),
}
# Long, narrow and cool, the lid nearly a straight line that rises outwards. Violet that turns to rose.
EYES["aloof"] = {
    "deep": True,
    "size": 0.0258,
    "tall": 1.06,
    "lid": [(-248, -26), (-202, 28), (-114, 66), (6, 86), (124, 94), (218, 82), (278, 50)],
    "foot": [(262, 14), (232, -42), (168, -100), (70, -134), (-50, -134), (-140, -104), (-206, -58)],
    "heavy": 80,
    "iris": (0, 8, 160, 162),
    "second": "#d48ad0",
    "fold": ([(-156, 134), (-42, 172), (98, 192), (238, 172)], [1, 8, 10, 1]),
    "brow": ([(-256, 194), (-110, 226), (96, 250), (312, 208)], [18, 32, 25, 3]),
    "points": [(1.0, (100, 46), 46), (0.90, (84, 58), 38)],
    "ticks": [(0.10, (32, -12), 12)],
    "shut": ([(-254, -26), (-122, -66), (44, -74), (196, -42), (300, 18)], [6, 22, 33, 29, 4]),
}
# A cat's: broad, the outer corner high, one strong point. Gold that turns to pale brass.
EYES["proud"] = {
    "deep": True,
    "size": 0.0256,
    "tall": 1.10,
    "lid": [(-242, -30), (-196, 36), (-110, 80), (4, 101), (122, 108), (216, 94), (272, 62)],
    "foot": [(256, 24), (228, -36), (164, -98), (68, -136), (-50, -138), (-138, -110), (-202, -64)],
    "heavy": 78,
    "iris": (2, 10, 160, 166),
    "second": "#f4d878",
    "fold": ([(-150, 152), (-40, 192), (98, 212), (234, 194)], [1, 8, 10, 1]),
    "brow": ([(-280, 190), (-116, 226), (104, 262), (326, 216)], [24, 44, 34, 3]),
    "points": [(1.0, (106, 58), 54), (0.86, (70, 66), 34)],
    "ticks": [(0.10, (32, -8), 13)],
    "shut": ([(-248, -28), (-120, -70), (42, -80), (194, -44), (300, 26)], [6, 22, 33, 29, 4]),
}
# An old woman's: soft lids that fold twice and hang a little outside, the lower one lifted by a smile. Blue that turns to grey.
EYES["kindly"] = {
    "deep": True,
    "size": 0.0248,
    "tall": 1.05,
    "lid": [(-234, 4), (-188, 58), (-104, 90), (4, 98), (116, 88), (206, 56), (260, 6)],
    "foot": [(244, -16), (212, -58), (152, -100), (60, -122), (-50, -122), (-134, -92), (-196, -40)],
    "heavy": 58,
    "iris": (0, 4, 152, 156),
    "second": "#a9c4d4",
    "fold": ([(-168, 148), (-46, 182), (92, 178), (250, 118)], [2, 10, 11, 2]),
    "brow": ([(-226, 226), (-94, 260), (90, 262), (290, 204)], [16, 28, 22, 3]),
    "points": [(1.0, (52, -4), 34)],
    "shut": ([(-240, 0), (-116, -58), (38, -76), (184, -58), (276, -18)], [5, 18, 27, 23, 3]),
}
# Quick and clear, the corner a little up: a scout who has seen it before the others. Leaf green that turns to yellow.
EYES["brisk"] = {
    "deep": True,
    "size": 0.0258,
    "tall": 1.13,
    "lid": [(-232, -16), (-188, 46), (-106, 88), (2, 106), (118, 106), (206, 86), (258, 48)],
    "foot": [(246, 12), (218, -48), (158, -108), (66, -142), (-48, -142), (-134, -112), (-194, -58)],
    "heavy": 72,
    "iris": (2, 10, 154, 162),
    "second": "#c9d04e",
    "fold": ([(-142, 156), (-36, 194), (94, 206), (220, 184)], [1, 8, 9, 1]),
    "brow": ([(-244, 214), (-100, 252), (96, 274), (308, 226)], [22, 38, 30, 3]),
    "points": [(1.0, (84, 48), 46), (0.87, (62, 62), 34)],
    "ticks": [(0.11, (28, -16), 12)],
    "shut": ([(-238, -16), (-116, -68), (42, -80), (188, -48), (286, 18)], [5, 21, 31, 27, 4]),
}
# Half amused by all of it: the upper lid low, the lower one raised, one long level line. Green that turns to sea glass.
EYES["roguish"] = {
    "deep": True,
    "size": 0.0246,
    "tall": 1.03,
    "lid": [(-238, -10), (-190, 38), (-104, 70), (6, 82), (122, 82), (212, 64), (270, 26)],
    "foot": [(252, 0), (220, -46), (158, -92), (62, -116), (-50, -116), (-138, -90), (-200, -46)],
    "heavy": 66,
    "iris": (0, 2, 150, 154),
    "second": "#8fcfa6",
    "fold": ([(-154, 134), (-44, 162), (92, 168), (230, 140)], [1, 8, 9, 1]),
    "brow": ([(-280, 178), (-124, 216), (98, 246), (322, 190)], [36, 60, 46, 4]),
    "points": [(1.0, (62, 14), 42), (0.88, (48, 40), 28)],
    "shut": ([(-246, -10), (-116, -58), (44, -70), (192, -46), (286, 4)], [5, 20, 29, 25, 4]),
}
# An elf's: long and narrow, the inner corner deep, the outer one high; she measures how far it is. Green that turns to gold.
EYES["wary"] = {
    "deep": True,
    "size": 0.0256,
    "tall": 1.05,
    "lid": [(-256, -40), (-204, 20), (-114, 64), (6, 86), (124, 96), (220, 86), (284, 58)],
    "foot": [(268, 24), (236, -34), (170, -92), (70, -126), (-50, -128), (-142, -102), (-212, -66)],
    "heavy": 74,
    "iris": (2, 8, 154, 158),
    "second": "#d6c25c",
    "fold": ([(-156, 130), (-42, 170), (98, 192), (240, 176)], [1, 8, 10, 1]),
    "brow": ([(-272, 178), (-116, 212), (100, 250), (322, 220)], [24, 44, 34, 3]),
    "points": [(1.0, (96, 58), 48), (0.88, (70, 60), 32)],
    "ticks": [(0.10, (32, -6), 12)],
    "shut": ([(-262, -40), (-124, -72), (44, -76), (198, -36), (308, 30)], [6, 22, 32, 28, 4]),
}
# A huntress: the same, larger. Long like a leaf, nearly level below, cut off by a straight lid that climbs to a sharp outer corner;
# a long straight brow close over it. Deep fir green that opens into young grass.
EYES["keen"] = {
    "deep": True,
    "neat": True,
    "size": 0.0272,
    "tall": 1.10,
    "lid": [(-262, -46), (-206, 34), (-114, 92), (6, 118), (128, 124), (224, 106), (292, 72)],
    "foot": [(274, 34), (240, -30), (172, -88), (68, -118), (-54, -116), (-148, -92), (-220, -66)],
    "heavy": 72,
    "iris": (4, 14, 158, 170),
    "second": "#c9d468",
    "ramp": [(0, "#12302a"), (0.22, "#1a4a35"), (0.40, "#2a7646"), (0.56, "#56a24a"), (0.76, "#a6c958"), (1, "#eef0a4")],
    "fold": ([(-150, 152), (-40, 200), (104, 218), (246, 196)], [1, 8, 10, 1]),
    "brow": ([(-262, 236), (-112, 262), (110, 302), (330, 280)], [22, 44, 34, 3]),
    "points": [(1.0, (104, 62), 46), (0.88, (76, 64), 32)],
    "ticks": [(0.10, (34, -4), 12)],
    "shut": ([(-262, -40), (-124, -72), (44, -76), (198, -36), (308, 30)], [6, 22, 32, 28, 4]),
}
# Large and bright with a sly tilt, wide awake for whatever lies about unwatched. Violet that turns to pink.
EYES["impish"] = {
    "deep": True,
    "size": 0.0262,
    "tall": 1.16,
    "lid": [(-222, -22), (-180, 44), (-102, 90), (2, 110), (114, 110), (200, 88), (250, 48)],
    "foot": [(238, 14), (210, -48), (152, -110), (64, -146), (-44, -148), (-128, -120), (-186, -66)],
    "heavy": 76,
    "iris": (2, 10, 156, 162),
    "second": "#f29ac4",
    "fold": ([(-134, 164), (-32, 204), (94, 212), (214, 186)], [1, 8, 9, 1]),
    "brow": ([(-212, 236), (-84, 282), (92, 298), (284, 244)], [16, 30, 24, 3]),
    "points": [(1.0, (90, 60), 48), (0.88, (64, 70), 36)],
    "ticks": [(0.12, (26, -14), 12)],
    "shut": ([(-230, -20), (-114, -72), (38, -84), (178, -48), (274, 20)], [5, 21, 31, 27, 4]),
}
# Warm and wide awake, a little tired below: a high round arch and a soft double line under it. Cornflower that pales.
EYES["caring"] = {
    "deep": True,
    "neat": True,
    "size": 0.0284,
    "tall": 1.14,
    "lid": [(-236, -4), (-190, 56), (-104, 98), (4, 108), (122, 92), (216, 44), (280, -24)],
    "foot": [(268, -54), (226, -88), (158, -118), (60, -134), (-50, -130), (-136, -98), (-196, -44)],
    "heavy": 66,
    "iris": (2, 8, 164, 174),
    "second": "#a9d2f2",
    "ramp": [(0, "#26345e"), (0.22, "#34508c"), (0.42, "#5179b8"), (0.60, "#7ea6d8"), (0.80, "#a4c8ee"), (1, "#c6e0fa")],
    "fold": ([(-150, 144), (-40, 184), (100, 180), (250, 108)], [1, 9, 10, 1]),
    "under": ([(-120, -178), (10, -196), (132, -176)], [1, 6, 1]),
    "brow": ([(-230, 262), (-96, 290), (94, 278), (290, 200)], [20, 40, 32, 3]),
    "points": [(1.0, (62, -18), 40), (0.88, (62, 34), 30)],
    "shut": ([(-244, 6), (-118, -58), (42, -80), (190, -66), (286, -30)], [5, 20, 30, 26, 4]),
}
# Whoever comes in is welcome: large and clear under a long soft arch, its outer end lifted, long lashes. Deep blue that opens to sky.
EYES["gracious"] = {
    "deep": True,
    "neat": True,
    "size": 0.0280,
    "tall": 1.16,
    "lid": [(-238, -14), (-194, 60), (-108, 114), (0, 130), (120, 119), (214, 76), (278, 14)],
    "foot": [(264, -22), (226, -72), (158, -116), (60, -138), (-50, -134), (-136, -102), (-196, -48)],
    "heavy": 62,
    "iris": (2, 10, 164, 184),
    "second": "#8fd0f4",
    "pool": "#e4f5ff",  # the light at the foot of the iris, else that of a candle
    "ramp": [(0, "#1d2c5c"), (0.22, "#274a94"), (0.42, "#3a70c0"), (0.60, "#5f9fdf"), (0.80, "#93c9f2"), (1, "#c4e6fb")],
    "fold": ([(-146, 166), (-36, 204), (100, 206), (240, 154)], [1, 8, 9, 1]),
    "brow": ([(-232, 262), (-96, 312), (92, 318), (292, 240)], [24, 42, 32, 3]),
    "points": [(1.0, (78, 34), 46), (0.88, (66, 58), 36), (0.76, (44, 58), 24)],
    "ticks": [(0.10, (28, -20), 12)],
    "shut": ([(-240, -8), (-116, -66), (42, -82), (190, -56), (288, 4)], [5, 21, 32, 28, 4]),
}
# He has seen it before and it is all right: heavy soft lids, wide irises that hardly move. Dark brown, honey below.
EYES["patient"] = {
    "deep": True,
    "size": 0.0240,
    "tall": 1.02,
    "lid": [(-232, 8), (-186, 58), (-102, 82), (4, 86), (114, 76), (202, 46), (256, 0)],
    "foot": [(240, -22), (208, -62), (148, -104), (56, -126), (-50, -126), (-134, -94), (-194, -36)],
    "heavy": 56,
    "iris": (0, -2, 152, 154),
    "second": "#b9803c",
    "fold": ([(-170, 134), (-46, 162), (88, 160), (244, 104)], [2, 11, 12, 2]),
    "brow": ([(-272, 206), (-118, 240), (96, 238), (304, 172)], [42, 68, 54, 6]),
    "points": [(1.0, (44, -6), 34)],
    "shut": ([(-238, 2), (-114, -52), (38, -72), (182, -60), (270, -22)], [5, 19, 27, 23, 4]),
}
# He stands before others, and has decided to like them: calm, a level lid that hangs a little at its outer end,
# large quiet irises. Moss green, with light the colour of dry grass below.
EYES["shelter"] = {
    "deep": True,
    "size": 0.0240,
    "tall": 1.03,
    "lid": [(-240, 10), (-194, 58), (-108, 80), (4, 86), (118, 82), (210, 54), (268, 4)],
    "foot": [(250, -20), (218, -64), (152, -104), (56, -124), (-52, -122), (-138, -92), (-200, -36)],
    "heavy": 66,
    "iris": (0, 0, 150, 154),
    "second": "#a9b86a",
    "fold": ([(-168, 134), (-46, 160), (92, 160), (246, 114)], [2, 10, 11, 2]),
    "brow": ([(-296, 190), (-126, 224), (98, 236), (318, 176)], [50, 78, 62, 6]),
    "points": [(1.0, (52, -2), 38)],
    "shut": ([(-246, -2), (-116, -56), (40, -74), (188, -56), (282, -12)], [6, 21, 29, 24, 4]),
}
# At ease with fire: a lazy upper lid with its height at the outer side. Amber that goes to yellow, like an ember blown on.
EYES["ember"] = {
    "deep": True,
    "size": 0.0244,
    "tall": 1.04,
    "lid": [(-238, -18), (-190, 30), (-104, 64), (6, 82), (124, 88), (216, 72), (272, 34)],
    "foot": [(254, 4), (222, -46), (158, -96), (60, -120), (-50, -120), (-138, -94), (-200, -52)],
    "heavy": 64,
    "iris": (0, 2, 150, 154),
    "second": "#f2c04a",
    "fold": ([(-150, 126), (-40, 154), (92, 168), (230, 150)], [1, 8, 9, 1]),
    "brow": ([(-280, 188), (-122, 222), (100, 248), (322, 202)], [36, 62, 48, 4]),
    "points": [(1.0, (72, 26), 42)],
    "ticks": [(0.11, (26, -14), 11)],
    "shut": ([(-242, -16), (-114, -62), (44, -74), (190, -44), (284, 14)], [5, 20, 30, 26, 4]),
}
# He looks down his nose at the weather: long, narrow, cut off flat by the lid, a small sharp pupil. Turquoise and white ice.
EYES["storm"] = {
    "deep": True,
    "size": 0.0246,
    "tall": 0.98,
    "lid": [(-244, -30), (-196, 20), (-108, 54), (6, 70), (124, 74), (216, 60), (274, 28)],
    "foot": [(256, 0), (224, -46), (160, -90), (62, -112), (-50, -112), (-140, -88), (-204, -56)],
    "heavy": 58,
    "iris": (0, -2, 142, 148),
    "second": "#c2f2ee",
    "fold": ([(-156, 112), (-42, 140), (94, 150), (234, 124)], [2, 9, 10, 1]),
    "brow": ([(-286, 158), (-128, 202), (98, 248), (330, 208)], [46, 78, 60, 4]),
    "points": [(1.0, (60, 20), 40)],
    "shut": ([(-248, -30), (-116, -64), (44, -70), (190, -44), (286, 8)], [5, 20, 28, 24, 4]),
}
# Says nothing: a level lid, a still iris that the lid half hides, no curl to the lashes. Dark red with a rust glow below.
EYES["silent"] = {
    "deep": True,
    "size": 0.0250,
    "tall": 1.04,
    "lid": [(-250, -14), (-204, 34), (-114, 66), (4, 78), (122, 80), (216, 66), (276, 34)],
    "foot": [(260, 2), (228, -48), (164, -100), (66, -126), (-50, -126), (-140, -100), (-206, -54)],
    "heavy": 76,
    "iris": (0, 0, 156, 158),
    "second": "#d8584a",
    "fold": ([(-154, 124), (-42, 152), (96, 160), (234, 136)], [1, 8, 9, 1]),
    "brow": ([(-268, 184), (-114, 208), (98, 226), (314, 186)], [24, 42, 33, 3]),
    "points": [(1.0, (80, 26), 44)],
    "ticks": [(0.09, (28, -16), 11)],
    "shut": ([(-256, -14), (-122, -62), (42, -74), (194, -48), (294, 4)], [6, 22, 32, 28, 4]),
}
# A man who has never waited to be asked: long and low, the upper lid one straight stroke with a corner in it, the iris cut off
# above and below, a thick brow right on top of it. Leaf green that turns to moss gold.
EYES["dauntless"] = {
    "deep": True,
    "neat": True,
    "size": 0.0250,
    "tall": 1.06,
    "lid": [(-256, -34), (-204, 32), (-112, 74), (6, 98), (128, 108), (222, 92), (278, 40)],
    "foot": [(268, -8), (232, -50), (166, -88), (66, -108), (-54, -106), (-146, -84), (-216, -54)],
    "heavy": 58,
    "iris": (2, 8, 144, 158),
    "second": "#a9bf4c",
    "ramp": [(0, "#16301c"), (0.22, "#22491f"), (0.42, "#3f7a2c"), (0.60, "#6fa53a"), (0.80, "#a9c653"), (1, "#dfe694")],
    "fold": ([(-120, 120), (-20, 138), (100, 146), (236, 128)], [1, 6, 7, 1]),
    "brow": ([(-292, 156), (-130, 188), (110, 240), (350, 196)], [48, 92, 72, 5]),
    "points": [(1.0, (34, -14), 34)],
    "shut": ([(-262, -30), (-124, -62), (44, -68), (198, -38), (300, 14)], [5, 20, 28, 24, 4]),
}
# The eyes a player chooses from, for men. Their colour is the player's as well: `dyed` gives the steps of light in it.
GLASS = [(0, 62), (0.20, 92), (0.40, 150), (0.60, 196), (0.80, 222), (1, 238)]
# Open and level, under a straight brow.
EYES["frank"] = {
    "deep": True,
    "neat": True,
    "size": 0.0250,
    "tall": 1.06,
    "lid": [(-240, -12), (-190, 46), (-104, 82), (6, 97), (122, 96), (214, 78), (268, 36)],
    "foot": [(252, 0), (220, -52), (156, -100), (60, -125), (-52, -123), (-138, -96), (-200, -50)],
    "heavy": 58,
    "iris": (0, 4, 148, 160),
    "second": "#dfe8ee",
    "dyed": GLASS,
    "fold": ([(-120, 132), (-20, 152), (100, 156), (230, 134)], [1, 6, 7, 1]),
    "brow": ([(-284, 178), (-126, 208), (104, 226), (330, 180)], [46, 80, 62, 5]),
    "points": [(1.0, (40, 4), 32)],
    "shut": ([(-248, -14), (-116, -56), (44, -68), (190, -44), (288, 6)], [5, 20, 28, 24, 4]),
}
# Narrow, the inner corner deep and the outer one high, the brow low on it.
EYES["piercing"] = {
    "deep": True,
    "neat": True,
    "size": 0.0256,
    "tall": 1.02,
    "lid": [(-266, -50), (-208, 6), (-112, 48), (6, 76), (126, 94), (228, 94), (294, 60)],
    "foot": [(274, 8), (232, -38), (162, -72), (62, -92), (-56, -95), (-148, -82), (-220, -64)],
    "heavy": 66,
    "iris": (6, 2, 130, 142),
    "second": "#dfe8ee",
    "dyed": GLASS,
    "fold": ([(-100, 104), (0, 128), (116, 144), (250, 138)], [1, 6, 7, 1]),
    "brow": ([(-300, 112), (-132, 156), (110, 232), (360, 206)], [46, 90, 68, 4]),
    "points": [(1.0, (46, 10), 36)],
    "shut": ([(-268, -46), (-124, -66), (44, -62), (200, -26), (306, 28)], [5, 20, 28, 24, 4]),
}
# Large and round, the brow high over it: everything is still to come.
EYES["eager"] = {
    "deep": True,
    "neat": True,
    "size": 0.0262,
    "tall": 1.06,
    "lid": [(-232, 2), (-186, 66), (-102, 110), (4, 126), (116, 122), (206, 96), (260, 44)],
    "foot": [(246, -4), (212, -64), (150, -112), (56, -136), (-52, -134), (-134, -106), (-194, -46)],
    "heavy": 58,
    "iris": (0, 2, 160, 174),
    "second": "#dfe8ee",
    "dyed": GLASS,
    "fold": ([(-120, 162), (-20, 182), (96, 182), (222, 150)], [1, 6, 7, 1]),
    "brow": ([(-262, 222), (-116, 254), (100, 266), (306, 214)], [36, 66, 52, 5]),
    "points": [(1.0, (40, 0), 32)],
    "shut": ([(-242, -4), (-114, -56), (42, -72), (186, -48), (282, 6)], [5, 20, 28, 24, 4]),
}
# The lid hangs a little at its outer end, the brow with it: nobody has ever seen him in a hurry.
EYES["easy"] = {
    "deep": True,
    "neat": True,
    "size": 0.0250,
    "tall": 1.04,
    "lid": [(-238, 12), (-188, 58), (-102, 77), (6, 78), (118, 64), (208, 32), (264, -14)],
    "foot": [(246, -34), (210, -72), (150, -106), (56, -123), (-52, -121), (-136, -92), (-198, -34)],
    "heavy": 64,
    "iris": (0, -10, 148, 152),
    "second": "#dfe8ee",
    "dyed": GLASS,
    "fold": ([(-140, 128), (-30, 146), (96, 140), (240, 92)], [2, 9, 10, 2]),
    "brow": ([(-276, 196), (-118, 228), (98, 222), (320, 150)], [44, 80, 64, 6]),
    "points": [(1.0, (42, -14), 32)],
    "shut": ([(-244, 4), (-114, -52), (40, -72), (186, -60), (280, -22)], [5, 20, 28, 24, 4]),
}
# What a face can show besides its everyday look. `lid`: how far the upper lid comes down, `rise` the lower one up;
# `brows` as in FACES; `squeeze`: which eye is pressed shut, 1 her left, -1 her right, 2 both.
MOODS = {
    # `deep`: the same for eyes drawn in depth (`deep_eye`): the lids, how large the iris, the pupil and the lights are,
    # and where the person looks.
    "effort": dict(deep=dict(lid=24, tilt=46, flat=52, rise=40, iris=0.96, pupil=0.78, glint=0.8), lid=34, rise=22, brows=(92, -22, -34), mouth="set"),
    "hurt": dict(deep=dict(lid=52, tilt=-30, rise=58, pupil=1.15, gaze=(-22, -16), wet=0.95), squeeze=-1, lid=58, rise=34, brows=(-84, -30, -44), mouth="wince"),
    "surprised": dict(deep=dict(lid=-34, tilt=0, rise=-12, iris=0.84, pupil=0.82, brow=26), lid=-10, rise=-4, brows=(-6, 62, 56), mouth="oh"),
    "worried": dict(deep=dict(lid=26, tilt=-46, rise=10, pupil=1.08, gaze=(34, -6), brow=-6), lid=30, rise=14, brows=(-78, 4, -2), mouth="uneasy"),
    "pleased": dict(deep=dict(lid=-2, tilt=-6, rise=58, pupil=1.12, glint=1.5), lid=16, rise=52, brows=(8, 46, 38), mouth="glad", blush=0.3),
}
# Pleased with closed lips: on these heads an open smile bends round the face until it looks like a small moustache. Gone once they are remade.
CLOSED = dict(mouth="soft", smile=0.0046)
FACES = {
    "shade": dict(x=0.0382, y=0.0945, eyes="silent", mouth="still", deep=dict(), nose="drawn", brows=(14, 6, -4), smirk=-0.0004, wide=1.1, blush=0.0),
    "anselma": dict(x=0.0376, y=0.0935, eyes="kindly", mouth="soft", smile=0.0040, wide=1.25, deep=dict(rise=20), nose="drawn", brows=(12, 24, 22), blush=0.14, lines="kind"),
    "veska": dict(x=0.0378, y=0.0935, eyes="proud", mouth="soft", deep=dict(), nose="drawn", brows=(48, 6, -14), smile=0.0014, wide=1.12, blush=0.0, pleased=CLOSED),
    "ysolt": dict(x=0.0378, y=0.0935, eyes="tender", mouth="soft", nose="drawn", brows=(16, 4, 4), smile=0.0035, wide=1.22, deep=dict(), blush=0.16, pleased=CLOSED),
    "aldric": dict(x=0.0360, y=0.0940, eyes="earnest", mouth="still", deep=dict(), nose="strong", lines="lean", brows=(26, -6, -2), smirk=0.0, wide=1.55, blush=0.0, pleased=CLOSED),
    "tomas": dict(x=0.0382, y=0.0940, eyes="shelter", mouth="calm", deep=dict(rise=14), smile=0.0022, wide=1.35, nose="strong", brows=(18, 10, 4), blush=0.0),
    "rurik": dict(x=0.0372, y=0.0942, eyes="hearty", mouth="soft", smile=0.0036, nose="strong", brows=(30, 16, -4), deep=dict(rise=14), wide=1.4, blush=0.0, cut=True),
    "ilse": dict(x=0.0377, y=0.0935, eyes="aloof", mouth="still", deep=dict(), pleased=dict(mouth="soft", smile=0.0036, wide=1.3, deep=dict(lid=10, rise=62, pupil=1.12, glint=1.4)), nose="drawn", brows=(34, 0, -8), smirk=0.0002, wide=1.3, blush=0.0),
    "wren": dict(x=0.0390, y=0.0935, eyes="brisk", mouth="soft", smile=0.0030, wide=1.25, deep=dict(), nose="drawn", brows=(20, 18, 8), blush=0.14, freckles=True),
    "pim": dict(x=0.0388, y=0.0925, eyes="impish", mouth="soft", deep=dict(rise=8), nose="drawn", brows=(28, 26, 6), smile=0.0010, smirk=0.0034, wide=1.35, blush=0.16),
    "orwen": dict(x=0.0384, y=0.0945, eyes="ember", mouth="still", deep=dict(rise=8), nose="strong", brows=(6, 30, 10), smirk=0.0046, wide=1.6, blush=0.0),
    "elin": dict(x=0.0382, y=0.0935, eyes="sunny", mouth="soft", smile=0.0036, wide=1.25, deep=dict(rise=8), nose="drawn", brows=(6, 14, 14), blush=0.22),
    "isolde": dict(x=0.0378, y=0.0935, eyes="drowsy", mouth="still", deep=dict(), pleased=dict(mouth="soft", smile=0.0040, wide=1.25, deep=dict(lid=10, rise=60, pupil=1.12, glint=1.4)), surprised=dict(deep=dict(lid=-26, rise=-6, iris=0.90, pupil=0.86, brow=20)), nose="drawn", brows=(10, 14, 2), smirk=0.0004, wide=1.05, blush=0.05),
    "quill": dict(x=0.0412, y=0.0953, eyes="eager", mouth="eager", deep=dict(), effort=dict(deep=dict(lid=34, tilt=54, flat=56, rise=46, iris=0.95, pupil=0.74, glint=0.8), mouth="set", brows=(198, -108, -104)), pleased=dict(deep=dict(lid=2, tilt=-10, rise=66, pupil=1.15, glint=1.5), mouth="beam", brows=(-10, 40, 34), blush=0.55), nose="small", brows=(0, 6, 0), blush=0.42, flush=(0.0465, 0.0545, 0.015, 0.006), freckles="bridge"),
    "odo": dict(x=0.0384, y=0.0940, eyes="patient", mouth="calm", deep=dict(rise=16), smile=0.0022, wide=1.5, nose="strong", brows=(-14, 14, 18), blush=0.0, lines="worn"),
    "finch": dict(x=0.0386, y=0.0945, eyes="roguish", mouth="soft", deep=dict(rise=10), nose="strong", brows=(0, 26, 6), smile=0.0004, smirk=0.0034, wide=1.3, blush=0.08, pleased=CLOSED),
    "dorn": dict(x=0.0376, y=0.0942, eyes="weary", mouth="still", deep=dict(), pleased=dict(deep=dict(lid=12, tilt=-14, rise=100, pupil=1.1, glint=1.4)), nose="strong", brows=(24, 2, -4), smirk=0.0, wide=1.0, blush=0.0, lines="worn"),
    "brakk": dict(x=0.0384, y=0.0935, eyes="dauntless", mouth="still", deep=dict(), pleased=dict(blush=0.0), smirk=0.0024, wide=1.5, nose="strong", brows=(26, 0, -8), blush=0.0),
    "hale": dict(x=0.0380, y=0.0945, eyes="steady", mouth="still", nose="drawn", brows=(72, -18, -24), smirk=-0.0006, wide=1.45, blush=0.0, lines="worn", hard=True, scar=True),
    "rhosyn": dict(x=0.0388, y=0.0925, eyes="keen", mouth="still", deep=dict(), pleased=dict(mouth="soft", smile=0.0038, wide=1.25, deep=dict(lid=10, rise=64, pupil=1.12, glint=1.4)), nose="drawn", brows=(40, 0, -6), smirk=0.0016, wide=1.25, blush=0.0),
    "thessaly": dict(x=0.0385, y=0.0945, eyes="sleepy", mouth="still", nose="drawn", brows=(34, 26, -6), smirk=0.0022, blush=0.1),
    "corvin": dict(x=0.0375, y=0.0945, eyes="storm", mouth="still", deep=dict(), nose="strong", brows=(0, 26, -4), smirk=0.0040, wide=1.45, blush=0.0, lines="worn"),
    "mirelle": dict(x=0.0398, y=0.0938, eyes="gracious", mouth="soft", deep=dict(), pleased=dict(deep=dict(lid=-6, tilt=-8, rise=38, pupil=1.15, glint=1.5), brows=(6, 34, 28)), smile=0.0038, wide=1.22, nose="drawn", brows=(10, 14, 10), blush=0.24),
    "maren": dict(x=0.0400, y=0.0935, eyes="caring", mouth="soft", deep=dict(), smile=0.0034, wide=1.36, nose="drawn", brows=(-6, 14, 10), blush=0.30),
    # The player's own: the eyes they chose, with the mouth that suits them. Every one fits every head in heroes.py.
    "he-frank": dict(x=0.0384, y=0.0940, eyes="frank", mouth="still", deep=dict(), nose="strong", brows=(4, 8, 2), smirk=0.0018, wide=1.5, blush=0.0),
    "he-piercing": dict(x=0.0382, y=0.0935, eyes="piercing", mouth="still", deep=dict(), nose="strong", brows=(18, 4, -6), smirk=0.0008, wide=1.45, blush=0.0),
    "he-eager": dict(x=0.0386, y=0.0938, eyes="eager", mouth="still", deep=dict(), nose="strong", brows=(-4, 14, 6), smirk=0.0028, wide=1.5, blush=0.06),
    "he-easy": dict(x=0.0384, y=0.0940, eyes="easy", mouth="still", deep=dict(), nose="strong", brows=(-6, 12, 0), smirk=0.0024, wide=1.55, blush=0.0),
    # eye: centre x, height above the chin, width, opening above and below its middle, tilt of the outer corner
    "calm": dict(x=0.0385, y=0.0945, w=0.0375, up=0.0142, low=0.0125, tilt=0.0014, iris=0.0132, lash=0.0036, brow=(0.1235, 0.0030, 0.0032), mouth="calm"),
    "bright": dict(x=0.0390, y=0.0940, w=0.0400, up=0.0172, low=0.0140, tilt=0.0004, iris=0.0148, lash=0.0042, brow=(0.1290, 0.0010, 0.0024), mouth="smile", blush=0.32),
    "stern": dict(x=0.0380, y=0.0940, w=0.0400, up=0.0146, low=0.0124, tilt=0.0026, iris=0.0142, lash=0.0044, brow=(0.1180, 0.0064, 0.0042), mouth="firm"),
}


# How far the skin goes back between the lips, in metres: seen from the side, the outline opens there.
OPENS = {"say": 0.0025, "ah": 0.0060, "eager": 0.0045, "beam": 0.0075, "oh": 0.0085, "wince": 0.0080, "glad": 0.0060, "set": 0.0025, "snarl": 0.0040, "shout": 0.0085}
# How somebody looks in a fight, where it is not the clenched teeth of `set`: pressed together, bared on one side, a shout.
EFFORT = {
    "pressed": ("aldric", "ilse", "isolde", "maren", "orwen", "shade"),
    "snarl": ("brakk", "veska", "rhosyn", "corvin", "finch"),
    "shout": ("rurik", "ysolt", "wren", "quill", "tomas"),
}
for _mouth, _who in EFFORT.items():
    for _name in _who:
        FACES[_name]["effort"] = {"mouth": _mouth, **FACES[_name].get("effort", {})}
# How somebody takes a blow, where it is not her right eye pressed shut: the other one, both, or none, with clenched teeth.
HURT = {
    "left": ("finch", "brakk", "elin", "corvin", "ysolt"),
    "both": ("quill", "pim", "isolde", "anselma", "maren"),
    "borne": ("aldric", "veska", "ilse", "dorn", "rhosyn", "shade", "odo", "tomas"),
}
_HOW = {
    "left": dict(squeeze=1),
    "both": dict(squeeze=2, brows=(-96, -20, -34)),
    "borne": dict(squeeze=0, mouth="set", brows=(-30, -40, -52), deep=dict(lid=62, tilt=-10, flat=46, rise=62, pupil=0.9, iris=0.96, gaze=(-30, -22), wet=0.6)),
}
for _how, _who in HURT.items():
    for _name in _who:
        FACES[_name]["hurt"] = {**_HOW[_how], **FACES[_name].get("hurt", {})}
# Whose heads are made of clean planes (`planes.py`): the mouth lies on a flat place. On the others it bends round the face, and a level
# line looks as if its ends hung down, so its paint is bent the other way: by so much for a closed mouth, and for an open one.
PLANE = ("quill", "rhosyn", "maren", "mirelle", "brakk", "he-frank", "he-piercing", "he-eager", "he-easy")
BOW = {"soft": 9, "glad": 11.5, "smile": 11.5, "say": 12, "ah": 14}
RARE = ("surprised", "worried")  # only faces whose eyes are drawn in depth show these


def beheld(look):
    """Whether somebody's mouth is made for the side too (`side_part`). Two are left as they were."""
    return look not in ("thessaly", "hale")


def deep(look):
    """Whether somebody's eyes are drawn in depth (`deep_eye`)."""
    return EYES.get(FACES[look].get("eyes"), {}).get("deep", False)


# Freckles across the nose, in millimetres from the middle of the face: x, height over the chin, radius.
BRIDGE = [(-8.6, 66.0, 1.4), (9.8, 67.1, 1.5), (-14.4, 61.2, 1.9), (15.5, 60.7, 1.8), (-20.1, 64.9, 1.5), (21.3, 65.5, 1.9), (-25.3, 58.6, 2.0), (26.5, 58.1, 1.7), (-32.2, 62.8, 1.6), (32.8, 61.8, 2.0), (-38.0, 56.0, 1.8), (39.7, 56.5, 1.6), (-45.5, 60.2, 1.5), (46.0, 60.7, 1.8), (-19.0, 54.4, 1.4), (32.2, 52.3, 1.4), (-31.1, 51.7, 1.5), (52.4, 55.4, 1.3)]


class Canvas:
    """Colour, dye mask and cover, drawn together in metres from the middle of the face."""

    def __init__(self):
        # Bare skin underneath, whichever colour it has: no edge is darker or paler than what it borders on.
        self.rgb = Image.new("RGB", SIZE, (200, 200, 200))
        self.mask = Image.new("RGB", SIZE, SKIN)
        self.alpha = Image.new("L", SIZE)
        self.bow = 0  # how much what is drawn now bends upwards to both sides (`BOW`)
        self.gaze = None  # a `Gaze`, where the iris is a picture of its own

    def px(self, pts):
        return [((x + W / 2) * PX, (LOW + H - y - self.bow * x * x) * PX) for x, y in pts]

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


class Gaze:
    """
    What a face for close-ups keeps apart, so that its eyes can move: where the iris shows between the lids, where the lid's
    shadow falls on it, and the lights, which stay where the lamp puts them. `eyes`: the iris's place on each side, in metres,
    how large it is, how wide its pupil, and 1 or -1 for her left or right.
    """

    def __init__(self):
        self.open, self.cast, self.lights = (Image.new("L", SIZE) for _ in range(3))
        self.eyes = []

    def cover(self, stencil, strength=1.0):
        """Something is drawn over the eye here."""
        self.open = ImageChops.multiply(self.open, stencil.point(lambda v: 255 - int(v * strength)))

    def light(self, stencil, strength=1.0):
        self.lights = ImageChops.lighter(self.lights, stencil.point(lambda v: int(v * strength)))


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
    fan = both(oval(0, -ry * 0.62, rx * 0.66, ry * 0.36), ball).filter(ImageFilter.GaussianBlur(2 * SOFT))
    c.lay(fan, (232, 232, 232), (255, 0, 0), 0.8)
    # Rays run in from the rim, uneven as a pen draws them.
    for j, a in enumerate(np.linspace(math.radians(188), math.radians(352), 13)):
        r0, r1 = 0.90, (0.60, 0.48, 0.68, 0.54)[j % 4]
        c.lay(both(ball, line([(ix + rx * r * math.cos(a), iy + ry * r * math.sin(a)) for r in (r0, (r0 + r1) / 2, r1)], [13, 8, 1])), (104, 104, 104), (255, 0, 0), 0.75)
    if e.get("fine"):
        # A paler ring round the pupil, open above.
        ring = ImageChops.subtract(oval(0, 0, rx * 0.44, ry * 0.52), oval(0, ry * 0.05, rx * 0.36, ry * 0.45))
        c.lay(both(ring, ball).filter(ImageFilter.GaussianBlur(2 * SOFT)), (214, 214, 214), (255, 0, 0), 0.55)
    c.lay(oval(0, ry * 0.02, rx * 0.27, ry * 0.36).filter(ImageFilter.GaussianBlur(2 * SOFT)), (34, 34, 34), (255, 0, 0))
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


def iris(c, e, shape, ball, oval, at, r, pupil, m, close):
    """
    Three flat steps: dark and cool above, its own colour, light and of another hue below; a rim, a pupil. `at` and `r`: its
    middle and its two radii.
    """
    both, soft = ImageChops.multiply, lambda s, r: s.filter(ImageFilter.GaussianBlur(r * SOFT))
    EYE = (255, 0, 0)
    (ix, iy), (rx, ry) = at, r
    # Their edges bend like the ball.
    second = np.array([int(e["second"][i : i + 2], 16) for i in (1, 3, 5)])
    tone = lambda f: tuple(int(v) for v in np.clip(second * f, 0, 255))
    c.lay(ball, (176, 176, 176), EYE)
    if "dyed" in e:
        # The same run of light in whatever colour the eyes have.
        steps, shades = zip(*e["dyed"])
        for v in np.arange(0, 1, 0.04):
            low, high = iy + ry * (1 - 2 * v - 0.085), iy + ry * (1 - 2 * v)
            tint = (int(np.interp(v + 0.02, steps, shades)),) * 3
            c.lay(both(ball, shape([(ix - 2 * rx, low), (ix + 2 * rx, low), (ix + 2 * rx, high), (ix - 2 * rx, high)])), tint, EYE)
        foot = [(ix + rx * p, iy + ry * q) for p, q in ((-0.95, -0.42), (-0.5, -0.54), (-0.25, -0.44), (0.05, -0.58), (0.35, -0.46), (0.6, -0.54), (0.95, -0.42), (1, -2), (-1, -2))]
        c.lay(both(both(shape(foot), oval(0, 0, rx * 0.85, ry * 0.85)), ball), (246, 246, 246), EYE, 0.85)
    elif "ramp" in e:
        # One clear run of colour from the lid to the foot, as light falls through glass; only the rim takes the eyes' dye.
        steps, colours = zip(*e["ramp"])
        colours = np.array([[int(v[i : i + 2], 16) for i in (1, 3, 5)] for v in colours])
        for v in np.arange(0, 1, 0.04):
            low, high = iy + ry * (1 - 2 * v - 0.085), iy + ry * (1 - 2 * v)
            tint = tuple(int(np.interp(v + 0.02, steps, colours[:, i])) for i in range(3))
            c.lay(both(ball, shape([(ix - 2 * rx, low), (ix + 2 * rx, low), (ix + 2 * rx, high), (ix - 2 * rx, high)])), tint)
        foot = [(ix + rx * p, iy + ry * q) for p, q in ((-0.95, -0.42), (-0.5, -0.54), (-0.25, -0.44), (0.05, -0.58), (0.35, -0.46), (0.6, -0.54), (0.95, -0.42), (1, -2), (-1, -2))]
        c.lay(both(both(shape(foot), oval(0, 0, rx * 0.85, ry * 0.85)), ball), e.get("pool", "#ffeb9c"), strength=0.9)
    else:
        # Two steps to the light at its foot, each a crescent that follows the ball.
        crescent = lambda k, up: both(oval(0, 0, rx * k, ry * k), ImageChops.invert(oval(0, ry * up, rx * 1.02, ry)))
        c.lay(both(ball, soft(crescent(1, 0.62), 1.5)), tone(0.92), strength=0.55)
        c.lay(both(ball, soft(crescent(0.90, 0.36), 1.5)), tone(1.10), strength=0.85)
        c.lay(both(ball, soft(ImageChops.subtract(ball, oval(0, -ry * 0.80, rx * 1.3, ry * 1.12)), 2)), (84, 84, 92), EYE, 0.92)
    if close:
        # Short uneven strokes round the pupil, a step lighter or darker than what they lie on.
        for j, a in enumerate(np.radians([12, 38, 62, 118, 146, 172, 198, 224, 250, 278, 306, 336])):
            r0, r1 = 0.42 + 0.03 * (j % 3), (0.70, 0.60, 0.76, 0.64)[j % 4]
            ray = lambda r: (ix + rx * r * math.cos(a), iy + ry * r * math.sin(a))
            mark = both(ball, shape(stroke([ray(r0), ray((r0 + r1) / 2), ray(r1)], [3, 10, 1])))
            c.lay(mark, *((tone(1.2), (0, 0, 0)) if j % 2 else ((70, 70, 70), EYE)), strength=0.55)
    # The rim: thick above, almost gone at the foot, in the iris's own hue.
    rim = ImageChops.subtract(ball, soft(oval(0, -ry * 0.055, rx * 0.89, ry * 0.94), 1.5))
    c.lay(rim, (52, 52, 58), EYE, 0.95)
    p = 0.34 * pupil
    c.lay(both(soft(oval(0, 0, rx * p, ry * p), 0.7), ball), (34, 34, 38), EYE)
    if close:
        c.lay(both(oval(m * rx * 0.50, ry * 0.30, rx * 0.10, ry * 0.15), ball), tone(1.25), strength=0.55)


def deep_eye(c, m, x, y, e, shut, brows, mood, squeeze, close=False):
    """
    An eye in the layers a painter of films gives it: the white with the lid's shadow; an iris in three flat steps that
    change their hue downwards, a crescent of light at its foot, a rim, a pupil, its lights; lashes that begin as a hair
    at the nose and end in points; a breath of warm skin round it all. `close`: with what only shows from near.
    """
    k = e["size"] / 280
    at = lambda pts: [(m * (x + a * k), y + b * k * e["tall"]) for a, b in pts]
    shape = lambda pts: c.shape(at(pts))
    line = lambda pts, widths: shape(stroke(pts, widths))
    both, soft = ImageChops.multiply, lambda s, r: s.filter(ImageFilter.GaussianBlur(r * SOFT))
    EYE, HAIR = (255, 0, 0), (0, 255, 0)
    # A mood moves the lids: `lid` down, `tilt` down at the nose and up outside, `flat` takes the bow out of the upper
    # one, `rise` lifts the lower one.
    if shut == "half":
        mood, shut = {**mood, "lid": 104, "flat": 24, "rise": 22}, False
    lid, tilt, flat, rise = (mood.get(n, 0) for n in ("lid", "tilt", "flat", "rise"))
    mid = lambda a: 0.15 + 0.85 * math.cos(min(1, abs(a - 10) / 280) * math.pi / 2)
    crest = max(b for _, b in e["lid"])
    upper = lambda pts, k=1.0: np.array([(a, b + k * (tilt * np.clip(a / 230, -1, 1) - lid * mid(a) - flat * max(0, b - crest * 0.55) / crest)) for a, b in pts], float)
    lower = lambda pts: np.array([(a, b + rise * mid(a)) for a, b in pts], float)
    curve, widths = e["brow"]
    up = (brows[1] if m > 0 else brows[2]) + mood.get("brow", 0)
    fall = brows[0]
    if squeeze in (m, 2):  # the brow is pulled down on the eye that is pressed shut
        up, fall = up - 62, 46
    brow = [(a, b + up - fall * max(0, -a) / 265) for a, b in curve]
    c.lay(line(brow, widths), (66, 66, 66), HAIR)
    if close and not e.get("neat"):
        for u, w in ((0.10, 9), (0.24, 8), (0.62, 8)):  # a few hairs leave its upper edge
            a, b = spline(brow, 40)[round(u * 39)]
            c.lay(line([(a - 14, b + 6), (a + 26, b + 24), (a + 66, b + 30)], [w, w * 0.7, 1]), (66, 66, 66), HAIR)
    # The lashes' colour: a dark tone of the hair.
    gaze = c.gaze
    over = lambda s, k=1.0: gaze and gaze.cover(s, k)
    lash = lambda s, k=1.0: (c.lay(s, "#2a1518", strength=k), c.lay(s, (74, 74, 74), HAIR, 0.45 * k), over(s, k))
    if squeeze in (m, 2) or shut:
        if squeeze in (m, 2):
            # Pressed shut: the line is thick and bent, and the skin creases at both ends.
            way, widths = [(-256, -92), (-176, -46), (-40, -26), (120, -26), (292, 26)], [8, 40, 56, 50, 6]
            for pts in ([(-190, -96), (-80, -84), (60, -84), (170, -72)], [(-262, -58), (-296, -24), (-304, 22)], [(318, 0), (352, 26), (372, 62)], [(320, -34), (362, -36), (396, -20)]):
                c.lay(line(pts, [2, 11, 2]), (108, 108, 108), SKIN)
            ends = [((220, 0), (290, -10), (336, -36), 26), ((166, -20), (226, -48), (258, -84), 20)]
            if e.get("neat"):
                # As a comic draws it: two lines that meet at the nose, the upper one thick and steep.
                way, widths = [(-236, -74), (-120, -50), (20, -20), (160, 24), (296, 82)], [10, 46, 58, 44, 6]
                lash(line([(-206, -80), (-80, -98), (70, -112), (206, -116)], [8, 22, 16, 2]))
                ends = [((196, 34), (276, 30), (330, 14), 22)]
        else:
            way, widths = e["shut"]
            c.lay(line([(-150, 30), (-40, 12), (90, 12), (210, 44)], [1, 9, 9, 1]), (132, 132, 132), SKIN, 0.8)
            ends = [((226, -34), (292, -40), (334, -28), 22), ((168, -58), (226, -84), (262, -90), 18)]
        c.lay(soft(line(way, [30, 70, 80, 70, 30]), 14), (206, 176, 168), SKIN, 0.55)
        lash(line(way, widths))
        for a, b, d, w in ends:
            lash(line([a, b, d], [w, w * 0.6, 1]))
        return
    edge, foot = spline(upper(e["lid"]), 60), spline(lower(e["foot"]), 60)
    opening = np.vstack([edge, foot])
    # The skin is warm along both lids, most of all outside.
    round_ = both(soft(shape((opening - [0, 0]) * [1.13, 1.30]), 12), shape([(-420, -420), (420, -420), (420, 420), (-420, 420)]))
    c.lay(round_, (220, 184, 176), SKIN, 0.26)
    c.lay(soft(shape(disc(236, 34, 74, 62)), 13), (214, 160, 150), SKIN, 0.45)
    c.lay(line(upper(e["fold"][0], 0.75), e["fold"][1]), (122, 110, 110), SKIN, 0.85)
    white = shape(opening)
    c.lay(white, "#f3edef")
    ix, iy, rx, ry = e["iris"]
    gx, gy = mood.get("gaze", (0, 0))  # which way the person looks: outwards for the left eye, inwards for the right
    ix, iy = ix + m * gx, iy + gy
    rx, ry = rx * mood.get("iris", 1), ry * mood.get("iris", 1)
    oval = lambda dx, dy, a, b: shape(disc(ix + dx, iy + dy, a, b, 90))
    ball = both(white, oval(0, 0, rx, ry))
    if gaze:
        gaze.open = ImageChops.lighter(gaze.open, white)
        gaze.eyes.append((*at([(ix, iy)])[0], rx * k, ry * k * e["tall"], mood.get("pupil", 1), m))
        ball = Image.new("L", SIZE)
    else:
        iris(c, e, shape, ball, oval, (ix, iy), (rx, ry), mood.get("pupil", 1), m, close)
    # The lid throws one flat cool shadow on all of it.
    cast = both(white, soft(shape(np.vstack([edge + [0, 60], (edge - [0, 40 + 0.12 * lid])[::-1]])), 1.2))
    c.lay(both(cast, ImageChops.invert(ball)), "#b9adc6", strength=0.92)
    c.lay(both(cast, ball), (44, 44, 54), EYE, 0.38 if "ramp" in e or "dyed" in e else 0.55)
    if gaze:
        gaze.cast = ImageChops.lighter(gaze.cast, cast)
    if close and not e.get("neat"):
        c.lay(both(soft(shape(disc(e["lid"][0][0] + 20, 0, 22, 22)), 3), white), "#dd9a90", strength=0.75)
    # The lower lid: broken off under the middle, thickest outside.
    under = foot[:34]
    lash(line(under[::4], [18, 13, 9, 6, 1]), 0.9)
    c.lay(line(foot[36:58:4], [1, 7, 1]), (140, 118, 118), SKIN, 0.7)
    over(line(foot[36:58:4], [1, 7, 1]), 0.7)
    for t, (da, db), w in e.get("ticks", ()):
        a, b = foot[round(t * 59)]
        lash(line([(a - 3, b + 4), (a + da * 0.6, b + db * 0.45), (a + da, b + db)], [w, w * 0.65, 1]))
    if rise > 50:  # the cheek pushes up under a smile
        c.lay(line(lower([(-140, -178), (0, -206), (140, -178)]), [1, 9, 1]), (150, 132, 132), SKIN, 0.75)
    # The upper lashes: a hair at the nose, thickest at two thirds, and the points that leave it.
    t = np.linspace(0, 1, 60)
    thick = e["heavy"] * np.interp(t, [0, 0.15, 0.40, 0.66, 0.88, 1], [0.15, 0.34, 0.74, 1.0, 0.82, 0.46])
    d = np.gradient(edge, axis=0)
    n = np.stack([-d[:, 1], d[:, 0]], 1) / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    body = shape(np.vstack([edge - n * 2, (edge + n * thick[:, None])[::-1]]))
    for u, (da, db), w in e["points"]:
        i = round(u * 59)
        a, b = edge[i] + n[i] * thick[i] * 0.45
        body = ImageChops.lighter(body, line([(a - 16, b), (a + da * 0.55, b + db * 0.34), (a + da, b + db)], [w, w * 0.72, 1]))
    lash(body)
    c.lay(both(line(edge[4:56:6] + n[4:56:6] * 4, [1, 8, 10, 9, 1]), body), "#93483c", strength=0.85)
    # The lights: a large one on the lamp's side, over the edge of the pupil, and a small one across from it.
    s = mood.get("glint", 1) ** 0.5
    below = shape([*edge[::-1], (-420, 0), (-420, -420), (420, -420), (420, 0)])
    light = gaze.light if gaze else lambda s, k=1.0: c.lay(s, "#ffffff", strength=k)
    light(both(oval(-m * rx * 0.40, ry * 0.34 - lid * 0.5 - flat * 0.2, rx * 0.25 * s, ry * 0.27 * s), below))
    light(both(oval(m * rx * 0.42, -ry * 0.46 + rise * 0.45, rx * 0.12 * s, ry * 0.12 * s), white), 0.95)
    if close:
        wet = lower(e["foot"])[1:6] + [0, 9]
        light(both(line(wet, [1, 7, 7, 1]), white), mood.get("wet", 0.55))


def paint(look, shut=False, mood=None, close=False, apart=False):
    """`apart`: with the iris left out, as a picture of its own (`Gaze`)."""
    c = Canvas()
    c.gaze = Gaze() if apart else None
    f = {**FACES[look], **(MOODS[mood] if mood else {}), **FACES[look].get(mood, {})}
    for k in {"w", "up", "low", "iris"} & f.keys():
        f[k] *= 1.12
    f["y"] -= 0.003
    # A breath of red on the cheeks.
    at = f.get("flush", (0.050, 0.064, 0.013, 0.005))
    for m in (-1, 1):
        blush = c.shape(disc(m * at[0], at[1], at[2], at[3])).filter(ImageFilter.GaussianBlur(34 * SOFT))
        under = c.shape(disc(m * at[0], at[1], at[2] * 2, at[3] * 3.2))
        c.rgb.paste("#e0705c", (0, 0, *SIZE), under)
        c.mask.paste((0, 0, 0), (0, 0, *SIZE), under)
        c.lay(blush, "#e0705c", strength=f.get("blush", 0.2))
    for m in (-1, 1):
        if "eyes" in f and EYES[f["eyes"]].get("deep"):
            deep_eye(c, m, f["x"], f["y"], EYES[f["eyes"]], shut, f.get("brows", (0, 0, 0)), f.get("deep", {}), f.get("squeeze", 0), close)
            continue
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
            shade = c.shape(at([(-w * 1.2, up * 1.5), (w * 1.2, up * 1.5), (w * 1.2, up * 0.5), (-w * 1.2, up * 0.42)])).filter(ImageFilter.GaussianBlur(10 * SOFT))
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
            c.lay(edge.filter(ImageFilter.GaussianBlur(2 * SOFT)), (58, 58, 58), (255, 0, 0), 0.85)
            pupil = ImageChops.multiply(opening, c.shape(at(disc(ix, iy + r * 0.06, r * 0.30, r * 0.46))))
            c.lay(pupil.filter(ImageFilter.GaussianBlur(2 * SOFT)), (26, 26, 26), (255, 0, 0))
            glint = c.shape(at(disc(ix, iy - r * 0.66, r * 0.56, r * 0.34))).filter(ImageFilter.GaussianBlur(5 * SOFT))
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
    if f.get("nose") == "small":
        c.lay(c.shape(stroke([(0.0007, 0.0668), (0.0021, 0.0630), (0.0003, 0.0610)], [0.0002, 0.0014, 0.0003])), (104, 104, 104), SKIN, 0.9)
    else:
        c.lay(c.shape([(-0.0010, 0.0632), (0.0036, 0.0608), (0.0002, 0.0592)]), (150, 150, 150), SKIN, 0.9)
    if f.get("nose") == "drawn":
        # One pen stroke down the far side of the tip, and a wedge of shade beside it.
        c.lay(c.shape([(0.0012, 0.0760), (0.0050, 0.0640), (0.0030, 0.0606), (0.0002, 0.0600), (0.0016, 0.0650)]), (168, 168, 168), SKIN, 0.75)
        c.lay(c.shape(stroke([(-0.0030, 0.0606), (0.0004, 0.0594), (0.0036, 0.0612)], [0.0002, 0.0013, 0.0003])), (84, 84, 84), SKIN)
    if f.get("nose") == "strong":
        # A grown man's: the bridge begins under the brow, a broad flat shade beside it, the wing and the tip in line.
        # Under a scar across the bridge the shade stays low: from the side it goes, and the scar stays (`ACROSS`).
        if f.get("cut"):
            c.lay(c.shape([(0.0040, 0.0700), (0.0078, 0.0645), (0.0052, 0.0596), (0.0004, 0.0592), (0.0032, 0.0645)]), (172, 172, 172), SKIN, 0.75)
        else:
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
    if f.get("freckles") == "bridge":
        # Over the nose and high on the cheeks, as large as a lentil: smaller ones are gone on a phone.
        for x, y, r in BRIDGE:
            c.lay(c.shape(disc(x / 1000, y / 1000, r / 1000, r / 1000)), (108, 94, 86), SKIN, 0.92)
    elif f.get("freckles"):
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
    c.bow = 0 if look in PLANE else BOW.get(f["mouth"], 0)
    lips(c, f)
    c.bow = 0
    return c


def smile(f):
    """
    Half the width of a closed mouth, and how far its two corners are lifted. Who smiles gets a wider mouth, not a rounder one: the
    corners hardly rise, or the smile looks put on.
    """
    lift = f.get("smile", 0)
    return 0.0112 * f.get("wide", 1) * (1 + 62 * max(0, lift)), lift * 0.72, (lift + f.get("smirk", 0)) * 0.72


def lips(c, f):
    """The mouth as it is seen from the front."""
    line, corner = (84, 84, 84), 0.0165
    if f["mouth"] == "smile":
        m = [(-corner * 0.82, 0.0400), (-corner * 0.38, 0.0382), (corner * 0.38, 0.0382), (corner * 0.82, 0.0400)]
        opened = np.vstack([spline(m, 30), spline([m[-1], (0.004, 0.0333), (-0.004, 0.0333), m[0]], 30)])
        c.lay(c.shape(opened), "#a8444a")
        c.lay(ImageChops.multiply(c.shape(opened), c.shape(disc(0, 0.0333, 0.006, 0.0022))), "#e08a84")
        c.lay(c.shape(stroke([(-corner * 0.92, 0.0405), *m[1:3], (corner * 0.92, 0.0405)], [0.0004, 0.0013, 0.0013, 0.0004])), line, SKIN)
    elif f["mouth"] in ("eager", "beam"):
        # About to say something: the lips are apart, the corners up, no teeth. For "beam" it is wide open with joy.
        wide, deep = (1.24, 1.38) if f["mouth"] == "beam" else (1, 1)
        big = lambda pts: [(x * wide, 0.0412 + (y - 0.0412) * deep) for x, y in pts]
        top = [(-0.0160, 0.0408), (-0.0080, 0.0398), (0.0, 0.0396), (0.0080, 0.0398), (0.0160, 0.0408)]
        low = [(0.0092, 0.0335), (0.0, 0.0303), (-0.0092, 0.0335)]
        top, low = big([(x, y if deep == 1 else 0.0412 + (y - 0.0412) * 0.75) for x, y in top]), big(low)
        inside = c.shape(np.vstack([spline(top, 30), spline([top[-1], *low, top[0]], 30)]))
        c.lay(inside, "#a54640")
        c.lay(ImageChops.multiply(inside, c.shape(disc(0, 0.0306 if deep == 1 else low[1][1] + 0.0004, 0.0098 * wide, 0.0049 * (1 + deep) / 2))), "#f0a093")
        c.lay(c.shape(stroke(top, [0.0003, 0.0010, 0.0008, 0.0010, 0.0003])), (84, 80, 80), SKIN)
        c.lay(c.shape(stroke([top[-1], *low, top[0]], [0.0003, 0.0005, 0.0006, 0.0005, 0.0003])), (112, 104, 104), SKIN)
        for m in (-1, 1):
            c.lay(c.shape(stroke([(m * 0.0152 * wide, 0.0406), (m * (0.0152 * wide + 0.0022), 0.0413)], [0.0009, 0.0002])), (92, 88, 88), SKIN)
    elif f["mouth"] == "oh":
        # An upright round: the breath stops.
        big = lambda pts: [(x * 1.35, 0.0356 + (y - 0.0356) * 1.35) for x, y in pts]
        inside = c.shape(spline(big([(0.0002, 0.0392), (0.0032, 0.0387), (0.0050, 0.0366), (0.0044, 0.0330), (0.0002, 0.0314), (-0.0040, 0.0330), (-0.0046, 0.0366), (-0.0028, 0.0387), (0.0002, 0.0392)]), 60))
        c.lay(inside, "#6e2a33")
        c.lay(ImageChops.multiply(inside, c.shape(disc(0.0002, 0.0304, 0.0052, 0.0024))), "#c9686a")
        c.lay(c.shape(stroke(big([(-0.0047, 0.0368), (-0.0028, 0.0388), (0.0032, 0.0388), (0.0051, 0.0368)]), [0.0004, 0.0013, 0.0013, 0.0004])), (60, 60, 60), SKIN)
        c.lay(c.shape(stroke(big([(-0.0036, 0.0324), (0.0002, 0.0312), (0.0040, 0.0324)]), [0.0003, 0.0010, 0.0003])), (88, 88, 88), SKIN)
    elif f["mouth"] == "uneasy":
        # Closed and not at rest: a line that wavers, its ends down.
        c.lay(c.shape(stroke([(-0.0096, 0.0354), (-0.0050, 0.0374), (0.0006, 0.0369), (0.0052, 0.0377), (0.0098, 0.0358)], [0.0003, 0.0013, 0.0015, 0.0013, 0.0003])), (74, 74, 74), SKIN)
        c.lay(c.shape(stroke([(-0.0036, 0.0312), (0, 0.0316), (0.0036, 0.0312)], [0.0002, 0.0010, 0.0002])), (150, 150, 150), SKIN, 0.6)
    elif f["mouth"] == "pressed":
        # Lips pressed together: a short hard line, its ends pulled down, and the lower lip pushed up under it.
        c.lay(c.shape(stroke([(-0.0098, 0.0357), (-0.0060, 0.0374), (0.0004, 0.0378), (0.0064, 0.0375), (0.0104, 0.0360)], [0.0004, 0.0017, 0.0020, 0.0017, 0.0004])), (62, 62, 62), SKIN)
        c.lay(c.shape(stroke([(-0.0050, 0.0316), (0, 0.0322), (0.0050, 0.0316)], [0.0002, 0.0014, 0.0002])), (128, 128, 128), SKIN, 0.8)
    elif f["mouth"] in ("set", "wince", "glad", "snarl", "shout", "say", "ah"):
        # An open mouth: its upper line bends one way and its lower another; dark inside, teeth above, a tongue below.
        top, low, teeth = {
            "set": ([(-0.0138, 0.0376), (-0.0058, 0.0389), (0.0060, 0.0388), (0.0142, 0.0374)], [(0.0094, 0.0322), (-0.0090, 0.0323)], 1.0),
            "snarl": ([(-0.0104, 0.0366), (-0.0050, 0.0380), (0.0060, 0.0396), (0.0136, 0.0418)], [(0.0112, 0.0336), (-0.0052, 0.0344)], 0.8),
            "shout": ([(-0.0112, 0.0378), (-0.0052, 0.0394), (0.0056, 0.0394), (0.0116, 0.0376)], [(0.0086, 0.0270), (-0.0082, 0.0270)], 0.30),
            "wince": ([(-0.0150, 0.0356), (-0.0066, 0.0390), (0.0048, 0.0382), (0.0134, 0.0352)], [(0.0082, 0.0306), (-0.0096, 0.0306)], 0.62),
            "say": ([(-0.0084, 0.0384), (-0.0032, 0.0380), (0.0036, 0.0380), (0.0088, 0.0385)], [(0.0046, 0.0343), (-0.0040, 0.0343)], 0.0),
            "ah": ([(-0.0116, 0.0396), (-0.0050, 0.0386), (0.0054, 0.0386), (0.0121, 0.0398)], [(0.0074, 0.0296), (-0.0064, 0.0296)], 0.30),
            # The upper lip is nearly straight and the lower one wide: with corners that turn up it was a crescent, and looked put on.
            "glad": ([(-0.0160, 0.0402), (-0.0064, 0.0388), (0.0068, 0.0388), (0.0166, 0.0404)], [(0.0084, 0.0314), (-0.0074, 0.0314)], 0.24),
        }[f["mouth"]]
        inside = c.shape(np.vstack([spline(top, 30), spline([top[-1], *low, top[0]], 30)]))
        c.lay(inside, "#6e2a33")
        if teeth < 1:
            c.lay(ImageChops.multiply(inside, c.shape(disc(0.0004, low[0][1] - 0.0002, 0.0052, 0.0022))), "#c9686a")
        white = np.array(top) - [0, 0.0009]
        if teeth:
            c.lay(ImageChops.multiply(inside, c.shape(np.vstack([spline(np.array(top) + [0, 0.001], 30), spline(white - [0, 0.0052 * teeth], 30)[::-1]]))), "#f4ecea")
        if teeth == 1:  # clenched: the two rows meet in a line
            c.lay(ImageChops.multiply(inside, c.shape(stroke(np.array(top) - [0, 0.0032], [0.0005, 0.0009, 0.0005]))), "#7d4a50")
        c.lay(c.shape(stroke(top, [0.0005, 0.0015, 0.0015, 0.0005])), (60, 60, 60), SKIN)
        c.lay(c.shape(stroke([(low[0][0] - 0.001, low[0][1] - 0.0002), (0, low[0][1] - 0.0008), (low[1][0] + 0.001, low[1][1] - 0.0002)], [0.0003, 0.0011, 0.0003])), (88, 88, 88), SKIN)
    elif f["mouth"] == "still":
        # Two short strokes that hardly bend and barely touch, and the shade under the lower lip.
        # Finer faces keep it level: ends that hang look cross.
        end = 0.0390 if {"fine", "deep"} & EYES.get(f.get("eyes"), {}).keys() else 0.0374
        for m in (-1, 1):
            c.lay(c.shape(stroke([(m * 0.0102 * f.get("wide", 1), end + (f.get("smirk", 0) if m > 0 else 0)), (m * 0.0050 * f.get("wide", 1), 0.0383), (0.0, 0.0376)], [0.0004, 0.0014, 0.0007])), (74, 74, 74), SKIN)
        c.lay(c.shape(stroke([(-0.0042, 0.0312), (0, 0.0308), (0.0042, 0.0312)], [0.0002, 0.0010, 0.0002])), (150, 150, 150), SKIN, 0.6)
    elif f["mouth"] == "soft":
        # Closed and at ease: one thin line, nearly level, that rises a little (`smile`) and fades out before its corners could curl.
        wide, tip, up = smile(f)  # half a smile: one corner only
        c.lay(c.shape(stroke([(-wide, 0.0377 + tip), (-wide * 0.5, 0.0376 + tip * 0.27), (0, 0.0376), (wide * 0.5, 0.0376 + up * 0.27), (wide, 0.0377 + up)], [0.0004, 0.0014, 0.0011, 0.0014, 0.0004])), (78, 78, 78), SKIN)
        c.lay(c.shape(stroke([(-0.0040, 0.0315), (0, 0.0311), (0.0040, 0.0315)], [0.0002, 0.0010, 0.0002])), (150, 150, 150), SKIN, 0.6)
    elif f["mouth"] == "firm":
        c.lay(c.shape(stroke([(-corner * 0.8, 0.0377), (-0.003, 0.0369), (0.006, 0.0374), (corner * 0.86, 0.0403)], [0.0007, 0.0014, 0.0013, 0.0006])), (70, 70, 70), SKIN)
        c.lay(c.shape(stroke([(-0.005, 0.0310), (0, 0.0303), (0.005, 0.0310)], [0.0002, 0.001, 0.0002])), (150, 150, 150), SKIN, 0.7)
    else:
        c.lay(c.shape(stroke([(-corner * 0.70 * f.get("wide", 1) * (1 + 40 * f.get("smile", 0)), 0.0384 + f.get("smile", 0) * 0.6), (-0.004, 0.0375), (0.004, 0.0375), (corner * 0.72 * f.get("wide", 1) * (1 + 40 * f.get("smile", 0)), 0.0386 + f.get("smile", 0) * 0.6)], [0.0003, 0.0012, 0.0012, 0.0003])), line, SKIN)
        c.lay(c.shape(stroke([(-0.005, 0.0317), (0, 0.0311), (0.005, 0.0317)], [0.0002, 0.001, 0.0002])), (155, 155, 155), SKIN, 0.7)
    if {"fine", "deep"} & EYES.get(f.get("eyes"), {}).keys() and f["mouth"] in ("still", "soft", "calm", "smile"):
        # From the side only the corner of the mouth is left to see: a short dark line there.
        for m in (-1, 1):
            if f["mouth"] == "still":
                x, y = 0.0102 * f.get("wide", 1), end + (f.get("smirk", 0) if m > 0 else 0)
            elif f["mouth"] == "soft":
                x, y = wide * 0.96, 0.0379 + (up * 0.95 if m > 0 else tip * 0.75)
            elif f["mouth"] == "calm":
                x, y = corner * 0.71 * f.get("wide", 1) * (1 + 40 * f.get("smile", 0)), 0.0385 + f.get("smile", 0) * 0.6
            else:
                x, y = corner * 0.92, 0.0405
            c.lay(c.shape(stroke([(m * (x - 0.0036), y + (0.0 if f["mouth"] == "still" else -0.0010)), (m * (x - 0.0006), y), (m * (x + 0.0013), y + (0.0002 if f["mouth"] == "still" else 0.0 if f["mouth"] == "soft" else 0.0010))], [0.0003, 0.0007 if f["mouth"] == "soft" else 0.0015, 0.0004])), (52, 52, 52), SKIN)
    return c


def painted(p):
    """The paint does not go quite as far back with an opening mouth as the skin does, which would come through it."""
    k = mouth(p)["mouth"] * 0.86
    return {"head": 1 - k, "mouth": k}


# What the mouth and the nose look like from the side, over the everyday paint: `side_part`.
ACROSS = [(-0.0110, 0.0815), (0.0110, 0.0815), (0.0110, 0.0700), (-0.0110, 0.0700)]  # where a scar runs over the nose
CLOSED = ("soft", "still", "calm", "uneasy", "pressed")


def seen_from_side(f, bow=0):
    """
    Lips and nose for eyes that look from the side, where the line of the mouth alone would hang in the air: dark and thick in the
    dip of the outline and thin at its corner, a shade on the underside of the upper lip and one under the lower. The marks that
    are made for the front are covered with skin, and so is all of the mouth beyond the dip, which would show in bits past the lips.
    Drawn for somebody who stands on the side where x is above 0; the game mirrors it for the other, and fades all this in as the
    head turns (`besides` in character.ts).
    """
    c, skin = Canvas(), (200, 200, 200)
    closed = f["mouth"] in CLOSED
    strong = f.get("nose") == "strong"
    c.lay(c.shape(disc(0.0006 if strong else 0, 0.0602 if strong else 0.0600, 0.0086 if strong else 0.0056, 0.0036 if strong else 0.0026)), skin, SKIN)
    # The shade beside the nose is on one side of it, and a broad smudge from there.
    beside = [(0.0008, 0.0965), (0.0056, 0.0965), (0.0076, 0.0890), (0.0074, 0.0780), (0.0096, 0.0650), (0.0070, 0.0580), (0, 0.0580)]
    c.lay(c.shape(beside if strong else [(0.0004, 0.0775), (0.0024, 0.0775), (0.0068, 0.0645), (0.0062, 0.0590), (0.0004, 0.0590)]), skin, SKIN)
    if closed:
        c.lay(c.shape(disc(0, 0.0313, 0.0062, 0.0018)), skin, SKIN)
        c.lay(c.shape([(-0.0175, 0.0340), (-0.0012, 0.0340), (-0.0012, 0.0440), (-0.0175, 0.0440)]), skin, SKIN)
    if f["mouth"] in ("uneasy", "pressed"):
        c.lay(c.shape(disc(0, 0.0364, 0.0132, 0.0040)), skin, SKIN)
    if f.get("cut"):
        c.alpha.paste(0, c.shape(ACROSS))
    c.alpha = c.alpha.filter(ImageFilter.GaussianBlur(9))
    # The wing of the nose.
    c.lay(c.shape(stroke([(0.0034, 0.0603), (0.0056, 0.0607), (0.0066, 0.0624)], [0.0002, 0.0009, 0.0002])), (104, 104, 104), SKIN)
    if not closed:
        return c
    # Where the line of the front ends.
    tip = {"soft": sum(smile(f)[1:]) / 2, "uneasy": -0.0018, "pressed": -0.0016, "still": 0.0009 + f.get("smirk", 0) / 2, "calm": 0.0009 + f.get("smile", 0) * 0.6}[f["mouth"]]
    wide = smile(f)[0] if f["mouth"] == "soft" else {"still": 0.0106, "calm": 0.0116}.get(f["mouth"], 0.0112) * f.get("wide", 1)
    tip += bow * wide * wide
    # They run on past the middle, or full lips show where they end.
    way = [(-0.0050, 0.0380), (0, 0.0376), (wide * 0.5, 0.0377 + tip * 0.28), (wide * 1.02, 0.0379 + tip * 0.95)]
    c.lay(c.shape(np.vstack([spline(way, 30), spline([(wide * 0.86, 0.0386 + tip * 0.8), (wide * 0.45, 0.0412), (0, 0.0436), (-0.0050, 0.0382)], 30)])), (166, 166, 166), SKIN, 0.85)
    c.lay(c.shape(spline([(-0.0046, 0.0311), (0, 0.0326), (0.0050, 0.0325), (0.0088, 0.0322), (0.0052, 0.0300), (0, 0.0292)], 40)), (166, 166, 166), SKIN, 0.85)
    c.lay(c.shape(stroke(way, [0.0003, 0.0022, 0.0013, 0.0003])), "#6a2322")
    return c


def side_part(look, mood=None):
    """The paint over somebody's mouth and nose that only shows from the side."""
    part = Part(Atlas(264, 264))
    patch = part.atlas.patch(256, 256)
    f = {**FACES[look], **(MOODS[mood] if mood else {}), **FACES[look].get(mood, {})}
    c = seen_from_side(f, 0 if look in PLANE else BOW.get(f["mouth"], 0))
    across, low, high = 0.018, 0.0270, 0.0975
    box = [round(v) for v in (*c.px([(-across, high)])[0], *c.px([(across, low)])[0])]
    patch.rgb, patch.mask, patch.alpha = (i.crop(box).resize((256, 256), Image.Resampling.BOX) for i in (c.rgb, c.mask, c.alpha))
    rows = np.array([high, *[h for h in MOUTH if low < h < high][::-1], low])
    xx, hh = np.meshgrid(np.linspace(-across, across, 25), rows)
    # A little under the skin, or it would stand out beyond the outline; the game draws it as if it were nearer (`laidOn`).
    p = np.stack([xx, hh + CHIN, front_of_face(xx, hh) - 0.0005], -1)
    part.grid(p, patch, painted, away=(0, CHIN + 0.09, -0.2), vs=(high - rows) / (high - low), normals=round_face)
    return part


TALK = {"small": "say", "wide": "ah", "round": "oh"}  # the mouths of somebody who speaks, laid over whatever face there is


def talk_part(look, shape):
    """
    One mouth of somebody who speaks, on a patch of skin that covers the mouth of the face below, so that every mood can talk.
    The game shows one after another (`speech.ts`).
    """
    part = Part(Atlas(264, 264))
    patch = part.atlas.patch(256, 256)
    c = Canvas()
    c.lay(c.shape(disc(0, 0.0362, 0.0196, 0.0088)).filter(ImageFilter.GaussianBlur(9)), (200, 200, 200), SKIN)
    c.bow = 0 if look in PLANE else BOW.get(TALK[shape], 0)
    lips(c, {**FACES[look], "mouth": TALK[shape]})
    c.bow = 0
    across, low, high = 0.026, 0.0225, 0.0505
    box = [round(v) for v in (*c.px([(-across, high)])[0], *c.px([(across, low)])[0])]
    patch.rgb, patch.mask, patch.alpha = (i.crop(box).resize((256, 256), Image.Resampling.BOX) for i in (c.rgb, c.mask, c.alpha))
    rows = np.array([high, *[h for h in MOUTH if low < h < high][::-1], low])
    xx, hh = np.meshgrid(np.linspace(-across, across, 25), rows)
    part.opens = OPENS[TALK[shape]]
    part.grid(np.stack([xx, hh + CHIN, front_of_face(xx, hh) + 0.0002], -1), patch, painted, away=(0, CHIN + 0.09, -0.2), vs=(high - rows) / (high - low), normals=round_face)
    return part


def spread(n, low, high, dense):
    """`n` places from `low` to `high`, closer together where `dense` is large: there the picture has more to show."""
    x = np.linspace(low, high, 2000)
    share = np.concatenate([[0], np.cumsum((dense(x[1:]) + dense(x[:-1])) / 2)])
    return np.interp(np.linspace(0, share[-1], n), share, x)


def squeezed(image, across, down, out=OUT):
    """The large picture on the small one, whose columns and rows are not equally wide: the average of what falls on each pixel."""
    a = np.asarray(image, np.float64)
    a = a.reshape(*a.shape[:2], -1)
    for axis, nodes, n in ((1, across, out[0]), (0, down, out[1])):
        edges = np.interp(np.linspace(0, len(nodes) - 1, n + 1), np.arange(len(nodes)), nodes)
        total = np.concatenate([np.zeros_like(a.take([0], axis)), np.cumsum(a, axis)], axis)
        i = np.clip(np.floor(edges).astype(int), 0, a.shape[axis] - 1)
        shape = [1] * a.ndim
        shape[axis] = -1
        part = total.take(i, axis) + a.take(i, axis) * (edges - i).reshape(shape)
        a = np.diff(part, axis=axis) / np.diff(edges).reshape(shape)
    out = np.clip(np.round(a), 0, 255).astype(np.uint8)
    return Image.fromarray(out[..., 0] if out.shape[-1] == 1 else out)


NEAR = (1400, 1197)  # the picture of a face for close-ups


def iris_part(look):
    """The iris of somebody whose eyes move, as large as its picture; the faces of the same file draw it (`gaze` in cel.ts)."""
    e = EYES[FACES[look]["eyes"]]
    c, r = Canvas(), 0.052
    _, _, rx, ry = e["iris"]
    # Drawn as if it were the iris of her left eye, large, in the middle of the picture.
    k, tall = r / rx, r / ry
    shape = lambda pts: c.shape([(a * k, LOW + H / 2 + b * tall) for a, b in pts])
    oval = lambda dx, dy, a, b: shape(disc(dx, dy, a, b, 90))
    iris(c, e, shape, oval(0, 0, rx, ry), oval, (0, 0), (rx, ry), 1, 1, True)
    half = r * IRIS * PX
    box = [round(v) for v in (SIZE[0] / 2 - half, SIZE[1] / 2 - half, SIZE[0] / 2 + half, SIZE[1] / 2 + half)]
    part = Part(Atlas(264, 264))
    patch = part.atlas.patch(256, 256)
    patch.rgb, patch.mask, patch.alpha = (i.crop(box).resize((256, 256), Image.Resampling.LANCZOS) for i in (c.rgb, c.mask, c.alpha))
    at = np.array([[[0.01 * i, CHIN + 0.09 + 0.01 * j, 0.0] for i in range(2)] for j in range(2)])
    part.grid(at, patch, "head", away=(0, CHIN + 0.09, -0.2))
    return part


IRIS = 1.06  # how much of its picture the iris leaves free round itself (`gaze` in cel.ts)


def face_part(look, shut=False, net=(57, 45), mood=None, close=False):
    size = NEAR if close else OUT
    part = Part(Atlas(1408, 1408) if close else Atlas(1024, 1024))
    patch = part.atlas.patch(*size)
    # The eyes and the mouth get more of the picture than the cheeks and the brow.
    near = lambda v, a, b, soft: 1 / (1 + np.exp(-(v - a) / soft)) / (1 + np.exp((v - b) / soft))
    x = spread(net[0], -W / 2, W / 2, lambda v: 0.6 + near(np.abs(v), 0.011, 0.068, 0.002))
    h = spread(net[1], LOW, LOW + H, lambda v: 0.5 + 1.2 * near(v, 0.070, 0.121, 0.002) + 0.5 * near(v, 0.028, 0.044, 0.002))[::-1]
    c = paint(look, shut, mood, close, close and deep(look))
    small = lambda i: squeezed(i, (x + W / 2) * PX, (LOW + H - h) * PX, size)
    patch.rgb, patch.mask, patch.alpha = small(c.rgb), small(c.mask), small(c.alpha)
    if c.gaze:
        # The same places in the picture: from its left and its top, as shares of the whole.
        edge, whole = part.atlas.gap // 2, part.atlas.size
        across = lambda v: (edge + np.interp(v, x, np.linspace(0, 1, len(x))) * size[0]) / whole
        down = lambda v: (edge + (1 - np.interp(v, h[::-1], np.linspace(0, 1, len(h)))) * size[1]) / whole
        eyes = [[across(a), down(b), (across(a + p) - across(a - p)) / 2, (down(b - q) - down(b + q)) / 2, pupil, m] for a, b, p, q, pupil, m in c.gaze.eyes]
        lids = Image.new("RGB", (whole, whole))
        lids.paste(small(Image.merge("RGB", (c.gaze.open, c.gaze.cast, c.gaze.lights))), (edge, edge))
        part.gaze = (lids.resize((whole // 2,) * 2, Image.Resampling.BOX), [[round(float(v), 5) for v in eye] for eye in eyes])
    # The colour runs on under the clear parts, so the edges stay clean.
    # At the mouth it has the same rows as the skin under it, so that the drawn lips lie on the shaped ones.
    rows = np.sort(np.concatenate([h[(h < MOUTH[0] - 0.0015) | (h > MOUTH[-1] + 0.0015)], MOUTH]))[::-1]
    xx, hh = np.meshgrid(x, rows)
    z = front_of_face(xx, hh)
    p = np.stack([xx, hh + CHIN, z + 0.0001], -1)
    f = {**FACES[look], **(MOODS[mood] if mood else {}), **FACES[look].get(mood, {})}
    part.opens = OPENS.get(f["mouth"], 0)
    part.grid(p, patch, painted, away=(0, CHIN + 0.09, -0.2), vs=np.interp(-rows, -h, np.linspace(0, 1, len(h))))
    # Past the side of the head there is nothing to paint on.
    return part
