"""Bake the meadow's sward for the ground (LOOK2; docs/features/clear-light.md "Second look pass").

    blender -b --factory-startup -P tools/meadow_ground.py -- <scratch dir>
    python3 tools/meadow_ground.py pack <scratch dir> public/assets/ground

A square of grass seen from straight above, that repeats: clumps of bent blades over dark thatch, in the colours of the grass
cards that stand on it (groundcover.js grassTint). First Blender (Cycles, CPU) renders three pictures, then the second line packs
them like tools/pack_ground.py's: meadow_col.webp (rgb: the blades' own colour under an even sky, so the gaps are dark; alpha:
height) and meadow_nrm.webp (normal x, y; roughness), with lite/ copies at 512 px for Low and Medium.
"""
import math
import random
import sys
from pathlib import Path

TILE = 2.4  # m as modelled; the ground repeats it every 3.3 (terrain.js GROUND_LAYERS): blades finer than a pixel turn to mush
PX = 1024
CLUMPS = 460
BLADES = (34, 62)


def render(out):
    import bpy

    random.seed(11)
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    verts, faces, cols = [], [], []

    def blade(x, y, yaw, length, lift, width, col):
        """One bent blade: up from (x, y), over and down toward its tip. col(t): its colour, root to tip."""
        n = 5
        base = len(verts)
        cx, cy = math.cos(yaw), math.sin(yaw)
        bend = random.uniform(-0.9, 0.9)
        for i in range(n + 1):
            t = i / n
            run = length * (0.12 * t + 0.88 * t * t)
            z = lift * math.sin(min(1.0, t * 1.15) * math.pi * 0.62)
            a = yaw + bend * t
            px, py = x + math.cos(a) * run, y + math.sin(a) * run
            w = width * 0.5 * (1 - t ** 2.2) + 0.0006
            tilt = random.uniform(-0.3, 0.3) * w
            verts.append((px - cy * w, py + cx * w, z - tilt))
            verts.append((px + cy * w, py - cx * w, z + tilt))
            c = col(t)
            cols.append(c)
            cols.append(c)
        for i in range(n):
            a = base + i * 2
            faces.append((a, a + 1, a + 3, a + 2))

    def mix(a, b, k):
        return tuple(p + (q - p) * k for p, q in zip(a, b))

    root, green, tip, straw = (0.052, 0.05, 0.024), (0.12, 0.135, 0.055), (0.27, 0.262, 0.125), (0.46, 0.365, 0.19)
    # clumps on a jittered lattice (even cover, no bald holes), each leaning its own way
    side = round(math.sqrt(CLUMPS))
    for j in range(side):
        for i in range(side):
            x = (i + random.uniform(0.0, 1.0)) / side * TILE
            y = (j + random.uniform(0.0, 1.0)) / side * TILE
            size = random.uniform(0.6, 1.25)
            hue = random.random()
            lean = random.uniform(0, 2 * math.pi)
            shade = random.uniform(0.78, 1.18)
            body = mix(green, (0.19, 0.17, 0.075), hue * 0.8)
            for _ in range(random.randint(*BLADES)):
                a = random.uniform(0, 2 * math.pi)
                yaw = a if random.random() < 0.3 else lean + random.gauss(0, 0.75)
                r = random.uniform(0, 0.09) * size
                length = random.uniform(0.06, 0.17) * size
                lift = random.uniform(0.03, 0.12) * size
                dry = random.random() < 0.05 + 0.4 * hue * hue
                k = shade * random.uniform(0.75, 1.25)
                b2, t2 = (mix(body, straw, 0.6), straw) if dry else (body, mix(tip, body, random.uniform(0, 0.7)))

                def col(t, b2=b2, t2=t2, k=k):
                    c = mix(root, b2, min(1, t * 2.6)) if t < 0.4 else mix(b2, t2, (t - 0.4) / 0.6)
                    return (c[0] * k, c[1] * k, c[2] * k, 1)

                bx, by = x + math.cos(a) * r, y + math.sin(a) * r
                w = random.uniform(0.006, 0.011)
                st = random.getstate()
                for ox in (-TILE, 0, TILE):
                    for oy in (-TILE, 0, TILE):
                        if -0.35 < bx + ox < TILE + 0.35 and -0.35 < by + oy < TILE + 0.35:
                            random.setstate(st)  # (the same blade on both sides of the seam)
                            blade(bx + ox, by + oy, yaw, length, lift, w, col)
    m = bpy.data.meshes.new('sward')
    m.from_pydata(verts, [], faces)
    a = m.color_attributes.new('c', 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', [v for c in cols for v in c])
    sward = bpy.data.objects.new('sward', m)
    bpy.context.collection.objects.link(sward)
    bpy.ops.mesh.primitive_plane_add(size=TILE * 3, location=(TILE / 2, TILE / 2, 0))
    floor = bpy.context.object

    def material(name, build):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()
        o = nt.nodes.new('ShaderNodeOutputMaterial')
        nt.links.new(build(nt), o.inputs['Surface'])
        return mat

    def diffuse(nt):
        d = nt.nodes.new('ShaderNodeBsdfDiffuse')
        c = nt.nodes.new('ShaderNodeVertexColor')
        c.layer_name = 'c'
        nt.links.new(c.outputs['Color'], d.inputs['Color'])
        return d.outputs[0]

    def soil(nt):
        d = nt.nodes.new('ShaderNodeBsdfDiffuse')
        d.inputs['Color'].default_value = (0.03, 0.026, 0.012, 1)
        return d.outputs[0]

    def glow(source):
        def build(nt):
            e = nt.nodes.new('ShaderNodeEmission')
            nt.links.new(source(nt), e.inputs['Color'])
            return e.outputs[0]
        return build

    def scaled(nt, out, mul, add):
        v = nt.nodes.new('ShaderNodeVectorMath')
        v.operation = 'MULTIPLY_ADD'
        nt.links.new(out, v.inputs[0])
        v.inputs[1].default_value = mul
        v.inputs[2].default_value = add
        return v.outputs[0]

    normal = glow(lambda nt: scaled(nt, nt.nodes.new('ShaderNodeNewGeometry').outputs['Normal'], (0.5, 0.5, 0.5), (0.5, 0.5, 0.5)))

    def height_build(nt):
        g = nt.nodes.new('ShaderNodeNewGeometry')
        s = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(g.outputs['Position'], s.inputs[0])
        k = nt.nodes.new('ShaderNodeMath')
        k.operation = 'MULTIPLY'
        k.inputs[1].default_value = 1 / 0.16
        nt.links.new(s.outputs['Z'], k.inputs[0])
        e = nt.nodes.new('ShaderNodeEmission')
        nt.links.new(k.outputs[0], e.inputs['Strength'])
        return e.outputs[0]

    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 2
    sc.render.resolution_x = sc.render.resolution_y = PX
    sc.view_settings.view_transform = 'Raw'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_depth = '16'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = TILE
    cam.location = (TILE / 2, TILE / 2, 2)
    bpy.context.collection.objects.link(cam)
    sc.camera = cam
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    sc.world = world
    bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (1, 1, 1, 1)
    for name, a, b, samples in (('col', material('c', diffuse), material('s', soil), 64), ('nrm', material('n', normal), None, 16), ('hgt', material('h', height_build), None, 16)):
        bg.inputs['Strength'].default_value = 1 if name == 'col' else 0
        sc.cycles.samples = samples
        sward.data.materials.clear()
        sward.data.materials.append(a)
        floor.data.materials.clear()
        floor.data.materials.append(b or a)
        sc.render.filepath = str(Path(out) / f'{name}.png')
        bpy.ops.render.render(write_still=True)


def pack(src, out):
    import numpy as np
    from PIL import Image

    src, out = Path(src), Path(out)

    def read(name):
        import subprocess
        # (16 bit colour: Pillow has no mode for it)
        raw = subprocess.run(['node', '-e', "require('sharp')(process.argv[1]).removeAlpha().toColourspace('rgb16').raw({depth:'ushort'}).toBuffer().then(b=>process.stdout.write(b))", str(src / f'{name}.png')], capture_output=True, check=True).stdout
        a = np.frombuffer(raw, np.uint16).astype(np.float32) / 65535
        return a.reshape(PX, PX, -1)

    lin = np.clip(read('col'), 0, 1)
    print('mean', lin.mean((0, 1)).round(3))
    srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055)
    h = np.clip(read('hgt')[..., :1], 0, 1)
    n = read('nrm') * 2 - 1
    n *= np.sign(n[..., 2:3] + 1e-6)  # (a blade seen from its back)
    n[..., :2] *= 0.6
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    rough = 0.92 - 0.12 * h[..., 0]
    to8 = lambda a: (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
    col = Image.fromarray(to8(np.concatenate([srgb, h], 2)), 'RGBA')
    nrm = Image.fromarray(to8(np.stack([n[..., 0] * 0.5 + 0.5, n[..., 1] * 0.5 + 0.5, rough], 2)), 'RGB')
    for size, where, q in ((PX, out, 82), (PX // 2, out / 'lite', 78)):
        for im, name in ((col, 'col'), (nrm, 'nrm')):
            f = where / f'meadow_{name}.webp'
            im.resize((size, size), Image.LANCZOS).save(f, quality=q, method=6)
            print(f, f.stat().st_size // 1024, 'KB')


if 'pack' in sys.argv[1:2]:
    pack(sys.argv[2], sys.argv[3])
else:
    render(sys.argv[sys.argv.index('--') + 1])
