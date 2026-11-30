"""
Stilisierter Fötus für den Wochen-Viewer – prozedural in Blender.

Aufruf:
  /Applications/Blender.app/Contents/MacOS/Blender -b --python scripts/fetus-render/fetus.py -- \
      --out /pfad/render.png [--percent 50] [--samples 160] [--blend /pfad/scene.blend]

Koordinaten: Gesicht schaut nach -X, Kamera steht bei -Y und blickt nach +Y, Z ist oben.
Sichtbare Radien in Szeneneinheiten (Kopfradius ≈ 1.0).

Hinweis: Cycles auf Metal-GPU hing im Hintergrundmodus, daher standardmäßig CPU (--gpu optional).
"""
import argparse
import math
import sys

import bpy
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree

# Blender-Metaball: sichtbarer Radius ≈ 0.575 * radius (Steifigkeit 2, Schwelle 0.6)
MB_FACTOR = 0.575


def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument('--out', required=True)
    p.add_argument('--percent', type=int, default=50)
    p.add_argument('--samples', type=int, default=160)
    p.add_argument('--blend', default=None)
    p.add_argument('--gpu', action='store_true')
    p.add_argument('--closeup', action='store_true', help='Kamera nah am Gesicht (zum Feintuning)')
    return p.parse_args(argv)


# ---------------------------------------------------------------- Metaballs

class Family:
    """Eine Metaball-Familie: alle Elemente darin verschmelzen weich miteinander."""

    def __init__(self, name, resolution=0.016):
        self.mb = bpy.data.metaballs.new(name)
        self.mb.resolution = resolution
        self.mb.render_resolution = resolution
        self.mb.threshold = 0.6
        self.obj = bpy.data.objects.new(name, self.mb)
        bpy.context.scene.collection.objects.link(self.obj)

    def ball(self, co, r, negative=False, stiffness=2.0):
        e = self.mb.elements.new(type='BALL')
        e.co = Vector(co)
        e.radius = r / MB_FACTOR
        e.stiffness = stiffness
        e.use_negative = negative
        return e

    def ellipsoid(self, co, radii, rot=(0, 0, 0), negative=False, stiffness=2.0, quat=None):
        base = max(radii)
        e = self.mb.elements.new(type='ELLIPSOID')
        e.co = Vector(co)
        e.radius = base / MB_FACTOR
        e.size_x, e.size_y, e.size_z = (radii[0] / base, radii[1] / base, radii[2] / base)
        e.rotation = quat if quat is not None else Euler([math.radians(a) for a in rot]).to_quaternion()
        e.stiffness = stiffness
        e.use_negative = negative
        return e

    def capsule(self, a, b, r, stiffness=2.0):
        a, b = Vector(a), Vector(b)
        d = b - a
        e = self.mb.elements.new(type='CAPSULE')
        e.co = (a + b) / 2
        e.radius = r / MB_FACTOR
        e.size_x = d.length / 2
        e.rotation = Vector((1, 0, 0)).rotation_difference(d.normalized())
        e.stiffness = stiffness
        return e

    def chain(self, points, radii, steps=3):
        """Gelenkkette mit sanft verjüngendem Radius (mehrere Kapseln je Segment)."""
        pts = [Vector(p) for p in points]
        for i in range(len(pts) - 1):
            for k in range(steps):
                t0, t1 = k / steps, (k + 1) / steps
                a = pts[i].lerp(pts[i + 1], t0)
                b = pts[i].lerp(pts[i + 1], t1)
                r = radii[i] + (radii[i + 1] - radii[i]) * (t0 + t1) / 2
                self.capsule(a, b, r)


def bake(fam):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(fam.obj.evaluated_get(dg))
    obj = bpy.data.objects.new(fam.obj.name + '_mesh', me)
    bpy.context.scene.collection.objects.link(obj)
    bpy.data.objects.remove(fam.obj)
    return obj


def union(objs, material, voxel=0.013):
    """Alle Teile zu einer geschlossenen Hülle verschmelzen (verhindert SSS-Artefakte)."""
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    obj = objs[0]
    obj.name = 'Fetus'
    rm = obj.modifiers.new('remesh', 'REMESH')
    rm.mode = 'VOXEL'
    rm.voxel_size = voxel
    rm.use_smooth_shade = True
    sm = obj.modifiers.new('smooth', 'CORRECTIVE_SMOOTH')
    sm.iterations = 5
    sm.use_only_smooth = True
    obj.data.materials.clear()
    obj.data.materials.append(material)
    return obj


