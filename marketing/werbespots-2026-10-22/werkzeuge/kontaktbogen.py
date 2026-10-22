# Kontaktbogen: ein Bild alle 0,5 s mit Zeitmarke. Aufruf: python3 werkzeuge/kontaktbogen.py <video> <ausgabe.png>
import subprocess, io, sys, json
from PIL import Image, ImageDraw, ImageFont
src, out = sys.argv[1], sys.argv[2]
dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src], capture_output=True, text=True).stdout)
times = [round(t * 0.5 + 0.25, 2) for t in range(int(dur / 0.5))]
W = 200; tiles = []
for t in times:
    png = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-ss', str(t), '-i', src, '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', '-'], capture_output=True, check=True).stdout
    im = Image.open(io.BytesIO(png)).convert('RGB'); im = im.resize((W, round(im.height * W / im.width)), Image.LANCZOS)
    tiles.append((t, im))
cols = 10; th = tiles[0][1].height; rows = -(-len(tiles) // cols)
sheet = Image.new('RGB', (cols * (W + 8) + 8, rows * (th + 34) + 8), (252, 247, 241))
d = ImageDraw.Draw(sheet); font = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf', 18)
for n, (t, im) in enumerate(tiles):
    x = 8 + (n % cols) * (W + 8); y = 8 + (n // cols) * (th + 34)
    sheet.paste(im, (x, y)); d.text((x, y + th + 6), f'{t:.2f} s', fill=(117, 72, 158), font=font)
sheet.save(out)
