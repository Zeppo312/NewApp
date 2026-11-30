"""
Realistischer(er) Fötus auf Basis des MakeHuman-Grundkörpers (MPFB, Assets CC0).

Voraussetzung: Blender-Extension "MPFB" (blender --online-mode -c extension install mpfb --enable)

Aufruf:
  /Applications/Blender.app/Contents/MacOS/Blender -b --python scripts/fetus-render/fetus_mh.py -- \
      --out /pfad/render.png [--preview] [--percent 50] [--samples 160] [--blend /pfad/scene.blend]

--preview rendert schnell mit Workbench (nur Form/Haltung).
Koordinaten: MakeHuman-Mensch schaut nach -Y; Kamera steht bei +X, damit das Gesicht im Bild links ist.
"""
import argparse
import json
import math
import os
import sys

import bpy
from mathutils import Euler, Vector

from bl_ext.blender_org.mpfb.services.humanservice import HumanService
from bl_ext.blender_org.mpfb.services.locationservice import LocationService
from bl_ext.blender_org.mpfb.services.targetservice import TargetService

HERE = os.path.dirname(os.path.abspath(__file__))
BG_STRENGTH = float(os.environ.get('FETUS_BG', '3.0'))
HAZE = float(os.environ.get('FETUS_HAZE', '0.2'))


def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument('--out', required=True)
    p.add_argument('--percent', type=int, default=50)
    p.add_argument('--samples', type=int, default=160)
    p.add_argument('--blend', default=None)
    p.add_argument('--preview', action='store_true')
    p.add_argument('--pose', default=os.path.join(HERE, 'fetus_pose.json'))
    p.add_argument('--view', default='side', choices=['side', 'front', 'face'])
    p.add_argument('--week', type=float, default=None, help='Schwangerschaftswoche (10-40), siehe fetus_weeks.json')
    return p.parse_args(argv)


# ---------------------------------------------------------------- Wochen

def week_params(week, path=os.path.join(HERE, 'fetus_weeks.json')):
    with open(path) as fh:
        keys = {float(k): v for k, v in json.load(fh)['keys'].items()}
    ws = sorted(keys)
    week = min(max(week, ws[0]), ws[-1])
    lo = max(w for w in ws if w <= week)
    hi = min(w for w in ws if w >= week)
    t = 0.0 if hi == lo else (week - lo) / (hi - lo)

    def lerp(a, b):
        if isinstance(a, list):
            return [lerp(x, y) for x, y in zip(a, b)]
        return a + (b - a) * t
    return {k: lerp(keys[lo][k], keys[hi][k]) for k in keys[lo]}


