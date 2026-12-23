#!/usr/bin/env python3
"""Draws Chewy, the PCF cat, orange and white, as chunky full-body pixel art: one strip of 20 x 20 frames per mood, in public/chewy.

Chewy is built from parts (body, eyes, mouth, paws, tail, props), so every frame is a whole cat and only the part
that moves changes between frames. The app plays a strip with CSS steps. Run: python3 scripts/draw-chewy.py

Each person can recolor their pet in the app (src/lib/pet-colors.ts): it swaps these exact colors, so the fur, the
white, the outline, the eyes and the stripes ("S", the fur's own color off by one, invisible until a tabby pattern
paints it) must keep their values and not be used by any prop.
"""
import json
from pathlib import Path

from PIL import Image, ImageOps

W = H = 20
C = {
    "#": (252, 176, 96, 255),  # light orange fur
    "S": (252, 176, 97, 255),  # where a tabby's stripes go: fur until the app paints them
    "W": (255, 255, 255, 255),  # white chest, muzzle, paws
    "o": (150, 84, 36, 255),  # the brown outline, as on the app icon
    "E": (60, 34, 18, 255),  # eyes, open or shut
    "G": (250, 200, 80, 255),  # the !, the ?, twinkles, the coin
    "g": (214, 150, 40, 255),  # the coin's rim
    "P": (240, 138, 150, 255),  # nose, tongue, hearts
    "-": (150, 146, 172, 255),  # purring, a sneeze
    "K": (20, 18, 28, 255),  # an open mouth
    "z": (176, 162, 212, 255),  # the z's of a nap, music notes
    "Y": (238, 228, 210, 255),  # a parrot's beak (it keeps its color)
    "y": (150, 136, 120, 255),  # the beak's hook
    "B": (206, 158, 104, 255),  # the cardboard box
    "b": (156, 110, 66, 255),  # the box's edges
}

# The sitting body, facing you, 13 wide and 15 tall, without eyes or tail (they are added per frame).
BODY = [
    ".##.......##.",
    ".###.....###.",
    ".###S#S#S###.",
    "#############",
    "#############",
    "#############",
    "#####WPW#####",
    "S####WWW####S",
    "..#########..",
    ".###WWWWW###.",
    ".S#WWWWWWW#S.",
    ".##WWWWWWW##.",
    ".###WWWWW###.",
    ".###########.",
    ".WW##...##WW.",
]
X0, Y0 = 1, H - len(BODY)  # where the body sits in the 20 x 20 frame

EYES = {
    "open": {(2, 4): "E", (3, 4): "E", (2, 5): "E", (3, 5): "E", (9, 4): "E", (10, 4): "E", (9, 5): "E", (10, 5): "E"},
    "left": {(1, 4): "E", (2, 4): "E", (1, 5): "E", (2, 5): "E", (8, 4): "E", (9, 4): "E", (8, 5): "E", (9, 5): "E"},
    "right": {(3, 4): "E", (4, 4): "E", (3, 5): "E", (4, 5): "E", (10, 4): "E", (11, 4): "E", (10, 5): "E", (11, 5): "E"},
    "closed": {(2, 5): "E", (3, 5): "E", (9, 5): "E", (10, 5): "E"},
    "happy": {(2, 4): "E", (3, 4): "E", (1, 5): "E", (4, 5): "E", (9, 4): "E", (10, 4): "E", (8, 5): "E", (11, 5): "E"},
    "wide": {(x, y): "E" for x in (1, 2, 3, 9, 10, 11) for y in (4, 5)},
    "wink": {(2, 4): "E", (3, 4): "E", (2, 5): "E", (3, 5): "E", (9, 5): "E", (10, 5): "E"},
    "down": {(2, 5): "E", (3, 5): "E", (2, 6): "E", (3, 6): "E", (9, 5): "E", (10, 5): "E", (9, 6): "E", (10, 6): "E"},
    "up": {(2, 3): "E", (3, 3): "E", (2, 4): "E", (3, 4): "E", (9, 3): "E", (10, 3): "E", (9, 4): "E", (10, 4): "E"},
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


# A raised front paw, waving: an arm from the shoulder up to ear height, its pink pad showing, in two positions.
WAVE = {
    "a": {(12, 6): "#", (13, 5): "#", (13, 4): "#", (14, 3): "#", (14, 2): "#", (14, 1): "#", (15, 1): "#", (15, 2): "P"},
    "b": {(12, 6): "#", (13, 5): "#", (14, 4): "#", (15, 3): "#", (16, 2): "#", (16, 1): "#", (17, 1): "#", (17, 2): "P"},
}


# Both front paws up for a big stretch, halfway or all the way.
ARMS = {
    "half": {(12, 7): "#", (13, 6): "#", (14, 5): "#", (15, 4): "W", (0, 7): "#", (-1, 6): "#", (-2, 5): "#", (-3, 4): "W"},
    "up": {(12, 7): "#", (13, 6): "#", (14, 5): "#", (14, 4): "#", (14, 3): "#", (14, 2): "#", (14, 1): "W",
           (0, 7): "#", (-1, 6): "#", (-2, 5): "#", (-2, 4): "#", (-2, 3): "#", (-2, 2): "#", (-2, 1): "W"},
}


def outline(img):
    """A brown line around the cat (not its props), so its white paws and chest show on a white page."""
    px = img.load()
    edge = [(x, y) for y in range(H) for x in range(W) if px[x, y][3] == 0
            and any(0 <= x + a < W and 0 <= y + b < H and px[x + a, y + b][3] for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)))]
    for p in edge:
        px[p] = C["o"]


