"""
Gemeinsamer Bild-Look (Haut, Hintergrund, Licht, Kamera, Bloom/Schleier) für Embryo- und Fötus-Renders.

Konvention hier: Kamera bei -Y blickt nach +Y, Gesicht im Bild links = -X, Z oben.
`unit` = typische Kopfgröße in Szeneneinheiten; Material-Maßstäbe skalieren damit.
"""
import math
import os

import bpy
from mathutils import Vector

BG_STRENGTH = float(os.environ.get('FETUS_BG', '3.0'))
HAZE = float(os.environ.get('FETUS_HAZE', '0.2'))


# ---------------------------------------------------------------- Haut

def _dist_mask(nt, coord_out, point, r_in, r_out):
    """Weiche Maske 1 innerhalb r_in, 0 ab r_out um einen Punkt (Objektkoordinaten)."""
    vd = nt.nodes.new('ShaderNodeVectorMath')
    vd.operation = 'DISTANCE'
    vd.inputs[1].default_value = tuple(point)
    nt.links.new(coord_out, vd.inputs[0])
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = r_in
    mr.inputs['From Max'].default_value = r_out
    mr.inputs['To Min'].default_value = 1.0
    mr.inputs['To Max'].default_value = 0.0
    nt.links.new(vd.outputs['Value'], mr.inputs['Value'])
    return mr.outputs['Result']


