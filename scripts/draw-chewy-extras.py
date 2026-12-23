#!/usr/bin/env python3
"""Draws what the pets need besides themselves: their Christmas party pictures, in public/chewy/christmas (the same
moods as scripts/draw-chewy.py, each animal in its own outfit), and the rides that bring a dropped pet home, in
public/chewy/rides. Run after draw-chewy.py: python3 scripts/draw-chewy-extras.py

The Christmas frames are 20 x 26, six rows taller than the everyday ones, so a hat still fits when the pet jumps.
A pet's own colors are swapped in afterwards (src/lib/pet-colors.ts), so no outfit may use one of those five colors;
the check below stops the script if one does.
"""
import importlib.util
import json
import math
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("draw_chewy", HERE / "draw-chewy.py")
pets = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pets)
# the pets' own names, changed here for this script only
ns = vars(pets)

UP = 6
W, H = 20, 20 + UP
ns["H"], ns["Y0"], ns["LIFT"] = H, H - 15, 2
C = ns["C"]
C.update({
    "R": (214, 40, 57, 255), "r": (150, 20, 38, 255),   # Santa red
    "N": (38, 146, 84, 255), "n": (18, 92, 52, 255),    # elf green
    "V": (248, 250, 253, 255), "v": (206, 216, 230, 255),  # fur trim: not pure white, so the pet's colors leave it
    "A": (158, 106, 62, 255), "a": (104, 64, 34, 255),  # antlers
    "U": (72, 160, 244, 255), "I": (120, 190, 240, 255),  # a blue bulb, a snowflake
    "c": (184, 112, 58, 255), "D": (96, 74, 40, 255),   # gingerbread, a bulb that is off
    "d": (172, 114, 66, 255), "e": (220, 178, 130, 255),  # the reindeer
})
# a car's paint and glass
C.update({"T": (36, 126, 214, 255), "t": (22, 82, 156, 255), "q": (176, 220, 246, 255), "k": (44, 44, 54, 255)})
swapped = {C[ch][:3] for ch in "#SWoE"}
assert not [ch for ch in "RrNnVvAaUIcDdeTtqk" if C[ch][:3] in swapped], "an outfit uses a color the app swaps"
SHAPE = ns["shape"]


def at(rows, x, y):
    return {(x + a, y + b): ch for (a, b), ch in SHAPE(rows, "x").items()}


# ------------------------------------------------- outfits: IN is outlined with the pet, ON is laid over the outline
SANTA = at([".....RR.....", "...RRRRRVV..", "..RRRRRrVV..", "..RRRRRr....", ".VVVVVVV...."], 2, -3)
ELF = at(["....G....", "....N....", "...NNN...", "...NNn...", "..NNNNn..", ".RRRRRRR."], 2, -5)
STAR = at(["..G..", "..G..", "GGGGG", ".GGG.", ".G.G."], 4, -5)
ANTLER = at(["A...", "A.A.", "AAA.", ".aA.", "..Aa", "..Aa"], 0, -7)
ANTLERS = {**ANTLER, **{(12 - x, y): ch for (x, y), ch in ANTLER.items()}}


def scarf(main, stripe, tail=True):
    g = {(x, 8): (stripe if x % 3 == 0 else main) for x in range(2, 11)}
    if tail:
        g.update({(8, 9): main, (9, 9): main, (8, 10): stripe, (9, 10): stripe, (8, 11): main, (9, 11): main})
    return g


NOSE = {(5, 5): "V", (6, 5): "R", (7, 5): "R", (5, 6): "R", (6, 6): "R", (7, 6): "r"}
BULBS = [(3, 9), (5, 10), (7, 10), (9, 9), (2, 11), (4, 12), (6, 12), (8, 12), (10, 11)]
clock = {"n": 0}


def lights(dx=0, dy=0):
    step = clock["n"] // 2
    return {(x + dx, y + dy): "RGUr"[(i + step) % 4] for i, (x, y) in enumerate(BULBS)}


# for each pet: what goes under the outline and over it, sitting; and where its hat goes on the two naps
OUT = {
    "chewy": dict(head=SANTA, neck={**scarf("N", "R"), (6, 9): "G"}, on={}, loaf=(0, 0), curl=(1, 1), nose=None),
    "dog": dict(head={}, neck={**scarf("R", "V"), **NOSE}, on=ANTLERS, loaf=(-1, 0), curl=(0, 0), nose=((5, 4), (6, 4))),
    "bunny": dict(head=ELF, neck=scarf("R", "V"), on={}, loaf=(0, 3), curl=(1, 0), nose=None),
    "parrot": dict(head=STAR, neck={}, on={}, loaf=(1, 0), curl=(0, 0), nose=None),
}
now = {}


