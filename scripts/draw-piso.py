#!/usr/bin/env python3
"""Draws Piso, the PCF cat, as chunky full-body pixel art: one strip of 20 x 20 frames per mood, in public/piso.

Piso is small on purpose (like a desktop pet): big pixels, flat colors, the whole cat from ears to paws and tail.
The app plays a strip with CSS steps. Run: python3 scripts/draw-piso.py
"""
from pathlib import Path

from PIL import Image

W = H = 20
COLORS = {
    "#": (40, 38, 52, 255),  # fur
    "W": (240, 236, 246, 255),  # chest, muzzle, paws
    "G": (250, 200, 80, 255),  # eyes, the ! and twinkles
    "P": (240, 138, 150, 255),  # nose
    "-": (150, 146, 172, 255),  # closed eyes
    "z": (176, 162, 212, 255),  # the z's of a nap
}

# Sitting, facing you. Rows from the ears down to the paws; the tail curls up on the right.
SIT = [
    ".##.......##.....",
    ".###.....###.....",
    ".###########.....",
    "#############....",
    "##GG#####GG##....",
    "##GG#####GG##....",
    "#####WPW#####....",
    ".####WWW####.....",
    "..#########...##.",
    ".###WWWWW###..#..",
    ".##WWWWWWW##..#..",
    ".##WWWWWWW##.##..",
    ".###WWWWW#####...",
    ".###########.....",
    ".WW##...##WW.....",
]


def swap(rows, row, text):
    rows = list(rows)
    rows[row] = text
    return rows


TAIL_UP = swap(swap(SIT, 7, ".####WWW####.##.."), 8, "..#########..#...")
BLINK = swap(swap(SIT, 4, "#############...."), 5, "##--#####--##....")
STEP_A = swap(SIT, 14, "..WW#...#WW......")
STEP_B = swap(SIT, 14, ".WW#.....#WW.....")
HAPPY_EYES = swap(swap(SIT, 4, "##GG#####GG##...."), 5, "#G##G###G##G#....")
ALERT = [".#.........#....."] + swap(swap(SIT, 4, "#GGG#####GGG#...."), 5, "#GGG#####GGG#....")
# A nap: lying down as a loaf, eyes closed, the tail around the paws.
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


def frame(rows, dy=0, extras=()):
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    px = img.load()
    top = H - len(rows) + dy
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch in COLORS and 0 <= top + y < H and 0 <= x + 1 < W:
                px[x + 1, top + y] = COLORS[ch]
    for kind, x0, y0 in extras:
        if kind == "bang":
            for y in range(y0, y0 + 3):
                px[x0, y] = COLORS["G"]
            px[x0, y0 + 4] = COLORS["G"]
        elif kind == "z":  # a 4 x 4 z
            for x in range(x0, x0 + 4):
                px[x, y0] = COLORS["z"]
                px[x, y0 + 3] = COLORS["z"]
            px[x0 + 2, y0 + 1] = COLORS["z"]
            px[x0 + 1, y0 + 2] = COLORS["z"]
        elif kind == "twinkle":
            for a, b in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)):
                px[x0 + a, y0 + b] = COLORS["G"]
    return img


MOODS = {
    # 12 frames: sitting, the tail flicks, one blink
    "idle": [frame(SIT)] * 4 + [frame(TAIL_UP)] * 2 + [frame(SIT)] * 2 + [frame(BLINK)] + [frame(SIT)] * 2 + [frame(TAIL_UP)],
    # 4 frames: little steps with a bob (the app moves Piso across)
    "walk": [frame(STEP_A), frame(SIT, dy=-1), frame(STEP_B), frame(SIT, dy=-1)],
    # 4 frames: ears and eyes wide, a ! that bobs
    "alert": [frame(ALERT, extras=(("bang", 16, 1),)), frame(ALERT, extras=(("bang", 16, 0),)), frame(ALERT, extras=(("bang", 16, 1),)), frame(ALERT, dy=-1, extras=(("bang", 16, 1),))],
    # 6 frames: a hop with twinkles
    "happy": [frame(HAPPY_EYES), frame(HAPPY_EYES, dy=-2), frame(HAPPY_EYES, dy=-4, extras=(("twinkle", 2, 3), ("twinkle", 17, 5))),
              frame(HAPPY_EYES, dy=-4, extras=(("twinkle", 3, 2), ("twinkle", 16, 3))), frame(HAPPY_EYES, dy=-2), frame(HAPPY_EYES)],
    # 8 frames: a loaf breathing, z's rising
    "sleepy": [frame(LOAF, extras=(("z", 15, y),)) for y in (8, 7, 6, 5, 4, 3, 2, 9)],
}

out = Path(__file__).resolve().parent.parent / "public" / "piso"
for old in out.glob("piso-*.png"):
    old.unlink()
for mood, frames in MOODS.items():
    strip = Image.new("RGBA", (W * len(frames), H), (0, 0, 0, 0))
    for i, img in enumerate(frames):
        strip.paste(img, (i * W, 0))
    strip.save(out / f"piso-{mood}.png")
    print(mood, len(frames), "frames")
