"""Generate the app icons: the plain white wallet on near-black, at every size the manifest and the layout name.

The logo inside the app is the same wallet, drawn by components/layout/pcf-logo.tsx. The pet that walks about the app
is drawn by scripts/draw-chewy.py. Run with: python3 scripts/generate-icons.py
"""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "public" / "icons"
ICONS.mkdir(parents=True, exist_ok=True)

BG = (23, 23, 23, 255)  # near-black, the app's --primary token
FG = (255, 255, 255, 255)


def draw_wallet(draw: ImageDraw.ImageDraw, box: tuple[float, float, float, float]) -> None:
    x0, y0, x1, y1 = box
    w = x1 - x0
    h = y1 - y0
    body = (x0, y0 + h * 0.08, x1, y1 - h * 0.02)
    draw.rounded_rectangle(body, radius=w * 0.14, outline=FG, width=max(2, int(w * 0.06)))
    # the flap fold line
    fold_y = y0 + h * 0.08 + h * 0.22
    draw.line([(x0 + w * 0.08, fold_y), (x1 - w * 0.08, fold_y)], fill=FG, width=max(2, int(w * 0.05)))
    # the clasp on the right
    r = w * 0.09
    cx = x1 - w * 0.2
    cy = (body[1] + body[3]) / 2 + h * 0.05
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=FG)


def wallet(size: int, padding_ratio: float = 0.22) -> Image.Image:
    img = Image.new("RGBA", (size, size), BG)
    pad = size * padding_ratio
    draw_wallet(ImageDraw.Draw(img), (pad, pad, size - pad, size - pad))
    return img


wallet(512).save(ICONS / "icon-512.png")
wallet(192).save(ICONS / "icon-192.png")
# maskable icons need extra room so the phone can crop them to a circle
wallet(512, 0.3).save(ICONS / "icon-maskable-512.png")
wallet(180).save(ICONS / "apple-touch-icon.png")
wallet(32).save(ICONS / "favicon-32.png")
wallet(16).save(ICONS / "favicon-16.png")
wallet(64).save(ROOT / "src" / "app" / "favicon.ico", sizes=[(16, 16), (32, 32)])

print("Icons written to", ICONS)
