#!/usr/bin/env python3
"""Draws Piso, the PCF cat, as chunky full-body pixel art: one strip of 20 x 20 frames per mood, in public/piso.

Piso is built from parts (body, eyes, mouth, paws, tail, props), so every frame is a whole cat and only the part
that moves changes between frames. The app plays a strip with CSS steps. Run: python3 scripts/draw-piso.py
"""
import json
from pathlib import Path

from PIL import Image

W = H = 20
C = {
    "#": (40, 38, 52, 255),  # fur
    "W": (240, 236, 246, 255),  # chest, muzzle, paws
    "G": (250, 200, 80, 255),  # eyes, the !, twinkles, the coin
    "g": (214, 150, 40, 255),  # the coin's rim
    "P": (240, 138, 150, 255),  # nose, tongue, hearts
    "-": (150, 146, 172, 255),  # closed eyes
    "K": (20, 18, 28, 255),  # an open mouth
    "z": (176, 162, 212, 255),  # the z's of a nap
}

# The sitting body, facing you, 13 wide and 15 tall, without eyes or tail (they are added per frame).
BODY = [
    ".##.......##.",
    ".###.....###.",
    ".###########.",
    "#############",
    "#############",
    "#############",
    "#####WPW#####",
    ".####WWW####.",
    "..#########..",
    ".###WWWWW###.",
    ".##WWWWWWW##.",
    ".##WWWWWWW##.",
    ".###WWWWW###.",
    ".###########.",
    ".WW##...##WW.",
]
X0, Y0 = 1, H - len(BODY)  # where the body sits in the 20 x 20 frame

EYES = {
    "open": {(2, 4): "G", (3, 4): "G", (2, 5): "G", (3, 5): "G", (9, 4): "G", (10, 4): "G", (9, 5): "G", (10, 5): "G"},
    "left": {(1, 4): "G", (2, 4): "G", (1, 5): "G", (2, 5): "G", (8, 4): "G", (9, 4): "G", (8, 5): "G", (9, 5): "G"},
    "right": {(3, 4): "G", (4, 4): "G", (3, 5): "G", (4, 5): "G", (10, 4): "G", (11, 4): "G", (10, 5): "G", (11, 5): "G"},
    "closed": {(2, 5): "-", (3, 5): "-", (9, 5): "-", (10, 5): "-"},
    "happy": {(2, 4): "G", (3, 4): "G", (1, 5): "G", (4, 5): "G", (9, 4): "G", (10, 4): "G", (8, 5): "G", (11, 5): "G"},
    "wide": {(x, y): "G" for x in (1, 2, 3, 9, 10, 11) for y in (4, 5)},
}
MOUTHS = {
    "none": {},
    "yawn": {(5, 7): "K", (6, 7): "P", (7, 7): "K", (6, 8): "K"},
    "small": {(6, 7): "K"},
}
# The tail curls up on the right; each pose is one connected line of pixels from the body.
TAILS = {
    "down": [(12, 12), (13, 12), (13, 11), (14, 11), (14, 10), (14, 9), (14, 8), (15, 8)],
    "mid": [(12, 12), (13, 12), (14, 12), (14, 11), (15, 11), (15, 10), (16, 10), (16, 9)],
    "up": [(12, 12), (13, 12), (13, 11), (13, 10), (14, 10), (14, 9), (14, 8), (14, 7), (13, 6)],
    "none": [],
}


def cat(eyes="open", mouth="none", tail="down", legs="sit", paw=False, dy=0, ears="normal", extras=()):
    grid = {}
    for y, row in enumerate(BODY):
        for x, ch in enumerate(row):
            if ch != ".":
                grid[(x, y)] = ch
    if ears == "up":  # the ears stand a pixel taller
        for x in (1, 11):
            grid[(x, -1)] = "#"
    if legs == "step_a":
        for x in range(13):
            grid.pop((x, 14), None)
        grid.update({(2, 14): "W", (3, 14): "W", (4, 14): "#", (8, 14): "#", (9, 14): "W", (10, 14): "W"})
    elif legs == "step_b":
        for x in range(13):
            grid.pop((x, 14), None)
        grid.update({(0, 14): "W", (1, 14): "W", (2, 14): "#", (10, 14): "#", (11, 14): "W", (12, 14): "W"})
    if paw:  # a front paw raised to the mouth (grooming) or out to the side (playing)
        grid.pop((9, 14), None)
        grid.pop((10, 14), None)
        grid[(9, 14)] = "#"
        if paw == "lick":
            grid.update({(8, 7): "W", (9, 7): "W", (9, 8): "W", (10, 8): "W"})
        else:
            grid.update({(12, 13): "W", (13, 13): "W", (13, 14): "W"})
    for p in TAILS[tail]:
        grid[p] = "#"
    grid.update(EYES[eyes])
    grid.update(MOUTHS[mouth])

    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    px = img.load()
    for (x, y), ch in grid.items():
        X, Y = X0 + x, Y0 + y + dy
        if 0 <= X < W and 0 <= Y < H:
            px[X, Y] = C[ch]
    for kind, x0, y0 in extras:
        for (a, b), ch in PROPS[kind].items():
            if 0 <= x0 + a < W and 0 <= y0 + b < H:
                px[x0 + a, y0 + b] = C[ch]
    return img


def shape(rows, mark):
    return {(x, y): mark if ch == "x" else ch for y, row in enumerate(rows) for x, ch in enumerate(row) if ch != "."}