def cat(eyes="open", mouth="none", tail="down", legs="sit", paw=False, dy=0, dx=0, ears="normal", wave=None, arms=None, extras=()):
    grid = {}
    for y, row in enumerate(BODY):
        for x, ch in enumerate(row):
            if ch != ".":
                grid[(x, y)] = ch
    grid.update(TOP)
    if ears == "up":  # ears (or a crest) up
        grid.update(EARS_UP)
    if legs == "step_a":
        for x in range(13):
            grid.pop((x, 14), None)
        grid.update({(2, 14): PAW, (3, 14): PAW, (4, 14): "#", (8, 14): "#", (9, 14): PAW, (10, 14): PAW})
    elif legs == "step_b":
        for x in range(13):
            grid.pop((x, 14), None)
        grid.update({(0, 14): PAW, (1, 14): PAW, (2, 14): "#", (10, 14): "#", (11, 14): PAW, (12, 14): PAW})
    if paw:  # a front paw raised to the mouth (grooming) or out to the side (playing)
        grid.pop((9, 14), None)
        grid.pop((10, 14), None)
        grid[(9, 14)] = "#"
        if paw == "lick":
            grid.update({(8, 7): "W", (9, 7): "W", (9, 8): "W", (10, 8): "W"})
        else:
            grid.update({(12, 13): "W", (13, 13): "W", (13, 14): "W"})
    if wave:  # the right front paw leaves the floor to wave
        grid.pop((10, 14), None)
        grid.pop((11, 14), None)
        grid[(10, 14)] = "#"
        grid.update(WAVE[wave])
    if arms:  # the front paws leave the floor
        for x in (1, 2, 10, 11):
            grid[(x, 14)] = "#"
        grid.update(ARMS[arms])
    for i, p in enumerate(TAILS[tail]):
        grid[p] = TAIL_CH[i % len(TAIL_CH)]
    grid.update(EYES[eyes])
    grid.update(MOUTHS[mouth])

    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    px = img.load()
    for (x, y), ch in grid.items():
        X, Y = X0 + x + dx, Y0 + y + dy
        if 0 <= X < W and 0 <= Y < H:
            px[X, Y] = C[ch]
    outline(img)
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
    "note": shape(["..xx", "..x.", "xxx.", "xx.."], "z"),
    "ask": shape(["xxx", "..x", ".x.", "...", ".x."], "G"),
    # purring: little lines beside the body
    "purr_l": {(1, 0): "-", (0, 1): "-", (1, 2): "-"},
    "purr_r": {(0, 0): "-", (1, 1): "-", (0, 2): "-"},
    "puff": shape(["x.x", ".x.", "x.x"], "-"),
    "fly_open": shape(["x.x", "xKx", "x.x"], "P"),
    "fly_shut": shape(["...", "xKx", "..."], "P"),
    # a cardboard box Chewy sits in: it covers the body from the chest down
    "fish": shape([".xxx.x", "xKxxxx", ".xxx.x"], "-"),
    "fish_half": shape([".xx..", "xKx.x", ".xx.."], "-"),
    "bones": shape(["x.x.x", "xxxxx", "x.x.x"], "-"),
    "stack1": shape(["gGGg"], "x"),
    "stack2": shape(["gGGg", "gGGg"], "x"),
    "stack3": shape(["gGGg", "gGGg", "gGGg"], "x"),
    "stack4": shape(["gGGg", "gGGg", "gGGg", "gGGg"], "x"),
    "box": shape(["bbbbbbbbbbbbbbbbb", "bBBBBBBBBBBBBBBBb", "bBBBBBBBBBBBBBBBb", "bBBBbbbbbbbbbBBBb", "bBBBBBBBBBBBBBBBb", "bBBBBBBBBBBBBBBBb", "bbbbbbbbbbbbbbbbb"], "b"),
}

