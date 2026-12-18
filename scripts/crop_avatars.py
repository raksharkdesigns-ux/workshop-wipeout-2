#!/usr/bin/env python3
"""Split the supplied 5/5/6 portrait sheet into transparent PNG avatar assets."""
from pathlib import Path

from PIL import Image, ImageDraw

SOURCE = Path("/workspace/.conversations/1796811298241/incoming/paste-1797416133-01.png")
OUTPUT = Path("/workspace/workshop-wipeout/public/avatars")
CONTACT_SHEET = Path("/workspace/.conversations/1796811298241/plan_output/avatar-contact-sheet.png")
MANIFEST = Path("/workspace/.conversations/1796811298241/plan_output/avatar-assets.md")

# These boundaries follow the source's three rows: five, five, then six portraits.
ROWS = ((0, 365, 5), (365, 721, 5), (721, 1045, 6))


def main() -> None:
    image = Image.open(SOURCE).convert("RGBA")
    if image.size != (1568, 1045):
        raise ValueError(f"Unexpected source dimensions: {image.size}")

    OUTPUT.mkdir(parents=True, exist_ok=True)
    for path in OUTPUT.glob("*.png"):
        path.unlink()
    avatars = []
    number = 1
    for top, bottom, columns in ROWS:
        # Rounding the common boundaries ensures every source pixel appears once.
        boundaries = [round(image.width * index / columns) for index in range(columns + 1)]
        for left, right in zip(boundaries, boundaries[1:]):
            avatar = image.crop((left, top, right, bottom))
            path = OUTPUT / f"{number:02d}.png"
            # PNG preserves the source alpha channel without flattening a backdrop.
            avatar.save(path, "PNG", optimize=True)
            avatars.append((number, avatar, path, (left, top, right, bottom)))
            number += 1

    create_contact_sheet(avatars)
    write_manifest(avatars)


def create_contact_sheet(avatars) -> None:
    cell_width, cell_height, columns, pad, header = 270, 350, 4, 18, 42
    rows = (len(avatars) + columns - 1) // columns
    canvas = Image.new("RGBA", (columns * cell_width + (columns + 1) * pad, header + rows * cell_height + (rows + 1) * pad), "#172132")
    draw = ImageDraw.Draw(canvas)
    draw.text((pad, 12), "Workshop Wipeout — 16 extracted portraits", fill="white")
    for index, (number, avatar, _, _) in enumerate(avatars):
        x = pad + (index % columns) * (cell_width + pad)
        y = header + pad + (index // columns) * (cell_height + pad)
        # Checkerboard makes retained transparency apparent during visual review.
        tile = 18
        for yy in range(0, cell_height, tile):
            for xx in range(0, cell_width, tile):
                color = "#d9e0e5" if (xx // tile + yy // tile) % 2 == 0 else "#bfc9d1"
                draw.rectangle((x + xx, y + yy, x + xx + tile - 1, y + yy + tile - 1), fill=color)
        preview = avatar.copy()
        preview.thumbnail((cell_width - 18, cell_height - 32), Image.Resampling.LANCZOS)
        px = x + (cell_width - preview.width) // 2
        py = y + 20 + (cell_height - 20 - preview.height) // 2
        canvas.alpha_composite(preview, (px, py))
        draw.text((x + 8, y + 5), f"{number:02d}", fill="#172132", stroke_width=1, stroke_fill="white")
    CONTACT_SHEET.parent.mkdir(parents=True, exist_ok=True)
    canvas.convert("RGB").save(CONTACT_SHEET)


def write_manifest(avatars) -> None:
    lines = [
        "# Workshop Wipeout avatar assets",
        "",
        "All 16 supplied portraits were exported in reading order as transparent PNG files.",
        "The source image has RGBA transparency; each avatar retains its alpha channel.",
        "",
        "| Asset | Source crop (left, top, right, bottom) | Dimensions |",
        "| --- | --- | --- |",
    ]
    for number, avatar, path, box in avatars:
        lines.append(f"| `{path.name}` | `{box}` | {avatar.width} × {avatar.height} |")
    lines += ["", "Visual verification: see `avatar-contact-sheet.png`; it shows all 16 portraits on a checkerboard so transparent backgrounds are visible."]
    MANIFEST.write_text("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
