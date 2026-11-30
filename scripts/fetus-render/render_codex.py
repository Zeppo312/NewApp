"""
Rendert die Szenen aus Codex' "LottiBaby-Entwicklung-bis-SSW40.blend" im Hochformat für den Wochen-Viewer.
Die .blend wird nur gelesen, nie gespeichert.

Aufruf:
  /Applications/Blender.app/Contents/MacOS/Blender -b /pfad/LottiBaby-Entwicklung-bis-SSW40.blend \
      --python scripts/fetus-render/render_codex.py -- --out outputs/fetus-weeks-final [--scenes "SSW 20,Carnegie 12"] \
      [--width 960] [--height 2080] [--samples 96]

Kamerabreite bleibt wie im Original (960x1220, Sensor AUTO -> Höhe), das Bild wird nur nach oben/unten erweitert.
"""
import argparse
import os
import sys

import bpy


def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument('--out', required=True)
    p.add_argument('--scenes', default=None)
    p.add_argument('--width', type=int, default=960)
    p.add_argument('--height', type=int, default=2080)
    p.add_argument('--samples', type=int, default=96)
    return p.parse_args(argv)


def main():
    args = parse_args()
    os.makedirs(args.out, exist_ok=True)
    names = [s.strip() for s in args.scenes.split(',')] if args.scenes else [s.name for s in bpy.data.scenes]
    for name in names:
        sc = bpy.data.scenes[name]
        cam = sc.camera.data
        ow, oh = sc.render.resolution_x, sc.render.resolution_y
        # Ursprünglich AUTO: Sensor (36 mm) auf die größere Seite (Höhe). Horizontales Sichtfeld beibehalten.
        if cam.sensor_fit == 'AUTO':
            base = cam.sensor_width
            cam.sensor_fit = 'HORIZONTAL'
            cam.sensor_width = base * min(ow, oh) / max(ow, oh) if oh >= ow else base
        sc.render.resolution_x, sc.render.resolution_y = args.width, args.height
        sc.render.resolution_percentage = 100
        sc.cycles.samples = args.samples
        sc.cycles.device = 'CPU'
        sc.render.image_settings.file_format = 'PNG'
        fn = name.lower().replace(' ', '-') + '.png'
        sc.render.filepath = os.path.join(args.out, fn)
        print('RENDER', name, '->', sc.render.filepath, flush=True)
        bpy.context.window_manager.windows[0].scene = sc if bpy.context.window_manager.windows else None
        bpy.ops.render.render(write_still=True, scene=sc.name)


main()