# The nap: lying down as a loaf, tail around the paws.
LOAF = [
    ".##.......##.....",
    ".###.....###.....",
    ".###S#S#S###.....",
    "#############....",
    "##EE#####EE##....",
    "#####WPW#####....",
    "#############S...",
    "##############S#.",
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
    outline(img)
    for kind, x0, y0 in extras:
        for (a, b), ch in PROPS[kind].items():
            px[x0 + a, y0 + b] = C[ch]
    return img


# Curled up asleep, head on the paws and the tail around the front.
CURL = [
    "....##...##......",
    "....###.###......",
    "...###S#S###.....",
    "..##EE###EE###...",
    "..####WPW######..",
    ".#############S#.",
    ".######S####S###.",
    "..S##########S##.",
    "...WW#S#S#S#S#...",
]


def lying(rows, extras=()):
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    px = img.load()
    top = H - len(rows)
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch in C:
                px[x + 1, top + y] = C[ch]
    outline(img)
    for kind, x0, y0 in extras:
        for (a, b), ch in PROPS[kind].items():
            px[x0 + a, y0 + b] = C[ch]
    return img


def floored(img, dx=0):
    """Back down on the floor after turning: the picture's lowest pixel sits on the bottom row."""
    box = img.getbbox()
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    part = img.crop(box)
    out.paste(part, (box[0] + dx, H - part.height), part)
    return out


def turned(img, degrees, dx=0):
    return floored(img.rotate(degrees), dx)


def mirrored(img):
    return ImageOps.mirror(img)


def confetti(fall):
    """Bits of confetti falling: each one a pixel of the prop colors, a little lower each frame."""
    bits = [(1, 0, "G"), (5, 2, "P"), (9, 1, "z"), (14, 0, "G"), (17, 3, "P"), (3, 5, "z"), (12, 4, "-"), (18, 6, "G")]
    return {(x, (y + fall) % 12): ch for x, y, ch in bits}


PROPS["confetti"] = {}


def party(fall, **pose):
    img = cat(**pose)
    px = img.load()
    for (x, y), ch in confetti(fall).items():
        if not px[x, y][3]:
            px[x, y] = C[ch]
    return img


# how far off its floor a carried pet hangs, so its dangling feet fit in the frame
LIFT = 1


def held(i):
    """Carried about by someone's hand: feet dangling and swinging, a little surprised."""
    global TOP
    keep, feet = TOP, ((1, 2, 10, 11) if PAW == "W" else (4, 5, 7, 8))
    swing = (-1, 0, 1, 0)[i]
    TOP = {**keep, **{(x, 14): "#" for x in feet}, **{(x + swing, 15): PAW for x in feet}}
    img = cat(eyes=("wide", "wide", "wide", "closed")[i], dy=-LIFT, mouth="small" if i == 1 else "none")
    TOP = keep
    return img


# Each mood: its frames and how long each frame shows (ms). The app reads src/components/chewy/moods.json.
def moods():
    """Every mood of the pet now set in BODY, TAILS and the rest (see SPECIES)."""
    return {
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
        # curled up in a ball, z's rising (the other way to nap)
        "curl": (420, [lying(CURL, extras=(("z", 15, y),)) for y in (8, 7, 6, 5, 4, 3, 2, 9)]),
        # a big stretch, both paws up, and a yawn at the top
        "stretch": (230, [cat(dx=1), cat(dx=1, eyes="closed", arms="half"), cat(dx=1, eyes="closed", arms="up", dy=-1), cat(dx=1, eyes="closed", mouth="yawn", arms="up", dy=-1),
                          cat(dx=1, eyes="closed", mouth="yawn", arms="up", dy=-1), cat(dx=1, eyes="closed", arms="half"), cat(dx=1, eyes="happy"), cat()]),
        # over on its back, a wiggle, and up again
        "rollover": (200, [cat(eyes="happy"), turned(cat(eyes="happy", tail="mid"), 90), turned(cat(eyes="happy", tail="up"), 180),
                           turned(cat(eyes="happy", tail="up"), 180, dx=-1), turned(cat(eyes="happy", tail="up"), 180, dx=1),
                           turned(cat(eyes="happy", tail="up"), 180, dx=0), turned(cat(eyes="happy", tail="mid"), 270), cat(eyes="happy")]),
        # round and round after its own tail, then a little dizzy
        "chase": (140, [cat(eyes="right", tail="up"), cat(eyes="right", tail="mid", dx=1), mirrored(cat(eyes="right", tail="up")),
                        mirrored(cat(eyes="right", tail="mid", dx=1)), cat(eyes="right", tail="up", paw="out", dy=-1), mirrored(cat(eyes="right", tail="up", paw="out", dy=-1)),
                        cat(eyes="right", tail="up"), mirrored(cat(eyes="right", tail="mid")), cat(eyes="closed", tail="mid", extras=(("twinkle", 15, 2),)), cat(eyes="happy")]),
        # a crouch and a big jump
        "jump": (140, [cat(), cat(eyes="closed", dy=1), cat(eyes="wide", dy=-2, tail="up"), cat(eyes="wide", ears="up", dy=-5, tail="up"),
                       cat(eyes="happy", dy=-5, tail="up"), cat(eyes="happy", dy=-2, tail="mid"), cat(eyes="closed", dy=1), cat(eyes="happy")]),
        # a fish snack, down to the bones
        "snack": (260, [cat(eyes="down", extras=(("fish", 13, 17),)), cat(eyes="down", mouth="small", dy=1, extras=(("fish", 13, 17),)),
                        cat(eyes="closed", mouth="small", dy=1, extras=(("fish_half", 14, 17),)), cat(eyes="closed", dy=1, extras=(("fish_half", 14, 17),)),
                        cat(eyes="closed", mouth="small", dy=1, extras=(("bones", 14, 17),)), cat(eyes="happy", extras=(("bones", 14, 17),)),
                        cat(eyes="happy", tail="up", extras=(("bones", 14, 17), ("heart", 14, 3)))]),
        # counting the petty cash: a stack of peso coins, one by one
        "count": (260, [cat(eyes="right", paw="out", extras=(("stack1", 15, 19),)), cat(eyes="right", extras=(("stack1", 15, 19),)),
                        cat(eyes="right", paw="out", extras=(("stack2", 15, 18),)), cat(eyes="right", mouth="small", extras=(("stack2", 15, 18),)),
                        cat(eyes="right", paw="out", extras=(("stack3", 15, 17),)), cat(eyes="right", paw="out", extras=(("stack4", 15, 16),)),
                        cat(eyes="happy", tail="up", extras=(("stack4", 15, 16), ("twinkle", 15, 11))), cat(eyes="happy", tail="mid", extras=(("stack4", 15, 16),))]),
        # hiding past the edge, peeking in, then coming over
        "peek": (220, [cat(dx=15, eyes="left"), cat(dx=12, eyes="left"), cat(dx=9, eyes="left", ears="up"), cat(dx=9, eyes="wink"),
                       cat(dx=9, eyes="left"), cat(dx=6, legs="step_a"), cat(dx=3, legs="step_b"), cat(eyes="happy")]),
        # a big win: a hop in falling confetti
        "celebrate": (150, [party(0, eyes="happy"), party(2, eyes="happy", dy=-2, tail="up"), party(4, eyes="happy", dy=-4, dx=1, tail="up", arms="up"),
                            party(6, eyes="happy", dy=-4, dx=1, tail="up", arms="up"), party(8, eyes="happy", dy=-2, dx=1, tail="mid", arms="half"),
                            party(10, eyes="happy"), party(12, eyes="happy", tail="up"), party(14, eyes="happy")]),
        # being petted: eyes shut with joy, the tail swishing, purring on both sides, a heart at the end
        "purr": (200, [cat(eyes="happy", tail="mid", extras=(("purr_l", 0, 11),)), cat(eyes="closed", tail="up", extras=(("purr_r", 16, 13),)),
                       cat(eyes="happy", tail="mid", extras=(("purr_l", 0, 12),)), cat(eyes="closed", tail="up", extras=(("purr_r", 16, 14),)),
                       cat(eyes="happy", tail="mid", extras=(("purr_l", 0, 11), ("heart", 15, 2))), cat(eyes="closed", tail="up", extras=(("purr_r", 16, 13), ("heart", 15, 1)))]),
        # hello! a paw up, waving
        "wave": (180, [cat(eyes="happy", tail="none", wave="a"), cat(eyes="happy", tail="none", wave="b"), cat(eyes="happy", tail="none", wave="a"),
                       cat(eyes="happy", tail="none", wave="b"), cat(eyes="happy", tail="none", wave="a"), cat(eyes="open", tail="none", wave="a")]),
        # a wink and a twinkle
        "wink": (220, [cat(), cat(eyes="wink", tail="mid"), cat(eyes="wink", tail="up", extras=(("twinkle", 15, 2),)),
                       cat(eyes="wink", tail="up", extras=(("twinkle", 15, 2),)), cat(eyes="wink", tail="mid"), cat()]),
        # a little dance, side to side, with music
        "dance": (170, [cat(eyes="happy", dx=-1, tail="up", extras=(("note", 15, 3),)), cat(eyes="happy", dy=-1, tail="mid", extras=(("note", 15, 2),)),
                        cat(eyes="happy", dx=1, tail="up", extras=(("note", 15, 1),)), cat(eyes="happy", dy=-1, tail="mid", extras=(("note", 15, 0),)),
                        cat(eyes="happy", dx=-1, tail="up", extras=(("note", 0, 2),)), cat(eyes="happy", dy=-1, tail="mid", extras=(("note", 0, 1),)),
                        cat(eyes="happy", dx=1, tail="up", extras=(("note", 0, 0),)), cat(eyes="happy", tail="mid")]),
        # if it fits, it sits: a box, a look around, a duck down and back up
        "box": (300, [cat(tail="none", dy=1, extras=(("box", 0, 13),)), cat(eyes="left", tail="none", dy=1, extras=(("box", 0, 13),)),
                      cat(eyes="right", tail="none", dy=1, extras=(("box", 0, 13),)), cat(eyes="closed", tail="none", dy=3, extras=(("box", 0, 13),)),
                      cat(eyes="closed", tail="none", dy=5, extras=(("box", 0, 13),)), cat(eyes="wide", tail="none", dy=1, extras=(("box", 0, 13),)),
                      cat(eyes="happy", tail="none", dy=1, extras=(("box", 0, 13),)), cat(tail="none", dy=1, extras=(("box", 0, 13),))]),
        # thinking: eyes up, a ? that bobs
        "think": (300, [cat(eyes="up", tail="mid", extras=(("ask", 16, 1),)), cat(eyes="up", tail="mid", extras=(("ask", 16, 0),)),
                        cat(eyes="up", tail="up", extras=(("ask", 16, 1),)), cat(eyes="up", tail="up", extras=(("ask", 16, 2),)),
                        cat(eyes="left", tail="mid", extras=(("ask", 16, 1),)), cat(eyes="open", tail="mid")]),
        # ah… ah… choo!
        "sneeze": (180, [cat(eyes="closed"), cat(eyes="closed", mouth="small", dy=-1), cat(eyes="closed", mouth="yawn", dy=-1),
                         cat(eyes="closed", mouth="small", extras=(("puff", 0, 2), ("puff", 16, 3))), cat(eyes="wide", extras=(("puff", 0, 1),)), cat(), cat()]),
        # a butterfly flits past; Chewy watches it, and has a go
        "butterfly": (220, [cat(eyes="left", extras=(("fly_open", 1, 2),)), cat(eyes="left", extras=(("fly_shut", 4, 1),)), cat(eyes="up", extras=(("fly_open", 8, 0),)),
                            cat(eyes="right", tail="mid", extras=(("fly_shut", 12, 1),)), cat(eyes="right", tail="up", extras=(("fly_open", 16, 2),)),
                            cat(eyes="right", tail="up", wave="b", extras=(("fly_shut", 16, 0),)), cat(eyes="right", tail="mid", extras=(("fly_open", 13, 0),)),
                            cat(eyes="up", extras=(("fly_shut", 8, 0),)), cat(eyes="happy", extras=(("fly_open", 3, 1),)), cat(eyes="happy")]),
        # picked up and carried
        "held": (170, [held(i) for i in range(4)]),
        # on the ride home: paws in the air
        "ride": (220, [cat(eyes="happy", dx=1, tail="up", arms=arms) for arms in ("half", "up", "half", "up")]),
    }

# ---------------------------------------------------------------- the other pets
# Each pet is the same 13 x 15 sitting body, so every move fits them all: a face at rows 4 to 8, front paws at row 14.
CAT = dict(BODY=BODY, TOP={}, EARS_UP={(1, -1): "#", (11, -1): "#"}, PAW="W", TAILS=TAILS, TAIL_CH="#S", LOAF=LOAF, CURL=CURL)

# A dog: floppy ears ("S", so a tabby pattern gives it darker ears), a black nose, a wagging tail.
DOG = dict(
    BODY=[
        "...#######...",
        "..#########..",
        "SS#########SS",
        "SS#########SS",
        "SS#########SS",
        "SS#########SS",
        "SS####K####SS",
        ".S##WWWWW##S.",
        "..##WWWWW##..",
        ".###WWWWW###.",
        ".##WWWWWWW##.",
        ".##WWWWWWW##.",
        ".###WWWWW###.",
        ".###########.",
        ".WW##...##WW.",
    ],
    TOP={}, EARS_UP={(0, 1): "S", (12, 1): "S", (1, 1): "S", (11, 1): "S"}, PAW="W", TAIL_CH="#",
    TAILS={
        "down": [(12, 12), (13, 12), (14, 11), (15, 10), (15, 9)],
        "mid": [(12, 12), (13, 11), (14, 10), (15, 9), (16, 8)],
        "up": [(12, 12), (13, 11), (13, 10), (14, 9), (14, 8), (14, 7)],
        "none": [],
    },
    LOAF=[
        "..#######........",
        ".#########.......",
        "S#########S......",
        "S#EE###EE#S......",
        "S####K####S......",
        "S#########S#.....",
        "##############...",
        "##############S#.",
        ".WWW#########WW#.",
    ],
    CURL=[
        "...#######.......",
        "..#########......",
        ".S#########S.....",
        ".S#EE###EE#S###..",
        ".S####K####S####.",
        ".##############S.",
        ".###############.",
        "..##############.",
        "...WW#########...",
    ],
)

# A bunny: long ears with pink insides, a pink nose, a white puff of a tail.
BUNNY = dict(
    BODY=[
        "...##...##...",
        "..#########..",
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
    ],
    TOP={(x, y): ch for y in range(-5, 0) for x, ch in ((3, "#"), (4, "P"), (8, "P"), (9, "#"))},
    EARS_UP={(3, -6): "#", (4, -6): "#", (8, -6): "#", (9, -6): "#"},
    PAW="W", TAIL_CH="W",
    TAILS={"down": [(13, 12), (13, 13), (14, 12)], "mid": [(13, 11), (13, 12), (14, 11)], "up": [(13, 10), (13, 11), (14, 10), (14, 11)], "none": []},
    LOAF=[
        "..#P#...#P#......",
        "..#P#...#P#......",
        "..###...###......",
        ".###########.....",
        "#############....",
        "##EE#####EE##....",
        "#####WPW#####....",
        "#############WW..",
        ".WWW#########WW#.",
    ],
    CURL=[
        "....#######......",
        "...#########PPP#.",
        "..##EE###EE#####.",
        "..####WPW######..",
        ".#############WW.",
        ".###############.",
        "..#############..",
        "...WW########....",
    ],
)

# A parrot: a tuft, a pale hooked beak (it keeps its color), folded wings ("S", a shade darker), gold feet.
PARROT = dict(
    BODY=[
        "....#.#......",
        ".....###.....",
        "...#######...",
        "..#########..",
        ".###########.",
        ".###########.",
        ".####YYY####.",
        "..###YYy###..",
        "..S###y###S..",
        ".SS#WWWWW#SS.",
        ".SS#WWWWW#SS.",
        ".SS#WWWWW#SS.",
        "..S#WWWWW#S..",
        "...#######...",
        "....gg.gg....",
    ],
    TOP={}, EARS_UP={(5, -1): "#", (3, 0): "#"}, PAW="g", TAIL_CH="#S",
    TAILS={
        "down": [(10, 13), (11, 13), (12, 14), (13, 14), (14, 14), (15, 14)],
        "mid": [(10, 13), (11, 13), (12, 13), (13, 12), (14, 12), (15, 11)],
        "up": [(10, 13), (11, 12), (12, 12), (13, 11), (14, 10), (15, 9)],
        "none": [],
    },
    LOAF=[
        ".....#.#.........",
        "......###........",
        "...#######.......",
        "..##EE#EE##......",
        "..###YYY###......",
        ".S##WWyWW##S.....",
        ".S##WWWWW##SSS...",
        "..S##WWW##S.SSSS.",
        "...#######.......",
        "....gg.gg........",
    ],
    CURL=[
        "....#####........",
        "...#######.......",
        "..##########.....",
        ".#EE#########....",
        ".##YY#SSSSS###...",
        ".S#WWWW#SSSSS##..",
        "..S#WWWW####S##SS",
        "...#######..SSSS.",
        "....gg.gg........",
    ],
)

# the cat's pictures keep their old names (chewy-*.png); the others are dog-*.png and so on
SPECIES = {"chewy": CAT, "dog": DOG, "bunny": BUNNY, "parrot": PARROT}

PUBLIC = Path(__file__).resolve().parent.parent / "public" / "chewy"


def main():
    for prefix in SPECIES:
        for old in PUBLIC.glob(f"{prefix}-*.png"):
            old.unlink()
    timing = None
    for prefix, parts in SPECIES.items():
        globals().update(parts)
        made = {}
        for mood, (ms, frames) in moods().items():
            save(PUBLIC / f"{prefix}-{mood}.png", frames)
            made[mood] = {"frames": len(frames), "ms": ms * len(frames)}
        # every pet plays the same timing, so one moods.json serves them all
        assert timing is None or made == timing, prefix
        timing = made
        print(prefix, len(made), "moods")
    (Path(__file__).resolve().parent.parent / "src" / "components" / "chewy" / "moods.json").write_text(json.dumps(timing, indent=2) + "\n")


def save(path, frames):
    """One strip: the frames side by side."""
    w, h = frames[0].size
    strip = Image.new("RGBA", (w * len(frames), h), (0, 0, 0, 0))
    for i, img in enumerate(frames):
        strip.paste(img, (i * w, 0))
    strip.save(path)


# scripts/draw-chewy-extras.py borrows the pets from here for the Christmas pictures
if __name__ == "__main__":
    main()
