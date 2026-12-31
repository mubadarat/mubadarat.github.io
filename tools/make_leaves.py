"""Cut the leaves that overlap the photo disc out of tabayyanu/template.jpg.

Writes tabayyanu/leaves.png, which shared/app.js draws over the photo at (X0, Y0).
Run again after replacing template.jpg (coordinates are for 1254x1254).
"""
from pathlib import Path
from PIL import Image

FOLDER = Path(__file__).resolve().parent.parent / "tabayyanu"
X0, Y0, X1, Y1 = 56, 596, 156, 764
GREY, LEAF = 224, 120                   # red channel: disc background, solid leaf

im = Image.open(FOLDER / "template.jpg").convert("RGB")
out = Image.new("RGBA", (X1 - X0, Y1 - Y0))
for y in range(Y0, Y1):
    for x in range(X0, X1):
        p = im.getpixel((x, y))
        a = max(0.0, min(1.0, (GREY - 6 - p[0]) / (GREY - LEAF)))
        if a == 0:
            continue
        # take the grey background back out of the soft edge pixels
        c = tuple(max(0, min(255, round((v - 228 * (1 - a)) / a))) for v in p)
        if a < 0.35:
            c = (74, 104, 66)           # too little leaf left to recover its colour
        out.putpixel((x - X0, y - Y0), (*c, round(a * 255)))
out.save(FOLDER / "leaves.png", optimize=True)
