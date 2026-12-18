#!/usr/bin/env python3
"""Export the sixteen authoritative Workshop Wipeout portraits in reading order."""
from pathlib import Path

from PIL import Image

SOURCE = Path('/workspace/.artifacts/art_2d5a6e47/v1.png')
OUTPUT = Path(__file__).resolve().parents[1] / 'public' / 'avatars'

# The source sheet has a 18px horizontal / 14px vertical frame around a 4 × 4 grid.
FRAME = (18, 14, 1152, 1524)


def main() -> None:
    image = Image.open(SOURCE).convert('RGBA')
    if image.size != (1170, 1532):
        raise ValueError(f'Unexpected source dimensions: {image.size}')

    left, top, right, bottom = FRAME
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for path in OUTPUT.glob('*.png'):
        path.unlink()

    for number in range(1, 17):
        index = number - 1
        column, row = index % 4, index // 4
        box = (
            round(left + column * (right - left) / 4),
            round(top + row * (bottom - top) / 4),
            round(left + (column + 1) * (right - left) / 4),
            round(top + (row + 1) * (bottom - top) / 4),
        )
        image.crop(box).save(OUTPUT / f'{number:02}.png', optimize=True)


if __name__ == '__main__':
    main()