SPINE_BONES = ('spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'neck01', 'neck02', 'head')


def apply_week_to_pose(pose, wp):
    """Passt Pose-/Körperdaten an die Woche an (in place)."""
    pose = json.loads(json.dumps(pose))
    pose.setdefault('head', {})['scale'] = wp['head']
    body = pose.setdefault('_body', {})
    body.setdefault('macro', {})['weight'] = wp['weight']
    targets = body.setdefault('targets', {})
    for key in list(targets):
        if key.startswith(('legs/', 'arms/')) and ('decr' in key):
            f = min(wp['slim'], 0.8) if key.startswith('arms/') else wp['slim']
            targets[key] = min(1.0, targets[key] * f)
    if wp['shortlegs'] > 0.01:
        targets['legs/upperlegs-height-decr'] = wp['shortlegs']
        targets['legs/lowerlegs-height-decr'] = wp['shortlegs']
        targets['arms/measure-upperarm-length-decr'] = wp['shortlegs'] * 0.8
        targets['arms/measure-lowerarm-length-decr'] = wp['shortlegs'] * 0.8
    for b in SPINE_BONES:
        if b in pose and 'rot' in pose[b]:
            pose[b]['rot'][0] *= wp['curl']
    if 'upperleg01.*' in pose:
        pose['upperleg01.*']['rot'][0] -= wp['tuck']
    if 'lowerleg01.*' in pose:
        pose['lowerleg01.*']['rot'][0] += wp['tuck']
    return pose


# ---------------------------------------------------------------- Mensch

def build_human(body):
    """body: {"macro": {...}, "targets": {"ordner/name": gewicht}}; 'ordner/*-name' = l- und r-Variante."""
    macro = TargetService.get_default_macro_info_dict()
    macro.update(dict(age=0.0, weight=0.15, muscle=0.0, gender=0.5, proportions=0.5))
    macro.update(body.get('macro', {}))
    human = HumanService.create_human(macro_detail_dict=macro, feet_on_ground=False, scale=0.1)
    tdir = LocationService.get_mpfb_data('targets')
    units = os.path.join(tdir, 'expression', 'units', 'caucasian')
    for name, weight in (('eye-left-closure', 1.0), ('eye-right-closure', 1.0)):
        TargetService.load_target(human, os.path.join(units, name + '.target.gz'), weight=weight)
    for key, weight in body.get('targets', {}).items():
        folder, name = key.split('/')
        names = [name.replace('*', s) for s in ('l', 'r')] if name.startswith('*') else [name]
        for n in names:
            path = os.path.join(tdir, folder, n + '.target.gz')
            if not os.path.isfile(path):
                print('Target fehlt:', path)
                continue
            TargetService.load_target(human, path, weight=weight)
    rig = HumanService.add_builtin_rig(human, 'default')
    return human, rig


def apply_pose(rig, pose):
    """pose: {bone: {"rot": [x, y, z] Grad (lokal), "scale": s | [sx, sy, sz]}}"""
    for name, spec in pose.items():
        if name.startswith('_'):
            continue
        names = [name]
        if name.endswith('.*'):
            names = [name[:-2] + '.L', name[:-2] + '.R']
        for bn in names:
            pb = rig.pose.bones.get(bn)
            if pb is None:
                print('Knochen fehlt:', bn)
                continue
            pb.rotation_mode = 'XYZ'
            if 'rot' in spec:
                rot = list(spec['rot'])
                # Spiegelung für die rechte Seite (Y- und Z-Rotation drehen das Vorzeichen)
                if name.endswith('.*') and bn.endswith('.R'):
                    rot = [rot[0], -rot[1], -rot[2]]
                pb.rotation_euler = Euler([math.radians(a) for a in rot])
            side_spec = spec.get('L' if bn.endswith('.L') else 'R')
            if side_spec and 'rot' in side_spec:
                pb.rotation_euler = Euler([math.radians(a) for a in side_spec['rot']])
            if 'scale' in spec:
                s = spec['scale']
                pb.scale = (s, s, s) if isinstance(s, (int, float)) else s


def bone_world(rig, name, tail=False):
    pb = rig.pose.bones[name]
    return rig.matrix_world @ (pb.tail if tail else pb.head)


def face_frame(rig):
    """Gesichtsbezogenes Koordinatensystem: fwd (Blickrichtung), side (links), up."""
    h0, h1 = bone_world(rig, 'head'), bone_world(rig, 'head', tail=True)
    up = (h1 - h0).normalized()
    mouth = bone_world(rig, 'oris01')
    fwd = mouth - h0
    fwd = (fwd - up * fwd.dot(up)).normalized()
    side = up.cross(fwd).normalized()
    return mouth, fwd, side, up


def apply_ik(rig, spec):
    """
    spec: {"lowerarm02.L": {"offset": [fwd, side, up], "chain": 4, "pole_offset": [...]}}
    Offsets in Metern-Szeneneinheiten relativ zum Mund (Knochen oris01).
    """
    if not spec:
        return
    mouth, fwd, side, up = face_frame(rig)
    for bone, s in spec.items():
        o = s['offset']
        target = mouth + fwd * o[0] + side * o[1] + up * o[2]
        emp = bpy.data.objects.new('IK_' + bone, None)
        emp.location = target
        bpy.context.scene.collection.objects.link(emp)
        c = rig.pose.bones[bone].constraints.new('IK')
        c.target = emp
        c.chain_count = s.get('chain', 4)
        if 'pole_offset' in s:
            po = s['pole_offset']
            pole = bpy.data.objects.new('POLE_' + bone, None)
            pole.location = mouth + fwd * po[0] + side * po[1] + up * po[2]
            bpy.context.scene.collection.objects.link(pole)
            c.pole_target = pole
            c.pole_angle = math.radians(s.get('pole_angle', -90))


# ---------------------------------------------------------------- Szene

def frame_target(human):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = human.evaluated_get(dg)
    me = ev.to_mesh()
    pts = [ev.matrix_world @ v.co for v in me.vertices]
    ev.to_mesh_clear()
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return (lo + hi) / 2, hi - lo


def setup_camera(args, center, size):
    sc = bpy.context.scene
    cam = bpy.data.cameras.new('Cam')
    cam.lens = 50
    co = bpy.data.objects.new('Cam', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    h = max(size.z, size.y * 2.1) * (1.35 if args.preview else 1.45)
    dist = h / (2 * math.tan(math.atan(18 / 50)))
    if args.view == 'side':
        co.location = center + Vector((dist, 0, 0))
        co.rotation_euler = (math.radians(90), 0, math.radians(90))
    elif args.view == 'front':
        co.location = center + Vector((0, -dist, 0))
        co.rotation_euler = (math.radians(90), 0, 0)
    return co, dist


def setup_preview_render(args):
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'STUDIO'
    sc.display.shading.color_type = 'SINGLE'
    sc.display.shading.single_color = (0.9, 0.55, 0.45)
    sc.display.shading.show_cavity = True
    sc.render.resolution_x, sc.render.resolution_y = 920, 2000
    sc.render.resolution_percentage = args.percent
    sc.render.filepath = args.out


# ---------------------------------------------------------------- Look (realistischer Render)

def skin_material(name='FetusSkin', base=(0.6, 0.19, 0.12), sss_scale=0.0055, veins=True, vein_strength=0.16):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*base, 1)
    bsdf.inputs['Roughness'].default_value = 0.46
    bsdf.inputs['Subsurface Weight'].default_value = 1.0
    bsdf.inputs['Subsurface Radius'].default_value = (1.0, 0.26, 0.11)
    bsdf.inputs['Subsurface Scale'].default_value = sss_scale
    bsdf.inputs['Coat Weight'].default_value = 0.08
    bsdf.inputs['Coat Roughness'].default_value = 0.28
    # leichte Farbvariation (rötlicher/heller) + feine Hautstruktur
    tc = nt.nodes.new('ShaderNodeTexCoord')
    vary = nt.nodes.new('ShaderNodeTexNoise')
    vary.inputs['Scale'].default_value = 18.0
    nt.links.new(tc.outputs['Object'], vary.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (base[0] * 0.92, base[1] * 0.8, base[2] * 0.8, 1)
    ramp.color_ramp.elements[1].color = (min(base[0] * 1.08, 1), base[1] * 1.15, base[2] * 1.1, 1)
    nt.links.new(vary.outputs['Fac'], ramp.inputs['Fac'])
    color_out = ramp.outputs['Color']
    if veins:
        # feine, blasse Äderchen: Höhenlinien eines Rauschens -> geschwungene Linien
        vn = nt.nodes.new('ShaderNodeTexNoise')
        vn.inputs['Scale'].default_value = 7.0
        vn.inputs['Detail'].default_value = 3.0
        vn.inputs['Roughness'].default_value = 0.55
        nt.links.new(tc.outputs['Object'], vn.inputs['Vector'])
        sub = nt.nodes.new('ShaderNodeMath')
        sub.operation = 'SUBTRACT'
        sub.inputs[1].default_value = 0.5
        nt.links.new(vn.outputs['Fac'], sub.inputs[0])
        ab = nt.nodes.new('ShaderNodeMath')
        ab.operation = 'ABSOLUTE'
        nt.links.new(sub.outputs['Value'], ab.inputs[0])
        vramp = nt.nodes.new('ShaderNodeMapRange')
        vramp.inputs['From Min'].default_value = 0.0
        vramp.inputs['From Max'].default_value = 0.012
        vramp.inputs['To Min'].default_value = vein_strength
        vramp.inputs['To Max'].default_value = 0.0
        nt.links.new(ab.outputs['Value'], vramp.inputs['Value'])
        mixc = nt.nodes.new('ShaderNodeMix')
        mixc.data_type = 'RGBA'
        mixc.inputs['B'].default_value = (0.5, 0.12, 0.16, 1)
        nt.links.new(vramp.outputs['Result'], mixc.inputs['Factor'])
        nt.links.new(ramp.outputs['Color'], mixc.inputs['A'])
        color_out = mixc.outputs['Result']
    nt.links.new(color_out, bsdf.inputs['Base Color'])
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 420.0
    noise.inputs['Detail'].default_value = 6.0
    nt.links.new(tc.outputs['Object'], noise.inputs['Vector'])
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.05
    bump.inputs['Distance'].default_value = 0.0015
    nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return m


def setup_world():
    w = bpy.data.worlds.new('World')
    bpy.context.scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 1.4
    noise.inputs['Detail'].default_value = 1.5
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.35
    ramp.color_ramp.elements[1].position = 0.65
    ramp.color_ramp.elements[0].color = (0.95, 0.42, 0.16, 1)
    ramp.color_ramp.elements[1].color = (1.0, 0.52, 0.24, 1)
    nt.links.new(tc.outputs['Window'], noise.inputs['Vector'])
    nt.links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    bg_cam = nt.nodes.new('ShaderNodeBackground')
    bg_cam.inputs['Strength'].default_value = BG_STRENGTH
    nt.links.new(ramp.outputs['Color'], bg_cam.inputs['Color'])
    bg_light = nt.nodes.new('ShaderNodeBackground')
    bg_light.inputs['Color'].default_value = (0.9, 0.62, 0.45, 1)
    bg_light.inputs['Strength'].default_value = 0.25
    lp = nt.nodes.new('ShaderNodeLightPath')
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(lp.outputs['Is Camera Ray'], mix.inputs['Fac'])
    nt.links.new(bg_light.outputs['Background'], mix.inputs[1])
    nt.links.new(bg_cam.outputs['Background'], mix.inputs[2])
    nt.links.new(mix.outputs['Shader'], out.inputs['Surface'])


def area_light(name, loc, target, energy, size, color):
    l = bpy.data.lights.new(name, 'AREA')
    l.energy = energy
    l.size = size
    l.color = color
    o = bpy.data.objects.new(name, l)
    o.location = loc
    d = Vector(target) - Vector(loc)
    o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(o)
    return o


def setup_lights(center, k):
    """Lichtaufbau aus fetus.py, auf Szenengröße k skaliert.
    Achsen umgerechnet: alt (x, y, z) -> neu (-y, x, z) (Kamera jetzt bei +X, Gesicht links = -Y)."""
    def p(x, y, z):
        return center + Vector((-y, x, z)) * k
    e = k * k
    warm = (1.0, 0.8, 0.64)
    area_light('Key', p(-6.0, -5.0, 5.5), center, 330 * e, 3.5 * k, warm)
    area_light('Rim', p(4.0, 3.5, 3.0), center, 6500 * e, 4.5 * k, (1.0, 0.72, 0.52))
    area_light('Back', p(-3.0, 5.0, 2.5), center, 6500 * e, 4.0 * k, (1.0, 0.6, 0.42))
    area_light('Fill', p(3.0, -7.0, -2.5), center, 25 * e, 6.0 * k, warm)


def body_forward(rig):
    """Richtung, in die der Bauch zeigt (Welt)."""
    m = rig.matrix_world @ rig.pose.bones['spine04'].matrix
    v = (m.to_3x3() @ Vector((0, 0, -1))).normalized()
    return v


def build_cord(human, rig, material):
    """Nabelschnur: Raycast vom Rumpf nach vorn bis zur Bauchdecke, dann Kurve nach links unten aus dem Bild."""
    from mathutils.bvhtree import BVHTree
    dg = bpy.context.evaluated_depsgraph_get()
    ev = human.evaluated_get(dg)
    bvh = BVHTree.FromObject(ev, dg)
    inside = rig.matrix_world @ rig.pose.bones['spine05'].tail
    best = None
    for fwd in (Vector((0, -1, 0)), body_forward(rig), -body_forward(rig)):
        o = inside + fwd * 0.3
        hit, n, _, _ = bvh.ray_cast(o, (inside - o).normalized())
        if hit is not None and (best is None or hit.y < best[0].y):
            best = (hit, n)
    navel, n = best
    print('NAVEL', navel, n)
    cu = bpy.data.curves.new('Cord', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = 0.011
    cu.bevel_resolution = 6
    cu.use_fill_caps = True
    sp = cu.splines.new('BEZIER')
    left = Vector((0, -1, 0))
    up = Vector((0, 0, 1))
    toward_cam = Vector((1, 0, 0))
    pts = [navel - n * 0.004,
           navel + n * 0.035 + up * 0.03 + toward_cam * 0.02,
           navel + left * 0.09 + up * 0.075 + toward_cam * 0.045,
           navel + left * 0.17 + up * 0.05 + toward_cam * 0.02,
           navel + left * 0.26 + up * 0.08,
           navel + left * 0.4 + up * 0.05]
    sp.bezier_points.add(len(pts) - 1)
    for bp, co in zip(sp.bezier_points, pts):
        bp.co = co
        bp.handle_left_type = bp.handle_right_type = 'AUTO'
    obj = bpy.data.objects.new('Cord', cu)
    bpy.context.scene.collection.objects.link(obj)
    cu.materials.append(material)
    return obj


def setup_final_render(args, cam_obj, focus_point):
    sc = bpy.context.scene
    cam = cam_obj.data
    cam.dof.use_dof = True
    cam.dof.aperture_fstop = 2.0
    cam.dof.focus_distance = (cam_obj.location - focus_point).length
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = args.samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 920, 2000
    sc.render.resolution_percentage = args.percent
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Punchy'
    sc.view_settings.exposure = 0.05
    sc.render.filepath = args.out
    setup_bloom(sc)


def setup_bloom(sc):
    """Weiches Glühen an hellen Kanten (wie Gegenlicht durch Fruchtwasser)."""
    try:
        tree = bpy.data.node_groups.new('Bloom', 'CompositorNodeTree')
        sc.compositing_node_group = tree
        rl = tree.nodes.new('CompositorNodeRLayers')
        glare = tree.nodes.new('CompositorNodeGlare')
        out = tree.nodes.new('NodeGroupOutput')
        tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
        for key, val in (('Type', 'Bloom'), ('Quality', 'High')):
            if key in glare.inputs:
                glare.inputs[key].default_value = val
        if hasattr(glare, 'glare_type'):
            glare.glare_type = 'BLOOM'
        for key, val in (('Threshold', 0.7), ('Strength', 0.3), ('Size', 0.55), ('Smoothness', 0.5)):
            if key in glare.inputs:
                glare.inputs[key].default_value = val
        tree.links.new(rl.outputs['Image'], glare.inputs['Image'])
        # weicher Schleier: unscharfe Kopie per 'Screen' leicht überlagern
        blur = tree.nodes.new('CompositorNodeBlur')
        for key, val in (('Size', (28, 28)), ('Extend Bounds', False)):
            if key in blur.inputs:
                try:
                    blur.inputs[key].default_value = val
                except Exception:
                    pass
        if hasattr(blur, 'size_x'):
            blur.size_x = blur.size_y = 28
        tree.links.new(glare.outputs['Image'], blur.inputs['Image'])
        mix = tree.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MIX'
        mix.inputs['Factor'].default_value = HAZE
        tree.links.new(glare.outputs['Image'], mix.inputs['A'])
        tree.links.new(blur.outputs['Image'], mix.inputs['B'])
        tree.links.new(mix.outputs['Result'], out.inputs[0])
        print('BLUR inputs', [i.name for i in blur.inputs])
        print('BLOOM ok', [i.name for i in glare.inputs])
    except Exception as exc:
        print('BLOOM nicht verfügbar:', exc)


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with open(args.pose) as fh:
        pose = json.load(fh)
    wp = None
    if args.week is not None:
        wp = week_params(args.week)
        pose = apply_week_to_pose(pose, wp)
        print('WOCHE', args.week, {k: (round(v, 3) if isinstance(v, float) else v) for k, v in wp.items()})
    human, rig = build_human(pose.get('_body', {}))
    apply_pose(rig, pose)
    bpy.context.view_layer.update()
    apply_ik(rig, pose.get('_ik', {}))
    bpy.context.view_layer.update()
    center, size = frame_target(human)
    cam_obj, dist = setup_camera(args, center, size)
    if args.view == 'face':
        # Nahansicht Gesicht + Hände, von der Seite
        m = bone_world(rig, 'oris01')
        cam_obj.location = m + Vector((0.32, -0.03, -0.01))
        cam_obj.rotation_euler = (math.radians(90), 0, math.radians(90))
        bpy.context.scene.render.resolution_x = bpy.context.scene.render.resolution_y = 1400
    if args.preview:
        setup_preview_render(args)
    else:
        skin = skin_material(base=tuple(wp['skin']), sss_scale=wp['sss'], vein_strength=wp['veins']) if wp else skin_material()
        human.data.materials.clear()
        human.data.materials.append(skin)
        sub = human.modifiers.new('subsurf', 'SUBSURF')
        sub.levels = 1
        sub.render_levels = 2
        build_cord(human, rig, skin_material('CordSkin', base=(0.88, 0.38, 0.32), sss_scale=0.012, veins=False))
        setup_world()
        setup_lights(center, size.z / 4.0)
        setup_final_render(args, cam_obj, bone_world(rig, 'oris01'))
    if args.blend:
        bpy.ops.wm.save_as_mainfile(filepath=args.blend)
    bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    main()
