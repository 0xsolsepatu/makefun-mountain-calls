#!/usr/bin/env python3
"""Convert the headless-shell PNG captures to the entry's JPEG screenshots."""
from PIL import Image

NAMES = {
    'cover': '1-cover',
    'encounter': '2-encounter',
    'return': '3-return',
    'end': '4-end',
}

for shot, name in NAMES.items():
    im = Image.open(f'/tmp/shot-{shot}.png')
    print(shot, im.size, im.mode)
    im.convert('RGB').save(f'screenshots/{name}.jpg', quality=82)
