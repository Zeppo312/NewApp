"""
Realistischer Embryo (ca. SSW 6–11) – prozedural, gleicher Bild-Look wie die Fötus-Renders.

Aufruf:
  /Applications/Blender.app/Contents/MacOS/Blender -b --python scripts/fetus-render/embryo.py -- \
      --week 8 --out /pfad/render.png [--preview] [--percent 50] [--samples 160] [--blend x.blend]

Anatomie: C-förmiger Körper (Rücken rechts, offene Seite links), riesiger Kopf oben links mit Gesicht
nach links unten, Herz-/Leberwölbung im Inneren des C, Gliedmaßen je nach Woche als Knospe, Paddel mit
Fingerstrahlen oder Finger, Schwänzchen bis ca. SSW 8. Augenpigment, Herz, Leber und Wirbelanlagen
schimmern als Farbflecken durch die Haut. Kamera bei -Y, Gesicht im Bild links (-X).
"""
import argparse
import json
import math
import os
import sys

import bpy
from mathutils import Euler, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import look  # noqa: E402

MB = 0.575  # sichtbarer Radius ≈ 0.575 * Metaball-Radius


def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument('--out', required=True)
    p.add_argument('--week', type=float, required=True)
    p.add_argument('--percent', type=int, default=50)
    p.add_argument('--samples', type=int, default=160)
    p.add_argument('--blend', default=None)
    p.add_argument('--preview', action='store_true')
    p.add_argument('--closeup', action='store_true')
    return p.parse_args(argv)


def week_params(week, path=os.path.join(HERE, 'embryo_weeks.json')):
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


# ---------------------------------------------------------------- Metaballs

class Family:
    def __init__(self, name, res=0.03):
        self.mb = bpy.data.metaballs.new(name)
        self.mb.resolution = self.mb.render_resolution = res
        self.mb.threshold = 0.6
        self.obj = bpy.data.objects.new(name, self.mb)
        bpy.context.scene.collection.objects.link(self.obj)

    def ball(self, co, r, neg=False, stiff=2.0):
        e = self.mb.elements.new(type='BALL')
        e.co, e.radius, e.use_negative, e.stiffness = Vector(co), r / MB, neg, stiff
        return e

    def ellipsoid(self, co, radii, quat=None, neg=False, stiff=2.0):
        base = max(radii)
        e = self.mb.elements.new(type='ELLIPSOID')
        e.co, e.radius, e.use_negative, e.stiffness = Vector(co), base / MB, neg, stiff
        e.size_x, e.size_y, e.size_z = (radii[0] / base, radii[1] / base, radii[2] / base)
        if quat is not None:
            e.rotation = quat
        return e

    def capsule(self, a, b, r, stiff=2.0):
        a, b = Vector(a), Vector(b)
        d = b - a
        if d.length < 1e-4:
            return self.ball(a, r)
        e = self.mb.elements.new(type='CAPSULE')
        e.co, e.radius, e.size_x, e.stiffness = (a + b) / 2, r / MB, d.length / 2, stiff
        e.rotation = Vector((1, 0, 0)).rotation_difference(d.normalized())
        return e

    def chain(self, pts, radii, steps=3):
        pts = [Vector(p) for p in pts]
        for i in range(len(pts) - 1):
            for k in range(steps):
                t0, t1 = k / steps, (k + 1) / steps
                r = radii[i] + (radii[i + 1] - radii[i]) * (t0 + t1) / 2
                self.capsule(pts[i].lerp(pts[i + 1], t0), pts[i].lerp(pts[i + 1], t1), r)


def bake(fam):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(fam.obj.evaluated_get(dg))
    o = bpy.data.objects.new(fam.obj.name + '_m', me)
    bpy.context.scene.collection.objects.link(o)
    bpy.data.objects.remove(fam.obj)
    return o