def paint(img, cells, ox, oy, over=True):
    px = img.load()
    for (x, y), ch in cells.items():
        X, Y = ox + x, oy + y
        if 0 <= X < W and 0 <= Y < H and (over or not px[X, Y][3]):
            px[X, Y] = C[ch]
    return img


def shifted(extras):
    return tuple((k, x, y + UP) for k, x, y in extras)


_cat, _loaf, _lying = ns["cat"], ns["loaf"], ns["lying"]


def cat(dx=0, dy=0, extras=(), **pose):
    clock["n"] += 1
    img = _cat(dx=dx, dy=dy, extras=shifted(extras), **pose)
    paint(img, now["on"], 1 + dx, H - 15 + dy)
    if now["name"] == "parrot":
        # the lights go on the bird only, not on a box or a coin in front of it
        plain = _cat(dx=dx, dy=dy, **pose)
        a, b = img.load(), plain.load()
        for (x, y), ch in lights(1 + dx, H - 15 + dy).items():
            if 0 <= x < W and 0 <= y < H and b[x, y][3] and a[x, y] == b[x, y]:
                a[x, y] = C[ch]
    return img


def dressed(rows, off, nose):
    """The hat worked into the rows of a nap, so it gets the outline too."""
    grid = {(x, y): ch for y, r in enumerate(rows) for x, ch in enumerate(r) if ch != "."}
    grid.update({(x + off[0], y + off[1]): ch for (x, y), ch in now["head"].items()})
    if nose:
        x, y = nose
        grid.update({(x - 1, y): "V", (x, y): "R", (x + 1, y): "R", (x - 1, y + 1): "R", (x, y + 1): "R", (x + 1, y + 1): "r"})
    top = min(y for _, y in grid)
    return ["".join(grid.get((x, y), ".") for x in range(19)) for y in range(min(top, 0), len(rows))]


def nap(rows, off, nose, extras):
    ns["LOAF"] = dressed(rows, off, nose)
    img = _loaf(extras=())
    paint(img, now["on"], 1 + off[0], H - len(rows) + off[1])
    for k, x0, y0 in extras:
        paint(img, ns["PROPS"][k], x0, y0)
    return img


def turned(img, degrees, dx=0):
    """Rolled over: turned whole, set on the floor and centred."""
    t = img.rotate(degrees, expand=True)
    t = t.crop(t.getbbox())
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    out.paste(t, ((W - t.width) // 2 + dx, H - t.height), t)
    return out


def confetti(fall):
    bits = [(1, 0, "I"), (5, 2, "R"), (9, 1, "G"), (14, 0, "I"), (17, 3, "N"), (3, 7, "G"), (12, 5, "I"), (18, 9, "R"), (0, 12, "N"), (7, 10, "I")]
    return {(x, (y + fall) % 18): ch for x, y, ch in bits}


P = ns["PROPS"]
P["coin"] = SHAPE([".gG.", "RVRr", "RRRr", ".rr."], "x")  # a bauble to bat
P["fly_open"] = SHAPE(["I.I", ".I.", "I.I"], "x")  # a snowflake to chase
P["fly_shut"] = SHAPE([".I.", "III", ".I."], "x")
P["note"] = SHAPE(["..xx", "..x.", "xxx.", "xx.."], "R")
man = [".ccc.", ".KcK.", "ccVcc", ".ccc.", ".cVc.", ".c.c."]
P["fish"] = {(x, y - 3): ch for (x, y), ch in SHAPE(man, "x").items()}  # a gingerbread man, then half, then crumbs
P["fish_half"] = {(x - 1, y - 3): ch for (x, y), ch in SHAPE([".....", ".....", "cc...", ".ccc.", ".cVc.", ".c.c."], "x").items()}
P["bones"] = SHAPE(["....", "c..c", ".c.c"], "x")
P["box"] = SHAPE(["rrrrrrrGGGrrrrrrr", "rRRRRRRGGGRRRRRRr", "rRRRRRRGGGRRRRRRr", "rGGGGGGGGGGGGGGGr", "rRRRRRRGGGRRRRRRr", "rRRRRRRGGGRRRRRRr", "rrrrrrrGGGrrrrrrr"], "x")
ns.update(cat=cat, turned=turned, confetti=confetti)


def sprite(rows, line=None):
    w, h = max(map(len, rows)), len(rows)
    img = Image.new("RGBA", (w + 2, h + 2), (0, 0, 0, 0))
    px = img.load()
    for y, r in enumerate(rows):
        for x, ch in enumerate(r):
            if ch in C:
                px[x + 1, y + 1] = C[ch]
    if line:
        edge = [(x, y) for y in range(h + 2) for x in range(w + 2) if not px[x, y][3] and any(
            0 <= x + a < w + 2 and 0 <= y + b < h + 2 and px[x + a, y + b][3] and px[x + a, y + b] != line for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)))]
        for p in edge:
            px[p] = line
    return img