def skin_material(name='Skin', base=(0.6, 0.19, 0.12), sss_scale=0.06, unit=1.0, veins=0.16,
                  spots=(), roughness=0.46):
    """
    spots: [(punkt, r_in, r_out, farbe, stärke)] – dunkle Bereiche, die durch die Haut schimmern
           (Augenpigment, Herz, Leber, Wirbelsäule).
    sss_scale/veins sind relativ zu `unit`.
    """
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Subsurface Weight'].default_value = 1.0
    bsdf.inputs['Subsurface Radius'].default_value = (1.0, 0.26, 0.11)
    bsdf.inputs['Subsurface Scale'].default_value = sss_scale * unit
    bsdf.inputs['Coat Weight'].default_value = 0.1
    bsdf.inputs['Coat Roughness'].default_value = 0.25
    tc = nt.nodes.new('ShaderNodeTexCoord')
    obj = tc.outputs['Object']
    vary = nt.nodes.new('ShaderNodeTexNoise')
    vary.inputs['Scale'].default_value = 1.7 / unit
    nt.links.new(obj, vary.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (base[0] * 0.92, base[1] * 0.8, base[2] * 0.8, 1)
    ramp.color_ramp.elements[1].color = (min(base[0] * 1.08, 1), base[1] * 1.15, base[2] * 1.1, 1)
    nt.links.new(vary.outputs['Fac'], ramp.inputs['Fac'])
    color = ramp.outputs['Color']
    if veins > 0:
        vn = nt.nodes.new('ShaderNodeTexNoise')
        vn.inputs['Scale'].default_value = 0.67 / unit
        vn.inputs['Detail'].default_value = 3.0
        vn.inputs['Roughness'].default_value = 0.55
        nt.links.new(obj, vn.inputs['Vector'])
        sub = nt.nodes.new('ShaderNodeMath')
        sub.operation = 'SUBTRACT'
        sub.inputs[1].default_value = 0.5
        nt.links.new(vn.outputs['Fac'], sub.inputs[0])
        ab = nt.nodes.new('ShaderNodeMath')
        ab.operation = 'ABSOLUTE'
        nt.links.new(sub.outputs['Value'], ab.inputs[0])
        vr = nt.nodes.new('ShaderNodeMapRange')
        vr.inputs['From Min'].default_value = 0.0
        vr.inputs['From Max'].default_value = 0.012
        vr.inputs['To Min'].default_value = veins
        vr.inputs['To Max'].default_value = 0.0
        nt.links.new(ab.outputs['Value'], vr.inputs['Value'])
        mv = nt.nodes.new('ShaderNodeMix')
        mv.data_type = 'RGBA'
        mv.inputs['B'].default_value = (0.5, 0.12, 0.16, 1)
        nt.links.new(vr.outputs['Result'], mv.inputs['Factor'])
        nt.links.new(color, mv.inputs['A'])
        color = mv.outputs['Result']
    sss_w = None
    for point, r_in, r_out, col, strength in spots:
        mask = _dist_mask(nt, obj, point, r_in, r_out)
        mul = nt.nodes.new('ShaderNodeMath')
        mul.operation = 'MULTIPLY'
        mul.inputs[1].default_value = strength
        nt.links.new(mask, mul.inputs[0])
        mx = nt.nodes.new('ShaderNodeMix')
        mx.data_type = 'RGBA'
        mx.inputs['B'].default_value = (*col, 1)
        nt.links.new(mul.outputs['Value'], mx.inputs['Factor'])
        nt.links.new(color, mx.inputs['A'])
        color = mx.outputs['Result']
    nt.links.new(color, bsdf.inputs['Base Color'])
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 40.0 / unit
    noise.inputs['Detail'].default_value = 6.0
    nt.links.new(obj, noise.inputs['Vector'])
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.05
    bump.inputs['Distance'].default_value = 0.015 * unit
    nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return m


# ---------------------------------------------------------------- Welt / Licht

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


def setup_lights(center, k, key=1.0, fill=1.0):
    """Gegenlicht-Aufbau (identisch zum Fötus-Render), Szenengröße k (Höhe/4)."""
    def p(x, y, z):
        return center + Vector((x, y, z)) * k
    e = k * k
    warm = (1.0, 0.8, 0.64)
    area_light('Key', p(-6.0, -5.0, 5.5), center, 330 * e * key, 3.5 * k, warm)
    area_light('Rim', p(4.0, 3.5, 3.0), center, 6500 * e, 4.5 * k, (1.0, 0.72, 0.52))
    area_light('Back', p(-3.0, 5.0, 2.5), center, 6500 * e, 4.0 * k, (1.0, 0.6, 0.42))
    area_light('Fill', p(3.0, -7.0, -2.5), center, 25 * e * fill, 6.0 * k, warm)


# ---------------------------------------------------------------- Kamera / Render

def bbox_world(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    pts = []
    for o in objs:
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        pts += [ev.matrix_world @ v.co for v in me.vertices]
        ev.to_mesh_clear()
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return (lo + hi) / 2, hi - lo


def setup_camera(center, size, fill=1.45):
    sc = bpy.context.scene
    cam = bpy.data.cameras.new('Cam')
    cam.lens = 50
    co = bpy.data.objects.new('Cam', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    h = max(size.z, size.x * 2.17) * fill
    dist = h / (2 * 18 / 50)
    co.location = center + Vector((0, -dist, 0))
    co.rotation_euler = (math.radians(90), 0, 0)
    return co


def setup_render(out, percent, samples, cam_obj, focus_point, fstop):
    sc = bpy.context.scene
    cam = cam_obj.data
    cam.dof.use_dof = True
    cam.dof.aperture_fstop = fstop
    cam.dof.focus_distance = (cam_obj.location - Vector(focus_point)).length
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 920, 2000
    sc.render.resolution_percentage = percent
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Punchy'
    sc.view_settings.exposure = 0.05
    sc.render.filepath = out
    setup_post(sc)


def setup_post(sc):
    """Bloom an hellen Kanten + weicher Schleier (MIX; SCREEN macht bei HDR Farbfehler)."""
    tree = bpy.data.node_groups.new('Post', 'CompositorNodeTree')
    sc.compositing_node_group = tree
    rl = tree.nodes.new('CompositorNodeRLayers')
    glare = tree.nodes.new('CompositorNodeGlare')
    out = tree.nodes.new('NodeGroupOutput')
    tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    glare.inputs['Type'].default_value = 'Bloom'
    glare.inputs['Quality'].default_value = 'High'
    for key, val in (('Threshold', 0.7), ('Strength', 0.3), ('Size', 0.55), ('Smoothness', 0.5)):
        glare.inputs[key].default_value = val
    tree.links.new(rl.outputs['Image'], glare.inputs['Image'])
    blur = tree.nodes.new('CompositorNodeBlur')
    blur.inputs['Size'].default_value = (28, 28)
    tree.links.new(glare.outputs['Image'], blur.inputs['Image'])
    mix = tree.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MIX'
    mix.inputs['Factor'].default_value = HAZE
    tree.links.new(glare.outputs['Image'], mix.inputs['A'])
    tree.links.new(blur.outputs['Image'], mix.inputs['B'])
    tree.links.new(mix.outputs['Result'], out.inputs[0])


def setup_preview(out, percent):
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'STUDIO'
    sc.display.shading.color_type = 'SINGLE'
    sc.display.shading.single_color = (0.9, 0.55, 0.45)
    sc.display.shading.show_cavity = True
    sc.render.resolution_x, sc.render.resolution_y = 920, 2000
    sc.render.resolution_percentage = percent
    sc.render.filepath = out