def union(objs, voxel):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    obj = objs[0]
    obj.name = 'Embryo'
    rm = obj.modifiers.new('remesh', 'REMESH')
    rm.mode, rm.voxel_size, rm.use_smooth_shade = 'VOXEL', voxel, True
    sm = obj.modifiers.new('smooth', 'CORRECTIVE_SMOOTH')
    sm.iterations, sm.use_only_smooth = 8, True
    return obj


# ---------------------------------------------------------------- Anatomie

HC = Vector((-0.35, 0.0, 0.85))          # Kopfmitte, Radius ~1
FACE = Vector((-0.85, 0.0, -0.55)).normalized()  # Blickrichtung (links unten)
UP = Vector((0, 1, 0)).cross(FACE).normalized()  # Richtung Stirn
SIDE = Vector((0, -1, 0))                  # zur Kamera
C0 = Vector((0.0, 0.0, -0.55))            # Mittelpunkt des C-Bogens
R = 0.9
TRUNK = 0.62                               # Rumpfquerschnitt relativ


def set_shape(p):
    """Wochenabhängig: Gesichtsneigung (hebt sich vom Brustkorb) und Öffnung des C-Bogens."""
    global FACE, UP, R
    t = math.radians(p.get('face_tilt', -33))
    FACE = Vector((-math.cos(t), 0.0, math.sin(t))).normalized()
    UP = Vector((0, 1, 0)).cross(FACE).normalized()
    R = 0.9 * p.get('arc', 1.0)


def arc(theta_deg, r=None, inward=0.0):
    r = R if r is None else r
    t = math.radians(theta_deg)
    p = C0 + Vector((math.cos(t), 0, math.sin(t))) * r
    return p + (C0 - p).normalized() * inward


def head_pt(f, u, s, scale=1.0):
    return HC + (FACE * f + UP * u + SIDE * s) * scale


