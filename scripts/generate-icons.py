"""Generate the app icons and logo: Chewy's face, light orange and white, as 32 x 32 pixel art.

Every icon is this one grid scaled up by whole pixels (nearest neighbour), so it stays sharp at any size; the 16 px
favicon is the one size made smaller. The same cat walks about the app (scripts/draw-chewy.py).
Run with: python3 scripts/generate-icons.py
"""

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "public" / "icons"
ICONS.mkdir(parents=True, exist_ok=True)

COLORS = {
    ".": (176, 162, 212, 255),  # the lavender background
    "#": (252, 176, 96, 255),  # light orange fur
    "o": (150, 84, 36, 255),  # brown outline, mouth
    "W": (255, 255, 255, 255),  # white: ears, muzzle, chest
    "E": (60, 34, 18, 255),  # eyes
    "e": (255, 255, 255, 255),  # the glint in the eyes
    "P": (240, 140, 150, 255),  # nose
}

FACE = [
    "................................",
    "................................",
    "................................",
    "................................",
    "................................",
    "......oooo.........oooo.........",
    "......o###o.......o###o.........",
    "......oWW##o.....o##W#o.........",
    ".....o#WWW##o...o##WWW#o........",
    ".....o#WWWW##ooo##WWWW#o........",
    ".....o#WWWWW#####WWWWW#o........",
    "....o#WWW###########WWW#o.......",
    "....o###################o.......",
    "....o###################o.......",
    "....o###################o.......",
    ".....o##################o.......",
    "....o####################o......",
    "....o####eE########eE####o......",
    "....o####EE########EE####o......",
    "....o####################o......",
    "....o#######WWWWWW#######o......",
    "....o#####WWWWPPWWWW#####o......",
    ".....o####WWWoWWoWWW####o.......",
    ".....o####WWWWooWWWW####o.......",
    "......o###WWWWWWWWWW###o........",
    "..oooo#####WWWWWWWW###o.........",
    "oo##################oo..........",
    "###################o............",
    "#########W#########o............",
    "######WWWWWWW#######o...........",
    "####WWWWWWWWWWW#####o...........",
    "####WWWWWWWWWWW######o..........",
]

face = Image.new("RGBA", (32, 32))
face.putdata([COLORS[ch] for row in FACE for ch in row])


def scaled(size: int) -> Image.Image:
    return face.resize((size, size), Image.NEAREST)


scaled(512).save(ICONS / "icon-512.png")
scaled(192).save(ICONS / "icon-192.png")
# the face sits well inside the safe zone, so the maskable icon is the same picture
scaled(512).save(ICONS / "icon-maskable-512.png")
scaled(180).save(ICONS / "apple-touch-icon.png")
scaled(64).save(ICONS / "pcf-cat.png")  # the logo in the sidebar, top bar and login page
face.save(ICONS / "favicon-32.png")
face.resize((16, 16), Image.LANCZOS).save(ICONS / "favicon-16.png")
face.save(ROOT / "src" / "app" / "favicon.ico", sizes=[(16, 16), (32, 32)])

print("Icons written to", ICONS)