LINE = (84, 34, 30, 255)
SLEIGH = [
    "VV......................",
    "RRV.....................",
    "RRRV..................gg",
    "RRRR.................g.g",
    "RRRRR..............VV..g",
    "RRRRRRR..........VVRR.g.",
    "RRRRRRRRRVVVVVVVVRRRRg..",
    "RRGRRRRRRRRRRRRRRRRRRR..",
    ".RRGGRRRRGGGRRRRGGGRR...",
    ".RRRRGGGGRRRGGGGRRRRr...",
    "..rrrrrrrrrrrrrrrrrr....",
    "....g..........g........",
    "....g..........g.....g..",
    ".gggggggggggggggggggg...",
]
DEER = [
    [
        "..........A..A.A..",
        "..........A.AA.A..",
        "...........AA.AA..",
        "............ddd...",
        "...........dddddd.",
        "...........ddKdddR",
        "..V........ddddde.",
        ".Vdddddddddddde...",
        ".dddddddRddddd....",
        ".dddddddGdddd.....",
        ".ddeeeeeedddd.....",
        "ddd........ddd....",
        "dd...........dd...",
        "a.............a...",
    ],
    [
        "..........A..A.A..",
        "..........A.AA.A..",
        "...........AA.AA..",
        "............ddd...",
        "...........dddddd.",
        "...........ddKdddR",
        "..V........ddddde.",
        ".Vdddddddddddde...",
        ".dddddddRddddd....",
        ".dddddddGdddd.....",
        ".ddeeeeeedddd.....",
        "..ddd....dddd.....",
        "...dd...dd........",
        "....a...a.........",
    ],
]
CANE = [".RVRV.", "RV..RV", "VR..VR", "....RV", "....VR", "....RV"]
def parol(step):
    """The Filipino star lantern: a ring, five two-tone points, and two tassels; the colors run round it."""
    s = 33
    img = Image.new("RGBA", (s, s + 9), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cx = cy = 16
    pal = ["R", "G", "N", "U", "P"]
    pt = lambda r, deg: (cx + r * math.cos(math.radians(deg)), cy + r * math.sin(math.radians(deg)))
    # tassels from the two lower points
    for deg, side in ((54, 1), (126, -1)):
        x, y = pt(14, deg)
        for j in range(12):
            ch = "VR"[(j // 2 + step) % 2] if j < 5 else "G"
            for k in (0,) if j < 4 else (-1, 0, 1):
                d.point((round(x) + k, round(y) + j), C[ch])
    d.ellipse((cx - 12, cy - 12, cx + 12, cy + 12), outline=C["g"], width=1)
    for i in range(20):  # bulbs on the ring
        x, y = pt(12, i * 18)
        d.point((round(x), round(y)), C["V" if (i + step) % 2 else "G"])
    for i in range(5):
        deg = -90 + i * 72
        tip, l, r = pt(15.4, deg), pt(6.4, deg - 36), pt(6.4, deg + 36)
        ch = pal[(i + step) % 5]
        full = C[ch]
        dark = tuple(int(v * 0.72) for v in full[:3]) + (255,)
        d.polygon([(cx, cy), l, tip], fill=full)
        d.polygon([(cx, cy), r, tip], fill=dark)
    d.ellipse((cx - 2, cy - 2, cx + 2, cy + 2), fill=C["V"], outline=C["G"])
    return img


# every day: a little open car, in the same frame as the sleigh so it carries a pet the same way
CAR = [
    "........................",
    "........................",
    "..................q.....",
    "..................qq....",
    "TT.................qq...",
    "TTTT...............kqq..",
    "TTTTTTTTTTTTTTTTTTTTTTT.",
    "RTTTTTTTTTTTTTTTTTTTTTTG",
    "RTVVVVVVVVVVVVVVVVVVVTTG",
    "TTTTTTTTTTTTTTTTTTTTTTTT",
    "tttkkkktttttttttkkkktttt",
    "..kkvvkk.......kkvvkk...",
    "..kkvvkk.......kkvvkk...",
    "...kkkk.........kkkk....",
]
CAR_B = [r.replace("kvvk", "kvkk") if i == 11 else r.replace("kvvk", "kkvk") if i == 12 else r for i, r in enumerate(CAR)]


def balloon(step):
    """A red balloon with a peso sign and a string that sways."""
    img = Image.new("RGBA", (33, 42), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse((6, 2, 26, 25), fill=C["R"], outline=LINE)
    d.polygon([(14, 27), (18, 27), (16, 24)], fill=C["r"], outline=LINE)
    d.arc((8, 4, 24, 23), 20, 80, fill=C["r"], width=2)
    d.line((10, 8, 10, 11), fill=C["V"], width=2)
    d.point((12, 6), C["V"])
    for (x, y), ch in at(["GGGG..", ".G..G.", "GGGGGG", ".G..G.", "GGGGGG", ".GGG..", ".G....", ".G...."], 13, 9).items():
        d.point((x, y), C[ch])
    for y in range(28, 42):
        d.point((16 + round(math.sin((y + step * 3) / 2.4)), y), LINE)
    return img


def main():
    christmas, rides = pets.PUBLIC / "christmas", pets.PUBLIC / "rides"
    for folder in (christmas, rides):
        folder.mkdir(parents=True, exist_ok=True)
        for old in folder.glob("*.png"):
            old.unlink()
    timing = json.loads((HERE.parent / "src" / "components" / "chewy" / "moods.json").read_text())
    for prefix, parts in ns["SPECIES"].items():
        ns.update(parts)
        o = OUT[prefix]
        now.clear()
        now.update(o, name=prefix)
        ns["TOP"] = {**parts["TOP"], **o["head"], **o["neck"]}
        sitting_nose, curled_nose = o["nose"] or (None, None)
        ns["loaf"] = lambda extras=(): nap(parts["LOAF"], o["loaf"], sitting_nose, shifted(extras))
        ns["lying"] = lambda rows, extras=(): nap(parts["CURL"], o["curl"], curled_nose, shifted(extras))
        made = {}
        for mood, (ms, frames) in ns["moods"]().items():
            pets.save(christmas / f"{prefix}-{mood}.png", frames)
            made[mood] = {"frames": len(frames), "ms": ms * len(frames)}
        assert made == timing, f"{prefix}: run draw-chewy.py first"
        print("christmas", prefix, len(made), "moods")
    things = {
        "sleigh": (0, [sprite(SLEIGH, LINE)]),
        "deer": (130, [sprite(r, LINE) for r in DEER]),
        "parol": (180, [parol(i) for i in range(5)]),
        "cane": (0, [sprite(CANE, LINE)]),
        "car": (120, [sprite(CAR, LINE), sprite(CAR_B, LINE)]),
        "balloon": (240, [balloon(i) for i in range(4)]),
    }
    sizes = {}
    for name, (ms, frames) in things.items():
        pets.save(rides / f"{name}.png", frames)
        sizes[name] = {"w": frames[0].width, "h": frames[0].height, "frames": len(frames), "ms": ms * len(frames)}
    (HERE.parent / "src" / "components" / "chewy" / "rides.json").write_text(json.dumps(sizes, indent=2) + "\n")
    # the snow on the pet's floor, drawn so its two ends meet
    snow = Image.new("RGBA", (60, 5), (0, 0, 0, 0))
    for x in range(60):
        deep = round(2 + math.sin(x * math.tau / 30) + 0.9 * math.sin(x * math.tau / 12 + 1))
        for y in range(max(0, 5 - deep), 5):
            snow.putpixel((x, y), (233, 241, 250, 255))
        if deep > 0:
            snow.putpixel((x, 5 - deep), (185, 207, 230, 255))
    snow.save(christmas / "snow.png")


if __name__ == "__main__":
    main()
