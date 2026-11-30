"""
SSW 1–4: Eizelle, Befruchtung, Morula, Blastozyste – im gleichen Bild-Look wie die Embryo-/Fötus-Renders.

Aufruf:
  /Applications/Blender.app/Contents/MacOS/Blender -b --python scripts/fetus-render/early.py -- \
      --week 3 --out /pfad/render.png [--percent 50] [--samples 160]

SSW 1: Eizelle (Oozyte) mit Zona pellucida und Corona radiata
SSW 2: Eizelle beim Eisprung, Spermien kommen an
SSW 3: Morula (Zellbeere) in der Zona
SSW 4: Blastozyste – Hohlkugel mit innerem Zellhaufen, schlüpft aus der Zona
"""
import argparse
import math
import os
import random
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import look  # noqa: E402


def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument('--out', required=True)
    p.add_argument('--week', type=int, required=True)
    p.add_argument('--percent', type=int, default=50)
    p.add_argument('--samples', type=int, default=160)
    p.add_argument('--blend', default=None)
    p.add_argument('--world-blend', default=None, help='Welt (Hintergrund) aus dieser .blend übernehmen')
    p.add_argument('--world-name', default='Dunkler Makro-Hintergrund')
    p.add_argument('--width', type=int, default=920)
    p.add_argument('--height', type=int, default=2000)
    return p.parse_args(argv)


# ---------------------------------------------------------------- Materialien

def cell_material(name, base, sss=0.25, rough=0.35, spots=()):
    m = look.skin_material(name, base=base, sss_scale=sss, unit=1.0, veins=0.0, spots=spots, roughness=rough)
    bsdf = m.node_tree.nodes['Principled BSDF']
    # feinkörniges Zytoplasma
    bump = [n for n in m.node_tree.nodes if n.type == 'BUMP'][0]
    bump.inputs['Strength'].default_value = 0.12
    noise = [n for n in m.node_tree.nodes if n.type == 'TEX_NOISE' and n.inputs['Scale'].default_value > 30][0]
    noise.inputs['Scale'].default_value = 26.0
    bsdf.inputs['Coat Weight'].default_value = 0.0
    return m