PROPS = {
    "bang": {(0, 0): "G", (0, 1): "G", (0, 2): "G", (0, 4): "G"},
    "z": shape(["xxxx", "..x.", ".x..", "xxxx"], "z"),
    "twinkle": {(1, 0): "G", (0, 1): "G", (1, 1): "G", (2, 1): "G", (1, 2): "G"},
    "heart": shape([".x.x.", "xxxxx", ".xxx.", "..x.."], "P"),
    "coin": shape([".gg.", "gGGg", "gGGg", ".gg."], "x"),
}

# The nap: lying down as a loaf, tail around the paws.
LOAF = [
    ".##.......##.....",
    ".###.....###.....",
    ".###########.....",
    "#############....",
    "##--#####--##....",
    "#####WPW#####....",
    "##############...",
    "################.",
    ".WWW#########WW#.",
]


def loaf(extras=()):
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    px = img.load()
    top = H - len(LOAF)
    for y, row in enumerate(LOAF):
        for x, ch in enumerate(row):
            if ch in C:
                px[x + 1, top + y] = C[ch]
    for kind, x0, y0 in extras:
        for (a, b), ch in PROPS[kind].items():
            px[x0 + a, y0 + b] = C[ch]
    return img


# Each mood: its frames and how long each frame shows (ms). The app reads public/piso/moods.json.
MOODS = {
    # sitting: a slow tail swish and one blink; only the tail and eyelids move
    "idle": (300, [cat(), cat(), cat(), cat(tail="mid"), cat(tail="up"), cat(tail="up"), cat(tail="mid"), cat(), cat(), cat(eyes="closed"), cat(), cat()]),
    # little steps with a bob, the tail swinging
    "walk": (150, [cat(legs="step_a", tail="mid"), cat(dy=-1, tail="down"), cat(legs="step_b", tail="mid"), cat(dy=-1, tail="up")]),
    # looking left, then right, then at you
    "look": (350, [cat(eyes="left"), cat(eyes="left"), cat(eyes="left", tail="mid"), cat(), cat(eyes="right"), cat(eyes="right"), cat(eyes="right", tail="mid"), cat()]),
    # a big yawn
    "yawn": (260, [cat(), cat(eyes="closed"), cat(eyes="closed", mouth="yawn"), cat(eyes="closed", mouth="yawn", dy=-1), cat(eyes="closed", mouth="yawn"), cat(eyes="closed"), cat()]),
    # licking a paw
    "groom": (220, [cat(eyes="closed", paw="lick"), cat(eyes="closed", paw="lick", mouth="small"), cat(eyes="closed", paw="lick"), cat(eyes="closed", paw="lick", mouth="small"), cat(eyes="closed", paw="lick"), cat()]),
    # batting a peso coin about
    "play": (170, [cat(eyes="right", extras=(("coin", 15, 15),)), cat(eyes="right", paw="out", extras=(("coin", 15, 15),)),
                   cat(eyes="right", paw="out", tail="up", extras=(("coin", 16, 12),)), cat(eyes="right", tail="up", extras=(("coin", 16, 9),)),
                   cat(eyes="right", dy=-1, tail="mid", extras=(("coin", 16, 11),)), cat(eyes="right", extras=(("coin", 15, 14),)),
                   cat(eyes="happy", extras=(("coin", 15, 15),)), cat(eyes="happy", extras=(("coin", 15, 15),))]),
    # being petted: happy eyes and a heart floating up
    "love": (220, [cat(eyes="happy", tail="mid", extras=(("heart", 14, 5),)), cat(eyes="happy", tail="up", extras=(("heart", 14, 4),)),
                   cat(eyes="happy", tail="up", extras=(("heart", 15, 3),)), cat(eyes="happy", tail="mid", extras=(("heart", 15, 2),)),
                   cat(eyes="happy", extras=(("heart", 15, 1),)), cat(eyes="happy", extras=(("heart", 15, 0),))]),
    # ears and eyes wide, a ! that bobs
    "alert": (250, [cat(eyes="wide", ears="up", tail="up", extras=(("bang", 16, 1),)), cat(eyes="wide", ears="up", tail="up", extras=(("bang", 16, 0),)),
                    cat(eyes="wide", ears="up", tail="mid", extras=(("bang", 16, 1),)), cat(eyes="wide", ears="up", tail="up", extras=(("bang", 16, 2),))]),
    # a hop with twinkles
    "happy": (150, [cat(eyes="happy"), cat(eyes="happy", dy=-2, tail="up"), cat(eyes="happy", dy=-4, tail="up", extras=(("twinkle", 1, 3), ("twinkle", 16, 5))),
                    cat(eyes="happy", dy=-4, tail="up", extras=(("twinkle", 2, 2), ("twinkle", 15, 3))), cat(eyes="happy", dy=-2, tail="mid"), cat(eyes="happy")]),
    # a loaf breathing, z's rising
    "sleepy": (400, [loaf(extras=(("z", 15, y),)) for y in (8, 7, 6, 5, 4, 3, 2, 9)]),
}

out = Path(__file__).resolve().parent.parent / "public" / "piso"
for old in out.glob("piso-*.png"):
    old.unlink()
timing = {}
for mood, (ms, frames) in MOODS.items():
    strip = Image.new("RGBA", (W * len(frames), H), (0, 0, 0, 0))
    for i, img in enumerate(frames):
        strip.paste(img, (i * W, 0))
    strip.save(out / f"piso-{mood}.png")
    timing[mood] = {"frames": len(frames), "ms": ms * len(frames)}
    print(mood, len(frames), "frames")
(Path(__file__).resolve().parent.parent / "src" / "components" / "piso" / "moods.json").write_text(json.dumps(timing, indent=2) + "\n")
