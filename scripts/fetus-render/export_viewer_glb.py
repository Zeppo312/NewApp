"""Export the rigged LottiBaby scenes and their active surface colors.

blender -b LottiBaby-Foetus-Weiches-Studiolicht.blend --python-exit-code 1 \
    --python scripts/fetus-render/export_viewer_glb.py -- --out assets/models --weeks 14 22
"""

from argparse import ArgumentParser
from math import atan2
from pathlib import Path
import sys

import bpy


def export_week(week, out):
    scene = bpy.data.scenes[f'SSW {week:02d}']
    bpy.context.window.scene = scene
    body, = (obj for obj in scene.objects if obj.get('Viewer body'))
    skeleton = body.modifiers['Skinning'].object
    camera = scene.camera
    objects = [skeleton, *skeleton.children_recursive]
    old_name = body.name
    old_rotation = skeleton.rotation_euler.z
    try:
        # Blender's -Y axis is the front of the exported model.
        skeleton.rotation_euler.z = atan2(-camera.location.x, -camera.location.y)
        body.name = 'Fetus'
        bpy.context.view_layer.update()
        for obj in scene.objects:
            obj.select_set(obj in objects)
        bpy.context.view_layer.objects.active = body
        bpy.ops.export_scene.gltf(
            filepath=str(out / f'fetus-week-{week:02d}.glb'),
            export_format='GLB',
            use_selection=True,
            use_active_scene=True,
            export_yup=True,
            export_skins=True,
            export_animations=False,
            export_morph=False,
            export_materials='EXPORT',
            export_texcoords=False,
            export_tangents=False,
            export_attributes=True,
            export_extras=True,
            export_vertex_color='ACTIVE',
            export_all_vertex_colors=False,
        )
    finally:
        body.name = old_name
        skeleton.rotation_euler.z = old_rotation


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--weeks', type=int, nargs='+', choices=range(12, 41), default=list(range(12, 41)))
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
    args.out.mkdir(parents=True, exist_ok=True)
    for week in args.weeks:
        export_week(week, args.out)


if __name__ == '__main__':
    main()