def shadow_transparent(m):
    """Schattenstrahlen gehen ungehindert durch (sonst bleibt das Innere von Glashüllen dunkel)."""
    nt = m.node_tree
    out = [n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'][0]
    bsdf = nt.nodes['Principled BSDF']
    lp = nt.nodes.new('ShaderNodeLightPath')
    tr = nt.nodes.new('ShaderNodeBsdfTransparent')
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(lp.outputs['Is Shadow Ray'], mix.inputs['Fac'])
    nt.links.new(bsdf.outputs['BSDF'], mix.inputs[1])
    nt.links.new(tr.outputs['BSDF'], mix.inputs[2])
    nt.links.new(mix.outputs['Shader'], out.inputs['Surface'])
    return m


def zona_material():
    m = bpy.data.materials.new('Zona')
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (1.0, 0.95, 0.92, 1)
    b.inputs['Transmission Weight'].default_value = 1.0
    b.inputs['Roughness'].default_value = 0.06
    b.inputs['IOR'].default_value = 1.012
    b.inputs['Alpha'].default_value = 1.0
    # leichte Trübung, damit die Hülle sichtbar bleibt
    b.inputs['Subsurface Weight'].default_value = 0.0
    b.inputs['Coat Weight'].default_value = 0.5
    b.inputs['Coat Roughness'].default_value = 0.15
    return shadow_transparent(m)


# ---------------------------------------------------------------- Geometrie

def sphere(name, loc, r, mat, scale=(1, 1, 1), seg=48):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, radius=r, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    bpy.ops.object.shade_smooth()
    o.data.materials.append(mat)
    return o


def shell(name, r_out, thickness, mat):
    o = sphere(name, (0, 0, 0), r_out, mat, seg=64)
    mod = o.modifiers.new('solid', 'SOLIDIFY')
    mod.thickness = thickness
    mod.offset = -1
    return o


def fib(n, i):
    """Gleichmäßige Punkte auf der Einheitskugel."""
    y = 1 - 2 * (i + 0.5) / n
    r = math.sqrt(1 - y * y)
    phi = i * math.pi * (3 - math.sqrt(5))
    return Vector((math.cos(phi) * r, y, math.sin(phi) * r))


def corona(mat, n=900, r0=1.2, spread=0.4, seed=3):
    rnd = random.Random(seed)
    objs = []
    for i in range(n):
        d = fib(n, i)
        d = (d + Vector((rnd.uniform(-.08, .08), rnd.uniform(-.08, .08), rnd.uniform(-.08, .08)))).normalized()
        r = r0 + rnd.random() ** 2.2 * spread
        s = rnd.uniform(0.035, 0.06)
        o = sphere('cor', d * r, s, mat, scale=(1, 1, rnd.uniform(0.55, 0.9)), seg=12)
        o.rotation_euler = (rnd.random() * 6, rnd.random() * 6, rnd.random() * 6)
        objs.append(o)
    return objs


def sperm(mat, start, toward, length=1.1, seed=0):
    rnd = random.Random(seed)
    d = (Vector(toward) - Vector(start)).normalized()
    head = sphere('sp_head', start, 0.085, mat, scale=(1, 1, 1), seg=16)
    head.rotation_euler = Vector((0, 0, 1)).rotation_difference(d).to_euler()
    head.scale = (0.75, 0.55, 1.35)
    cu = bpy.data.curves.new('tail', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = 0.014
    cu.bevel_resolution = 3
    sp = cu.splines.new('BEZIER')
    side = d.cross(Vector((0, 0, 1))).normalized()
    if side.length < 0.1:
        side = Vector((1, 0, 0))
    n = 6
    sp.bezier_points.add(n - 1)
    for i, bp in enumerate(sp.bezier_points):
        t = i / (n - 1)
        bp.co = Vector(start) - d * (0.05 + t * length) + side * math.sin(t * 6 + rnd.random() * 3) * 0.06 * t
        bp.handle_left_type = bp.handle_right_type = 'AUTO'
    o = bpy.data.objects.new('sp_tail', cu)
    bpy.context.scene.collection.objects.link(o)
    cu.materials.append(mat)
    return [head, o]


def build_oocyte(week):
    cyto = cell_material('Cyto', (0.86, 0.58, 0.46), sss=0.3,
                         spots=[(Vector((-0.25, -0.55, 0.2)), 0.08, 0.3, (0.6, 0.32, 0.28), 0.5)])
    objs = [sphere('Oocyte', (0, 0, 0), 0.92, cyto, seg=96)]
    objs.append(sphere('PolarBody', (0.62, -0.35, 0.62), 0.12, cyto, seg=32))
    objs.append(shell('Zona', 1.16, 0.12, zona_material()))
    cor = cell_material('Corona', (0.9, 0.66, 0.54), sss=0.12)
    objs += corona(cor, n=1100 if week == 1 else 750, spread=0.5 if week == 1 else 0.32)
    if week == 2:
        spm = cell_material('Sperm', (0.92, 0.8, 0.72), sss=0.05)
        for i, (st, tw) in enumerate((((-1.35, -1.0, 0.55), (0, 0, 0)), ((-1.42, -0.9, -0.3), (0, 0, 0)),
                                      ((-1.0, -1.1, 1.05), (0, 0, 0.3)), ((1.3, -1.0, -0.85), (0, 0, 0)),
                                      ((-0.25, -1.1, -1.4), (0, 0, 0)), ((1.15, -1.1, 0.95), (0, 0, 0)))):
            st = Vector(st)
            objs += sperm(spm, st, tw, length=1.2, seed=i)
    return objs


def build_morula():
    rnd = random.Random(7)
    cellm = cell_material('Blastomere', (0.94, 0.6, 0.47), sss=0.22)
    objs = []
    n = 14
    for i in range(n):
        d = fib(n, i)
        objs.append(sphere('cell', d * 0.5, rnd.uniform(0.36, 0.4), cellm, seg=48))
    for d in (Vector((0.15, 0.1, 0.1)), Vector((-0.15, -0.1, -0.1))):
        objs.append(sphere('cell', d, 0.34, cellm, seg=48))
    objs.append(shell('Zona', 1.16, 0.12, zona_material()))
    return objs


def trophoblast_material():
    """Dünne, klare Zellwand mit sichtbaren Zellgrenzen (Voronoi)."""
    m = bpy.data.materials.new('Trophoblast')
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Transmission Weight'].default_value = 0.88
    b.inputs['Roughness'].default_value = 0.18
    b.inputs['IOR'].default_value = 1.03
    b.inputs['Coat Weight'].default_value = 0.3
    tc = nt.nodes.new('ShaderNodeTexCoord')
    vor = nt.nodes.new('ShaderNodeTexVoronoi')
    vor.feature = 'DISTANCE_TO_EDGE'
    vor.inputs['Scale'].default_value = 5.5
    nt.links.new(tc.outputs['Object'], vor.inputs['Vector'])
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = 0.0
    mr.inputs['From Max'].default_value = 0.06
    nt.links.new(vor.outputs['Distance'], mr.inputs['Value'])
    ramp = nt.nodes.new('ShaderNodeMix')
    ramp.data_type = 'RGBA'
    ramp.inputs['A'].default_value = (0.86, 0.5, 0.4, 1)      # Zellgrenze
    ramp.inputs['B'].default_value = (1.0, 0.88, 0.8, 1)      # Zellkörper
    nt.links.new(mr.outputs['Result'], ramp.inputs['Factor'])
    nt.links.new(ramp.outputs['Result'], b.inputs['Base Color'])
    # Zellgrenzen etwas weniger durchsichtig
    tr = nt.nodes.new('ShaderNodeMapRange')
    tr.inputs['To Min'].default_value = 0.45
    tr.inputs['To Max'].default_value = 0.92
    nt.links.new(mr.outputs['Result'], tr.inputs['Value'])
    nt.links.new(tr.outputs['Result'], b.inputs['Transmission Weight'])
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.35
    bump.inputs['Distance'].default_value = 0.03
    nt.links.new(mr.outputs['Result'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    return shadow_transparent(m)


def build_blastocyst():
    rnd = random.Random(11)
    icm = cell_material('ICM', (0.84, 0.36, 0.27), sss=0.1)
    objs = [shell('Trophoblast', 1.02, 0.06, trophoblast_material())]
    # innerer Zellhaufen (Embryoblast), innen an der Wand oben links, Richtung Kamera
    c = Vector((-0.42, -0.5, 0.42))
    c = c.normalized() * 0.74
    for i in range(34):
        d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))).normalized()
        objs.append(sphere('icm', c + d * rnd.uniform(0.0, 0.24), rnd.uniform(0.12, 0.16), icm, seg=24))
    # Zona reißt auf: nur noch Fragment (Schlüpfen)
    z = shell('Zona', 1.3, 0.09, zona_material())
    cut = z.modifiers.new('cut', 'BOOLEAN')
    bpy.ops.mesh.primitive_cube_add(size=2.0, location=(1.2, 0, -0.9))
    cube = bpy.context.active_object
    cube.rotation_euler = (0.3, 0.6, 0.2)
    cube.hide_render = True
    cube.display_type = 'WIRE'
    cut.object = cube
    cut.operation = 'DIFFERENCE'
    objs.append(z)
    return objs


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if args.week <= 2:
        objs = build_oocyte(args.week)
    elif args.week == 3:
        objs = build_morula()
    else:
        objs = build_blastocyst()
    # Kamera fest auf die Kugel (r ~1.3) ausrichten
    center = Vector((0, 0, 0))
    size = Vector((2.9, 2.9, 2.9))
    cam = look.setup_camera(center, size, fill=1.2 if args.week > 2 else 1.0)
    look.setup_lights(center, 1.0, key=2.5, fill=4.0)
    look.setup_render(args.out, args.percent, args.samples, cam, Vector((0, -1.0, 0)), fstop=0.35)
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = args.width, args.height
    if args.world_blend:
        # Einheitlicher Look mit den Codex-Szenen: deren dunkle Welt, kein Schleier/Bloom
        with bpy.data.libraries.load(args.world_blend, link=False) as (src, dst):
            dst.worlds = [args.world_name]
        sc.world = dst.worlds[0]
        sc.compositing_node_group = None
        sc.view_settings.look = 'AgX - Medium High Contrast'
        sc.view_settings.exposure = 0.11
    else:
        look.setup_world()
    if args.blend:
        bpy.ops.wm.save_as_mainfile(filepath=args.blend)
    bpy.ops.render.render(write_still=True)


main()