def build_body(p):
    f = Family('Body')
    # Kopf: großer Schädel + vorgewölbte Stirn (Gehirnbläschen)
    f.ball(HC, 1.0)
    f.ellipsoid(head_pt(0.35, 0.45, 0), (0.7, 0.72, 0.7))
    # Gesicht: Ober-/Unterkiefer-Region, Nase, Mund, Kinn (Ausprägung ~ face)
    fc = p['face']
    f.ellipsoid(head_pt(0.6, -0.4, 0), (0.45, 0.55, 0.42))                     # Oberkiefer-Wülste
    if fc > 0.05:
        # Merkmale exakt auf die aktuelle Kopfoberfläche setzen (Raycast im Gesichtsprofil)
        def on_face(fwd, up, inset):
            hit, n = family_surface(f, FACE * fwd + UP * up)
            return hit - n * inset, n
        q = Vector((1, 0, 0)).rotation_difference(FACE)
        nose, _ = on_face(1.0, 0.02, 0.05)
        f.ellipsoid(nose, (0.09 + 0.06 * fc, 0.1 + 0.04 * fc, 0.08 + 0.04 * fc), quat=q)       # Nase
        lip, _ = on_face(1.0, -0.32, 0.06)
        f.ellipsoid(lip, (0.08 + 0.03 * fc, 0.18, 0.11 + 0.02 * fc), quat=q, stiff=1.5)        # Lippen (weich)
        chin, _ = on_face(0.8, -0.75, 0.1)
        f.ball(chin, 0.1 + 0.08 * fc)                                                            # Kinn
    # Kiemenbögen (früh): Wülste unter dem Gesicht
    arches = max(0.0, 1.0 - fc / 0.35)
    if arches > 0.05:
        for i, (ff, uu) in enumerate(((0.5, -0.8), (0.3, -0.9))):
            f.ellipsoid(head_pt(ff, uu, 0), (0.09 * arches, 0.42, 0.07 * arches), stiff=1.4)
    # Auge: leicht gewölbtes Lid ab SSW 9
    eye = eye_point()
    if p['lid'] > 0.05:
        n = (eye - HC).normalized()
        f.ellipsoid(eye - n * 0.06, (0.16, 0.16, 0.12 * p['lid']),
                    quat=Vector((0, 0, 1)).rotation_difference(n))
    # Ohr (tief am Kopf, wandert später nach oben): flache Muschel mit Randwulst
    if p['ear'] > 0.05:
        e = p['ear']
        ear_dir = FACE * -0.05 + UP * (-0.5 + 0.15 * e) + SIDE * 0.86
        ear, n = family_surface(f, ear_dir)
        q = Vector((0, 0, 1)).rotation_difference(n)
        f.ellipsoid(ear - n * 0.04, (0.11 + 0.07 * e, 0.15 + 0.08 * e, 0.06), quat=q, stiff=1.6)
        t1 = n.cross(Vector((0, 1, 0))).normalized()
        t2 = n.cross(t1).normalized()
        rim = []
        for deg in range(-40, 230, 30):
            a_ = math.radians(deg)
            rim.append(ear + (t1 * math.sin(a_) * (0.1 + 0.06 * e) + t2 * math.cos(a_) * (0.14 + 0.07 * e)))
        f.chain(rim, [0.035 + 0.02 * e] * len(rim), steps=1)
        f.ellipsoid(ear + n * 0.03, (0.05 + 0.03 * e, 0.07 + 0.04 * e, 0.03), quat=q, neg=True, stiff=1.4)

    # Rumpf als Röhre entlang des C-Bogens
    prof = [(75, 0.52), (40, 0.62), (0, 0.62), (-40, 0.58), (-80, 0.5), (-110, 0.4), (-130, 0.32)]
    for i in range(len(prof) - 1):
        (a0, r0), (a1, r1) = prof[i], prof[i + 1]
        for k in range(4):
            t0, t1 = k / 4, (k + 1) / 4
            th0, th1 = a0 + (a1 - a0) * t0, a0 + (a1 - a0) * t1
            f.capsule(arc(th0), arc(th1), (r0 + (r1 - r0) * (t0 + t1) / 2) * p['trunk'] * TRUNK)
    # Schwänzchen: spiralt nach innen
    if p['tail'] > 0.02:
        n = 8
        pts, rads = [], []
        for k in range(n + 1):
            s = k / n
            th = -128 - 42 * p['tail'] * s
            pts.append(arc(th, r=R * (1 + 0.12 * s * p['tail'])) + Vector((0, -0.06 * s, 0)))
            rads.append(0.34 * p['trunk'] * TRUNK * (1 - s) + 0.05 * s)
        f.chain(pts, rads, steps=2)
    # Somiten-Höcker entlang des Rückens (früh deutlich, später verstrichen)
    som = max(0.0, 1.0 - p['face'] * 1.4)
    if som > 0.05:
        for th in range(68, -128, -11):
            f.ball(arc(th, r=R + 0.28 * p['trunk'] * TRUNK), 0.09 * som, stiff=1.2)
    # Herz- und Leberwölbung im Inneren des C
    f.ball(heart_center(p), p['heart'] * 0.8)
    f.ball(liver_center(p), p['liver'] * 0.78)
    # Nabelschnur-Ansatz mit physiologischem Nabelbruch
    base = cord_base()
    f.ball(base, 0.18 + 0.14 * p['hernia'])
    return f


def family_surface(fam, direction):
    """Raycast auf den momentanen Metaball-Zustand einer Familie (von außen zur Kopfmitte)."""
    from mathutils.bvhtree import BVHTree
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(fam.obj.evaluated_get(dg))
    bvh = BVHTree.FromPolygons([v.co.copy() for v in me.vertices], [tuple(pl.vertices) for pl in me.polygons])
    bpy.data.meshes.remove(me)
    d = direction.normalized()
    hit, n, _, _ = bvh.ray_cast(HC + d * 3.0, -d)
    if hit is None:
        return HC + d, d
    return hit, n.normalized()


def eye_point():
    d = (FACE * 0.72 + UP * 0.02 + SIDE * 0.66).normalized()
    return HC + d * 0.97


def heart_center(p):
    return Vector((-0.52, 0.0, -0.22)) + Vector((0.15, 0, 0.05)) * (0.7 - p['heart'])


