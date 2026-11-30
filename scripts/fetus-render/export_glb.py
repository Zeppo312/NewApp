"""
Exportiert den Fötus einer Woche als 3D-Datei (GLB) für den Echtzeit-Viewer der App.

  /Applications/Blender.app/Contents/MacOS/Blender -b --python scripts/fetus-render/export_glb.py -- \
      --week 20 --out assets/models/fetus-week-20.glb [--subdiv 1]

Die Fötushaltung (FK + IK-Hände) wird als Ruhepose ins Skelett eingebacken. Die App kann so einzelne
Knochen (Hand, Fuß, Kopf …) von dieser Pose aus kurz bewegen. MakeHuman-Formen (Woche, geschlossene
Augen) werden in die Geometrie übernommen, Helfer-Geometrie entfernt. Materialien setzt die App selbst.
"""
import argparse
import json
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import fetus_mh as fm  # noqa: E402  (main() läuft dort nur als Skript)


def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument('--week', type=float, required=True)
    p.add_argument('--out', required=True)
    p.add_argument('--subdiv', type=int, default=1)
    p.add_argument('--pose', default=os.path.join(HERE, 'fetus_pose.json'))
    return p.parse_args(argv)


def select_only(obj):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def bake_pose_as_rest(human, rig):
    """Visuelle Pose (inkl. IK) übernehmen, Mesh in die Pose bringen und als neue Ruhepose binden."""
    # 1) Pose inkl. Constraints in Knochenrotationen schreiben, Constraints entfernen
    select_only(rig)
    bpy.ops.object.mode_set(mode='POSE')
    bpy.ops.pose.select_all(action='SELECT')
    bpy.ops.pose.visual_transform_apply()
    for pb in rig.pose.bones:
        for c in list(pb.constraints):
            pb.constraints.remove(c)
    bpy.ops.object.mode_set(mode='OBJECT')

    # 2) Mesh: Formen fest übernehmen, Helfer weg, Pose anwenden
    select_only(human)
    if human.data.shape_keys:
        bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    for mod in list(human.modifiers):
        if mod.type == 'MASK':
            bpy.ops.object.modifier_apply(modifier=mod.name)
    arm_mods = [m for m in human.modifiers if m.type == 'ARMATURE']
    for mod in arm_mods:
        bpy.ops.object.modifier_apply(modifier=mod.name)

    # 3) Aktuelle Pose als Ruhepose des Skeletts setzen und neu binden (Gewichte bleiben)
    select_only(rig)
    bpy.ops.object.mode_set(mode='POSE')
    bpy.ops.pose.select_all(action='SELECT')
    bpy.ops.pose.armature_apply(selected=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    mod = human.modifiers.new('Armature', 'ARMATURE')
    mod.object = rig


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with open(args.pose) as fh:
        pose = json.load(fh)
    wp = fm.week_params(args.week)
    pose = fm.apply_week_to_pose(pose, wp)
    human, rig = fm.build_human(pose.get('_body', {}))
    fm.apply_pose(rig, pose)
    bpy.context.view_layer.update()
    fm.apply_ik(rig, pose.get('_ik', {}))
    bpy.context.view_layer.update()

    # Nabelschnur (statisch, am Armature-Objekt) vor dem Umbinden bauen, solange die Pose gilt
    cord_curve = fm.build_cord(human, rig, bpy.data.materials.new('Cord'))
    bake_pose_as_rest(human, rig)

    if args.subdiv > 0:
        select_only(human)
        sub = human.modifiers.new('subsurf', 'SUBSURF')
        sub.levels = args.subdiv
        bpy.ops.object.modifier_move_to_index(modifier=sub.name, index=0)
        bpy.ops.object.modifier_apply(modifier=sub.name)
    human.name = 'Fetus'
    for poly in human.data.polygons:
        poly.use_smooth = True
    human.data.materials.clear()
    human.data.materials.append(bpy.data.materials.new('FetusSkin'))

    # Kurve -> Mesh, an das Skelett hängen
    select_only(cord_curve)
    bpy.ops.object.convert(target='MESH')
    cord = bpy.context.active_object
    cord.name = 'Cord'
    cord.parent = rig
    cord.matrix_parent_inverse = rig.matrix_world.inverted()

    # Leere Helfer (IK-Ziele) entfernen
    for o in list(bpy.data.objects):
        if o.type == 'EMPTY':
            bpy.data.objects.remove(o)

    for o in bpy.context.scene.objects:
        o.select_set(o in (human, rig, cord))
    bpy.context.view_layer.objects.active = rig
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=args.out,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_skins=True,
        export_animations=False,
        export_morph=False,
        export_materials='PLACEHOLDER',
        export_texcoords=False,
        export_tangents=False,
    )
    print('GLB', args.out, os.path.getsize(args.out), 'Bytes', 'verts', len(human.data.vertices),
          'bones', len(rig.data.bones))


main()
