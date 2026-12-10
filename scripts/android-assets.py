#!/usr/bin/env python3
"""Generate the Android launcher icons and splash screens from public/icon-512.png.

Adaptive icons keep the block inside the safe zone so the launcher mask never clips it,
and the splash is the block centred on the app background colour.

Usage: python3 scripts/android-assets.py [source.png]
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / 'android' / 'app' / 'src' / 'main' / 'res'
SOURCE = Path(__file__).resolve().parent.parent / 'public' / 'icon-512.png'
BACKGROUND = (11, 18, 32, 255)      # matches the app shell background

# mipmap size, legacy icon size, adaptive foreground size
MIPMAPS = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
# The splash is a colour plus a centred bitmap (see drawable/app_splash.xml) so the block
# keeps its shape on 20:9 phones instead of being stretched to the window.
SPLASH_BLOCK = 512


def rounded(source: Image.Image, size: int, radius_ratio: float) -> Image.Image:
    """Scale the block to `size` and round its corners like the launcher does."""
    block = source.resize((size, size), Image.LANCZOS)
    radius = max(1, int(size * radius_ratio))
    mask = Image.new('L', (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=255)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    out.paste(block, (0, 0), mask)
    return out


def main() -> None:
    if not RES.is_dir():
        raise SystemExit(f'Android resources not found at {RES}. Run: npx cap add android')
    source = Image.open(SOURCE).convert('RGBA')

    for density, size in MIPMAPS.items():
        folder = RES / f'mipmap-{density}'
        folder.mkdir(parents=True, exist_ok=True)

        icon = Image.new('RGBA', (size, size), BACKGROUND)
        icon.paste(rounded(source, size, 0.16), (0, 0), rounded(source, size, 0.16))
        icon.save(folder / 'ic_launcher.png')

        round_icon = Image.new('RGBA', (size, size), (0, 0, 0, 0))
        circle = Image.new('L', (size, size), 0)
        ImageDraw.Draw(circle).ellipse([0, 0, size - 1, size - 1], fill=255)
        round_icon.paste(icon, (0, 0), circle)
        round_icon.save(folder / 'ic_launcher_round.png')

        # Adaptive foreground: 66% of the canvas keeps the art inside the mask safe zone.
        foreground_size = int(size * 108 / 48)
        block = rounded(source, int(foreground_size * 0.62), 0.12)
        foreground = Image.new('RGBA', (foreground_size, foreground_size), (0, 0, 0, 0))
        offset = (foreground_size - block.width) // 2
        foreground.paste(block, (offset, offset), block)
        foreground.save(folder / 'ic_launcher_foreground.png')
        print(f'mipmap-{density}: {size}px icon + {foreground_size}px foreground')

    nodpi = RES / 'drawable-nodpi'
    nodpi.mkdir(parents=True, exist_ok=True)
    rounded(source, SPLASH_BLOCK, 0.14).save(nodpi / 'app_splash_block.png')
    print(f'drawable-nodpi: splash block {SPLASH_BLOCK}px')

    (RES / 'drawable' / 'app_splash.xml').write_text(f'''<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item android:drawable="@color/app_background" />
    <item>
        <bitmap
            android:src="@drawable/app_splash_block"
            android:gravity="center" />
    </item>
</layer-list>
''')

    (RES / 'values' / 'app_colors.xml').write_text('''<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="app_background">#0B1220</color>
</resources>
''')

    for stale in RES.glob('drawable-*/splash.png'):
        stale.unlink()
        print(f'removed {stale.relative_to(RES)}')


if __name__ == '__main__':
    main()