def liver_center(p):
    return Vector((-0.32, 0.0, -0.78))


def cord_base():
    return Vector((-0.55, 0.0, -1.1))


def build_arm(side, p):
    a = p['arm']
    f = Family('Arm' + ('N' if side < 0 else 'F'), res=0.02)
    s = arc(35, inward=0.28) + Vector((0, 0.4 * side, 0))
    th = 0.15 + 0.05 * a
    if a < 0.08:
        return None
    if a < 0.45:
        # Armknospe: kurzer, flacher Wulst
        tip = s + Vector((-0.45, 0.25 * side, -0.35)) * (0.5 + a)
        f.chain([s, tip], [0.2, 0.17])
        f.ellipsoid(tip, (0.16, 0.08, 0.18))
        return f
    e = s + Vector((-0.4, 0.22 * side, -0.55)) * a
    w = e + Vector((-0.55, -0.05 * side, 0.3)) * a
    f.chain([s, e, w], [th + 0.03, th, th * 0.8])
    hand(f, w, (w - e).normalized(), side, a, p['hand'])
    return f


def hand(f, w, d, side, a, stage):
    """stage 0..1: Paddel mit Fingerstrahlen, 1..2: getrennte Finger."""
    up = Vector((0, -side, 0)).cross(d).normalized()
    across = d.cross(up).normalized()
    size = 0.18 + 0.06 * a
    palm = w + d * size * 0.7
    f.ellipsoid(palm, (size, size * 0.42, size * 0.95),
                quat=Vector((1, 0, 0)).rotation_difference(d))
    sep = max(0.0, stage - 1.0)
    for i, k in enumerate((-1.5, -0.5, 0.5, 1.5)):
        base = palm + d * size * 0.55 + across * k * size * 0.4
        length = size * (0.35 + 0.65 * sep) * (1 - abs(k) * 0.12)
        tip = base + d * length + up * length * 0.25 * sep
        f.chain([base, tip], [size * 0.2, size * (0.17 - 0.03 * sep)], steps=2)
    if stage > 0.6:   # Daumen
        tb = palm - across * size * 0.75
        f.chain([tb, tb + d * size * (0.3 + 0.4 * sep) - across * size * 0.3],
                [size * 0.2, size * 0.16], steps=2)


def build_leg(side, p):
    l = p['leg']
    f = Family('Leg' + ('N' if side < 0 else 'F'), res=0.02)
    hip = arc(-95, inward=0.22) + Vector((0, 0.36 * side, 0))
    th = 0.15 + 0.07 * l
    if l < 0.08:
        return None
    if l < 0.4:
        tip = hip + Vector((-0.4, 0.2 * side, 0.05)) * (0.6 + l)
        f.chain([hip, tip], [0.22, 0.17])
        f.ellipsoid(tip, (0.15, 0.08, 0.17))
        return f
    k = hip + Vector((-0.55, 0.15 * side, 0.3)) * l
    an = k + Vector((0.05, 0.05 * side, -0.55)) * l
    f.chain([hip, k, an], [th + 0.06, th, th * 0.8])
    # Fuß: Paddel mit Zehenstrahlen, Sohle nach innen
    d = Vector((-1, 0, -0.15)).normalized()
    size = 0.17 + 0.07 * l
    sole = an + d * size * 0.6
    f.ellipsoid(sole, (size, size * 0.4, size * 0.7), quat=Vector((1, 0, 0)).rotation_difference(d))
    sep = max(0.0, p['foot'] - 1.0)
    for kk in (-2, -1, 0, 1, 2):
        b = sole + d * size * 0.7 + Vector((0, 0, kk * size * 0.28))
        f.chain([b, b + d * size * (0.2 + 0.35 * sep)], [size * 0.16, size * 0.13], steps=1)
    return f