# ---------------------------------------------------------------- Anatomie

HEAD_C = Vector((-0.15, 0.0, 1.45))
HEAD_TILT = Euler((0, math.radians(-12), 0))  # Kinn Richtung Brust


def head_pt(local):
    v = Vector(local)
    v.rotate(HEAD_TILT)
    return HEAD_C + v


def build_head_and_trunk():
    f = Family('Body')
    # Schädel: groß und rund, Hinterkopf leicht ausladend
    f.ellipsoid(head_pt((0.08, 0, 0.08)), (1.0, 0.84, 0.95), rot=(0, -12, 0))
    f.ellipsoid(head_pt((-0.45, 0, 0.32)), (0.52, 0.66, 0.55))        # Stirn
    f.ellipsoid(head_pt((-0.5, 0, -0.48)), (0.4, 0.5, 0.38))          # Kiefer
    for s in (-1, 1):
        f.ball(head_pt((-0.58, s * 0.42, -0.44)), 0.19)                # Wangen (dezent)
    f.chain([head_pt((-0.93, 0, 0.0)), head_pt((-1.06, 0, -0.22))], [0.07, 0.1])  # Nase
    f.ball(head_pt((-1.02, 0, -0.24)), 0.09)                           # Nasenspitze
    f.ellipsoid(head_pt((-1.0, 0, -0.43)), (0.09, 0.17, 0.065))        # Oberlippe
    f.ellipsoid(head_pt((-1.0, 0, -0.51)), (0.11, 0.13, 0.022), negative=True)  # Mundspalt
    f.ellipsoid(head_pt((-0.94, 0, -0.59)), (0.08, 0.14, 0.06))        # Unterlippe
    f.ball(head_pt((-0.82, 0, -0.78)), 0.15)                           # Kinn
    add_eyes(f)
    return f


def surface_hit(fam, origin, target):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(fam.obj.evaluated_get(dg))
    bvh = BVHTree.FromPolygons([v.co.copy() for v in me.vertices],
                               [tuple(p.vertices) for p in me.polygons])
    bpy.data.meshes.remove(me)
    o = Vector(origin)
    hit, normal, _, _ = bvh.ray_cast(o, (Vector(target) - o).normalized())
    return hit, normal


def add_eyes(f):
    """Geschlossene Augen exakt auf die Gesichtsoberfläche setzen (Raycast)."""
    up = Vector((0, 0, 1))
    up.rotate(HEAD_TILT)
    for s in (-1, 1):
        hit, n = surface_hit(f, head_pt((-2.2, s * 1.5, 0.0)), head_pt((-0.35, s * 0.2, 0.0)))
        if hit is None:
            print('Auge: keine Oberfläche gefunden', s)
            continue
        n = n.normalized()
        t = up.cross(n).normalized()          # horizontale Lidrichtung
        u = n.cross(t).normalized()
        q = Matrix((t, n, u)).transposed().to_quaternion()  # lokale x=t, y=n, z=u
        f.ellipsoid(hit - n * 0.03, (0.12, 0.06, 0.085), quat=q, negative=True,
                    stiffness=1.5)                                     # Augenmulde
        f.ellipsoid(hit - n * 0.045, (0.105, 0.055, 0.075), quat=q, stiffness=1.4)  # geschlossenes Lid
        f.ellipsoid(hit + n * 0.005 - u * 0.03, (0.09, 0.03, 0.008), quat=q,
                    negative=True)                                     # Lidspalt
        f.ellipsoid(hit - n * 0.05 + u * 0.14, (0.13, 0.04, 0.05), quat=q, stiffness=1.2)  # Brauenbogen


def build_ear():
    """Ohrmuschel auf der Kameraseite: flache Basis, Helix-Rand als Bogen, Ohrläppchen."""
    f = Family('Ear', resolution=0.008)
    c = (0.14, -0.8, -0.14)
    f.ellipsoid(head_pt(c), (0.15, 0.07, 0.22), rot=(0, 14, 0))
    f.ellipsoid(head_pt((c[0] - 0.01, -0.86, c[2])), (0.08, 0.05, 0.13), rot=(0, 14, 0),
                negative=True)
    # Helix: C-Bogen, vorne unten offen (Gesicht liegt bei -X)
    rim = []
    for deg in range(-60, 230, 15):
        a = math.radians(deg)
        rim.append(head_pt((c[0] + math.sin(a) * 0.15, -0.86, c[2] + math.cos(a) * 0.22)))
    f.chain(rim, [0.04] * len(rim), steps=1)
    f.ball(head_pt((c[0] - 0.04, -0.84, c[2] - 0.23)), 0.06)          # Läppchen
    f.ball(head_pt((c[0] - 0.13, -0.85, c[2] - 0.02)), 0.045)         # Tragus
    return f


