"""Draw the ticket's custom block lettering, ink transfer and paper stock.

Optional art source. The web build uses the finished WebP plates. To redraw,
run this file with NumPy 1.26.4 and Pillow 13.0.0.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parents[1] / "public" / "img"
RNG = np.random.default_rng(179)
SCALE = 4


def plate():
    image = Image.new("L", (324 * SCALE, 92 * SCALE))
    draw = ImageDraw.Draw(image)

    def box(x, y, w, h, radius=0, ink=255, stroke=None):
        draw.rounded_rectangle(
            tuple(round(k * SCALE) for k in (x, y, x + w, y + h)),
            radius=round(radius * SCALE), fill=None if stroke else ink,
            outline=ink if stroke else None, width=round((stroke or 1) * SCALE),
        )

    box(4, 4, 316, 84, 7, stroke=4)
    box(10.8, 10.8, 302.4, 70.4, 2, stroke=1.3)
    # A compact grotesk with square ink traps, drawn on a 54-unit em.
    for char, x in zip("HELPFUL", (24, 67, 107, 142, 185, 225, 269)):
        if char in "HELF":
            box(x, 19, 12, 54)
        if char in "EF":
            box(x, 19, 33, 10.5)
            box(x, 40.5, 29, 10)
        if char in "EL":
            box(x, 62, 34 if char == "E" else 30, 11)
        if char == "H":
            box(x, 40, 36, 10)
            box(x + 24, 19, 12, 54)
        if char == "P":
            box(x, 19, 36, 36, 12)
            box(x, 19, 18, 36)
            box(x, 19, 12, 54)
            box(x + 12, 29, 12, 16, 4.2, 0)
            box(x + 12, 29, 6, 16, ink=0)
        if char == "U":
            box(x, 31, 37, 43, 15)
            box(x, 19, 12, 35)
            box(x + 25, 19, 12, 35)
            box(x + 12, 17, 13, 46, 6, 0)
    return image


def field(size, period):
    """Bicubic value noise at a particular fibre or wear scale."""
    w, h = size
    samples = RNG.normal(size=(max(2, round(h / period)), max(2, round(w / period))))
    return np.asarray(Image.fromarray(samples.astype("f")).resize(size, Image.Resampling.BICUBIC))


def impression(n):
    image = plate()
    size = image.size
    y, x = np.indices(size[::-1])

    def warp(axis, limit):
        movement = field(size, 62) * 1.3 + field(size, 7) * .8 + field(size, 1) * .6
        return np.clip(np.rint(axis + movement).astype(int), 0, limit - 1)

    plate_ink = np.array(image)[warp(y, size[1]), warp(x, size[0])]
    press = np.asarray(Image.fromarray(plate_ink).filter(ImageFilter.GaussianBlur(.68))) / 255
    wear = field(size, 1) * .72 + field(size, 4) * .74 + field(size, 11) * .33
    wear += field(size, 70) * .46 + field(size, 165) * .22
    pressure = np.clip((2.1 - wear - (1 - press) * 1.15) * 2.5, 0, 1)
    ink = press * pressure + .12 * press * (1 - pressure)
    color = [16, 56, 205] if n == 1 else [16, 53, 199]
    stock = np.array([255, 255, 255])
    intensity = np.clip(ink * (1 - np.maximum(wear, 0) * .085), 0, 1)
    rgb = (stock - intensity[:, :, None] * (stock - color)).astype("uint8")
    result = Image.fromarray(rgb).resize((972, 276), Image.Resampling.LANCZOS)
    result.save(OUT / f"ink-{n}.webp", quality=88, method=6)


def paper():
    size = (384, 384)
    values = 217 + field(size, 1) * 13 + field(size, 2) * 4 + field(size, 9) * 2
    image = Image.fromarray(values.clip(0, 255).astype("uint8"))
    draw = ImageDraw.Draw(image)
    for _ in range(280):
        x, y = RNG.uniform(0, size[0], size=2)
        a, b = RNG.normal(size=2) * (3, 2)
        draw.line((x, y, x + a, y + b), int(RNG.integers(160, 247)))
    image.save(OUT / "stock.webp", quality=74, method=6)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    impression(1)
    impression(2)
    paper()