def build_cord(p):
    cu = bpy.data.curves.new('Cord', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = 0.13
    cu.bevel_resolution = 6
    cu.use_fill_caps = True
    sp = cu.splines.new('BEZIER')
    b = cord_base()
    pts = [b + Vector((0.1, 0, 0.05)), b + Vector((-0.6, -0.15, -0.35)), b + Vector((-1.4, -0.2, -0.2)),
           b + Vector((-2.2, 0.0, -0.55)), b + Vector((-3.4, 0.1, -0.3))]
    sp.bezier_points.add(len(pts) - 1)
    for bp, co in zip(sp.bezier_points, pts):
        bp.co = co
        bp.handle_left_type = bp.handle_right_type = 'AUTO'
    obj = bpy.data.objects.new('Cord', cu)
    bpy.context.scene.collection.objects.link(obj)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(obj.evaluated_get(dg))
    mo = bpy.data.objects.new('Cord_m', me)
    bpy.context.scene.collection.objects.link(mo)
    bpy.data.objects.remove(obj)
    return mo


def surface_point(obj, direction, origin=None):
    """Raycast von außen Richtung Kopfmitte -> Punkt auf der Haut."""
    from mathutils.bvhtree import BVHTree
    dg = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(obj.evaluated_get(dg), dg)
    origin = origin or HC
    start = origin + direction.normalized() * 3.0
    hit, n, _, _ = bvh.ray_cast(start, -direction.normalized())
    return hit if hit is not None else origin + direction.normalized()


def spots(p, eye_surf):
    n = (eye_surf - HC).normalized()
    sp = [(eye_surf - n * 0.02, 0.07 + 0.04 * p['eye_size'], 0.15 + 0.06 * p['eye_size'],
           (0.06, 0.02, 0.03), p['eye']),
          (heart_center(p), 0.05, p['heart'] * 1.05, (0.42, 0.04, 0.06), 0.5),
          (liver_center(p), 0.05, p['liver'] * 1.0, (0.33, 0.06, 0.05), 0.42)]
    # Wirbelanlagen (Somiten) entlang des Rückens
    for th in range(70, -135, -11):
        pt = arc(th, r=R + 0.26 * p['trunk'] * TRUNK) + Vector((0, -0.16, 0))
        sp.append((pt, 0.02, 0.08, (0.38, 0.08, 0.09), 0.3))
    return sp


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    p = week_params(args.week)
    set_shape(p)
    print('WOCHE', args.week, {k: round(v, 3) if isinstance(v, float) else v for k, v in p.items()})
    parts = [bake(build_body(p))]
    for side in (-1, 1):
        for fam in (build_arm(side, p), build_leg(side, p)):
            if fam is not None:
                parts.append(bake(fam))
    body = union(parts, voxel=0.018)
    cord = build_cord(p)
    center, size = look.bbox_world([body])
    cam = look.setup_camera(center, size, fill=1.5)
    if args.closeup:
        cam.location = HC + FACE * 0.5 + Vector((0, -7.5, -0.2))
    if args.preview:
        look.setup_preview(args.out, args.percent)
    else:
        eye_surf = surface_point(body, eye_point() - HC)
        print('AUGE', eye_surf)
        skin = look.skin_material('EmbryoSkin', base=tuple(p['skin']), sss_scale=p['sss'], unit=1.0,
                                  veins=p['veins'], spots=spots(p, eye_surf), roughness=0.4)
        body.data.materials.append(skin)
        cord.data.materials.append(look.skin_material('Cord', base=(0.85, 0.36, 0.3), sss_scale=0.12,
                                                      unit=1.0, veins=0.0))
        sub = body.modifiers.new('subsurf', 'SUBSURF')
        sub.levels, sub.render_levels = 0, 1
        look.setup_world()
        look.setup_lights(center, size.z / 4.0, key=3.0, fill=5.0)
        look.setup_render(args.out, args.percent, args.samples, cam, eye_point(), fstop=0.7 / size.z)
    if args.blend:
        bpy.ops.wm.save_as_mainfile(filepath=args.blend)
    bpy.ops.render.render(write_still=True)


main()