def build_trunk(f):

    # Hals und kompakter, gekrümmter Rumpf
    f.ball((0.05, 0, 0.62), 0.4)
    f.ellipsoid((0.18, 0, 0.15), (0.56, 0.56, 0.6))     # Brust
    f.ellipsoid((0.58, 0, 0.32), (0.4, 0.48, 0.5))      # oberer Rücken
    f.ellipsoid((0.05, 0, -0.48), (0.6, 0.56, 0.58))    # Bauch
    f.ellipsoid((0.62, 0, -0.55), (0.45, 0.52, 0.55))   # unterer Rücken
    f.ellipsoid((0.45, 0, -1.0), (0.55, 0.58, 0.45))    # Po
    return f


def build_hand(f, wrist, dir_, up, spread=1.0, curl=0.3):
    wrist, dir_, up = Vector(wrist), Vector(dir_).normalized(), Vector(up).normalized()
    side = dir_.cross(up).normalized()
    palm = wrist + dir_ * 0.11
    f.ellipsoid(palm, (0.12, 0.12, 0.12))
    for k in (-1.5, -0.5, 0.5, 1.5):
        length = 1.0 - abs(k) * 0.08
        base = palm + dir_ * 0.08 + side * k * 0.05 * spread
        mid = base + dir_ * 0.12 * length + up * 0.03 * curl
        tip = mid + dir_ * 0.08 * length + up * 0.07 * curl
        f.chain([base, mid, tip], [0.04, 0.036, 0.03], steps=2)
    tb = palm - side * 0.08
    f.chain([tb, tb + dir_ * 0.07 - side * 0.06,
             tb + dir_ * 0.14 - side * 0.06 + up * 0.04], [0.045, 0.04, 0.032], steps=2)


def build_foot(f, ankle, toe_dir, sole_up):
    ankle, d, up = Vector(ankle), Vector(toe_dir).normalized(), Vector(sole_up).normalized()
    side = d.cross(up).normalized()
    f.ellipsoid(ankle + d * 0.15 - up * 0.04, (0.2, 0.12, 0.1))
    f.ball(ankle - d * 0.05 - up * 0.07, 0.12)          # Ferse
    for k in (-2, -1, 0, 1, 2):
        tip = ankle + d * (0.36 - abs(k + 1) * 0.022) + side * k * 0.05 - up * 0.03
        f.ball(tip, 0.055 if k == -2 else 0.045)


def build_limbs():
    fams = []
    # Nahes Bein (Kamera-Seite): Knie angezogen, Unterschenkel nach unten
    f = Family('LegNear', resolution=0.012)
    f.chain([(0.35, -0.34, -0.95), (-0.85, -0.42, -0.45), (-0.62, -0.44, -1.7)],
            [0.36, 0.25, 0.16])
    build_foot(f, (-0.62, -0.44, -1.7), (-1, 0, -0.2), (0.2, 0, 1))
    fams.append(f)
    # Fernes Bein: etwas gestreckter
    f = Family('LegFar', resolution=0.012)
    f.chain([(0.35, 0.34, -0.95), (-0.75, 0.42, -0.3), (-1.15, 0.44, -1.35)],
            [0.36, 0.25, 0.16])
    build_foot(f, (-1.15, 0.44, -1.35), (-1, 0, 0.25), (0.1, 0, 1))
    fams.append(f)
    # Naher Arm: Hand unter dem Kinn, Finger leicht gebogen
    f = Family('ArmNear', resolution=0.011)
    f.chain([(0.22, -0.48, 0.45), (-0.02, -0.64, -0.35), (-0.72, -0.66, 0.3)],
            [0.2, 0.16, 0.115])
    build_hand(f, (-0.72, -0.66, 0.3), (-0.35, 0.05, 1), (-1, -0.1, 0.25))
    fams.append(f)
    # Ferner Arm: Hand vor dem Mund
    f = Family('ArmFar', resolution=0.011)
    f.chain([(0.22, 0.46, 0.45), (-0.28, 0.62, -0.25), (-0.88, 0.5, 0.48)],
            [0.2, 0.16, 0.115])
    build_hand(f, (-0.88, 0.5, 0.48), (-0.25, -0.2, 1), (-1, 0.2, 0.1))
    fams.append(f)
    return fams


