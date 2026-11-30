"""
Wandelt die fertigen Renderings in App-Assets um (WebP, 960x2080) -> assets/images/fetus-weeks/.

  python3 scripts/fetus-render/export_app_images.py [--quality 80]

Quellen:
  outputs/fetus-weeks-final/early/ssw-0{1..4}.png      -> week-0{1..4}.webp
  outputs/fetus-weeks-final/scenes/carnegie-XX.png     -> embryo-csXX.webp (12,14,16,18,20,23)
  outputs/fetus-weeks-final/scenes/ssw-{12..40}.png    -> week-{12..40}.webp
Zuordnung Woche -> Bild steht in lib/fetusWeekImages.ts.
"""
import argparse
import os
import sys

from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'outputs', 'fetus-weeks-final')
DST = os.path.join(ROOT, 'assets', 'images', 'fetus-weeks')


def jobs():
    for w in range(1, 5):
        yield os.path.join(SRC, 'early', f'ssw-0{w}.png'), f'week-0{w}.webp'
    for cs in (12, 14, 16, 18, 20, 23):
        yield os.path.join(SRC, 'scenes', f'carnegie-{cs}.png'), f'embryo-cs{cs}.webp'
    for w in range(12, 41):
        yield os.path.join(SRC, 'scenes', f'ssw-{w}.png'), f'week-{w}.webp'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--quality', type=int, default=80)
    args = ap.parse_args()
    os.makedirs(DST, exist_ok=True)
    missing, total = [], 0
    for src, name in jobs():
        if not os.path.isfile(src):
            missing.append(src)
            continue
        im = Image.open(src).convert('RGB')
        if im.size != (960, 2080):
            im = im.resize((960, 2080), Image.LANCZOS)
        out = os.path.join(DST, name)
        im.save(out, 'WEBP', quality=args.quality, method=6)
        total += os.path.getsize(out)
    print(f'{len(os.listdir(DST))} Dateien, {total / 1e6:.1f} MB')
    if missing:
        print('FEHLT:', *missing, sep='\n  ')
        sys.exit(1)


main()