def build_cord(material):
    cu = bpy.data.curves.new('Cord', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = 0.085
    cu.bevel_resolution = 6
    cu.use_fill_caps = True
    sp = cu.splines.new('BEZIER')
    pts = [(0.0, -0.3, -0.6), (-0.9, -0.75, -0.2), (-1.7, -0.5, 0.25),
           (-2.6, -0.35, 0.05), (-3.8, -0.2, 0.5)]
    sp.bezier_points.add(len(pts) - 1)
    for bp, co in zip(sp.bezier_points, pts):
        bp.co = co
        bp.handle_left_type = bp.handle_right_type = 'AUTO'
    obj = bpy.data.objects.new('Cord', cu)
    bpy.context.scene.collection.objects.link(obj)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(obj.evaluated_get(dg))
    mobj = bpy.data.objects.new('Cord_mesh', me)
    bpy.context.scene.collection.objects.link(mobj)
    bpy.data.objects.remove(obj)
    return mobj


# ---------------------------------------------------------------- Material/Licht

def skin_material(name='Skin', base=(0.8, 0.32, 0.21), sss_scale=0.05):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*base, 1)
    bsdf.inputs['Roughness'].default_value = 0.4
    bsdf.inputs['Subsurface Weight'].default_value = 1.0
    bsdf.inputs['Subsurface Radius'].default_value = (1.0, 0.3, 0.14)
    bsdf.inputs['Subsurface Scale'].default_value = sss_scale
    bsdf.inputs['Coat Weight'].default_value = 0.15
    bsdf.inputs['Coat Roughness'].default_value = 0.3
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 30.0
    noise.inputs['Detail'].default_value = 6.0
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.05
    bump.inputs['Distance'].default_value = 0.02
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
    ramp.color_ramp.elements[0].color = (0.72, 0.44, 0.24, 1)
    ramp.color_ramp.elements[1].color = (0.9, 0.64, 0.4, 1)
    nt.links.new(tc.outputs['Window'], noise.inputs['Vector'])
    nt.links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    bg_cam = nt.nodes.new('ShaderNodeBackground')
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


def setup_camera_and_render(args):
    sc = bpy.context.scene
    cam = bpy.data.cameras.new('Cam')
    cam.lens = 50
    cam.dof.use_dof = True
    cam.dof.aperture_fstop = 0.5
    co = bpy.data.objects.new('Cam', cam)
    co.location = (-0.35, -12.5, 0.1)
    co.rotation_euler = (math.radians(90), 0, 0)
    sc.collection.objects.link(co)
    sc.camera = co
    cam.dof.focus_distance = 12.5 - 0.8  # Gesicht / nahes Ohr scharf
    if args.closeup:
        co.location = (-0.6, -5.0, 1.2)
        cam.dof.focus_distance = 5.0 - 0.5
        cam.dof.aperture_fstop = 2.0

    sc.render.engine = 'CYCLES'
    sc.cycles.samples = args.samples
    sc.cycles.use_denoising = True
    if args.gpu:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        sc.cycles.device = 'GPU'
    sc.render.resolution_x = 920
    sc.render.resolution_y = 2000
    sc.render.resolution_percentage = args.percent
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Punchy'
    sc.view_settings.exposure = 0.05
    sc.render.filepath = args.out


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)

    skin = skin_material()

    parts = [bake(build_trunk(build_head_and_trunk())), bake(build_ear())]
    parts += [bake(f) for f in build_limbs()]
    parts.append(build_cord(skin))
    union(parts, skin)

    setup_world()
    warm = (1.0, 0.8, 0.64)
    area_light('Key', (-6.0, -5.0, 5.5), (0, 0, 0.6), 900, 2.5, warm)
    area_light('Rim', (4.0, 3.5, 3.0), (0, 0, 0.4), 4500, 4.5, (1.0, 0.7, 0.5))
    area_light('Back', (-1.0, 5.0, -0.5), (0, 0, 0.0), 4000, 4.0, (1.0, 0.55, 0.38))
    area_light('Fill', (3.0, -7.0, -2.5), (0, 0, 0), 120, 6.0, warm)

    setup_camera_and_render(args)
    if args.blend:
        bpy.ops.wm.save_as_mainfile(filepath=args.blend)
    bpy.ops.render.render(write_still=True)


main()
