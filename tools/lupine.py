"""From the repo root: blender -b --factory-startup --python tools/lupine.py

One instanced clump of lupines, in metres. Paint the leaves and petals on
the Blender mesh, then pack its triangles like the other Trail Float props.
"""
import base64
import json
import math
import struct
from pathlib import Path

import bpy
from mathutils import Vector

verts, faces, colors = [], [], []
up = Vector((0, 0, 1))


def unit(a):
    return Vector((math.cos(a), math.sin(a), 0))


def vertex(p, color):
    verts.append(p)
    colors.append(color)
    return len(verts) - 1


def stalk(base, direction, height, phase):
    def axis(t):
        return base + height * (t * up + (1.6 * t - 0.6 * t * t) * direction)

    for i, t in enumerate((0, .5, 1)):
        ring = [vertex(axis(t) + unit(j * math.tau / 3) * (.006 - .003 * t),
                       (.045 + .14 * t, .13 + .22 * t, .035)) for j in range(3)]
        if i:
            for j in range(3):
                faces.append((prev[j-1], prev[j], ring[j], ring[j-1]))
        prev = ring

    # Palmate fans of folded leaflets. Darker near the stem and the soil.
    for i in range(6):
        angle = phase + i * 2.4
        p = axis(.12 + .065 * i)
        hub = p + .09 * unit(angle) + .04 * up
        tang = unit(angle + math.pi / 2)
        root = vertex(hub, (.06, .16, .04))
        faces.append((vertex(p - tang * .004, (.02, .08, .02)),
                      vertex(p + tang * .004, (.02, .08, .02)), root))
        for j in range(5):
            a = angle + (j - 2) * .72
            v = (unit(a) + up * (.08 * i - .19)) * (.135 - .01 * i)
            w = unit(a + math.pi / 2) * .018
            mid = hub + v * .56
            tip = vertex(hub + v, (.14, .37, .072))
            ridge = vertex(mid + up * .011, (.104, .29, .07))
            left = vertex(mid + w, (.05, .18, .046))
            right = vertex(mid - w, (.035, .14, .03))
            faces.extend([(root, right, ridge), (right, tip, ridge),
                          (tip, left, ridge), (left, root, ridge)])

    # Violet whorls taper to pale buds. A pale flag above two folded wings.
    for i in range(32):
        t = i / 31
        a = phase + 2.4 * i
        p = axis(.54 + .46 * t)
        size = (.052 - .032 * t * t) * height / .76
        out = unit(a) * size
        side = unit(a + math.pi / 2) * size * .42
        lift = up * size
        violet = (.24 + .34 * t, .09 + .26 * t, .76 + .23 * t)
        foot = vertex(p, (.076, .019, .22))
        left = vertex(p + out * .74 + side, violet)
        right = vertex(p + out * .74 - side, violet)
        keel = vertex(p + out - lift * .18, (.17, .044, .55))
        flag = vertex(p + out * .61 + lift * .69, (.83, .73, 1))
        faces.extend([(foot, right, keel), (foot, keel, left),
                      (left, keel, flag), (keel, right, flag)])


stalk(Vector((0, 0, -.04)), unit(.25) * .13, .82, .3)
stalk(Vector((-.07, .04, -.04)), unit(2.9) * .16, .61, 2)
mesh = bpy.data.meshes.new("Lupinus")
mesh.from_pydata(verts, [], faces)
mesh.update()
paint = mesh.color_attributes.new(name="Petals", type="FLOAT_COLOR", domain="POINT")
for item, color in zip(paint.data, colors):
    item.color = (*color, 1)
plant = bpy.data.objects.new("Trail lupines", mesh)
bpy.context.scene.collection.objects.link(plant)
mesh.calc_loop_triangles()


def pack(fmt, values):
    items = list(values)
    return base64.b64encode(struct.pack(f"<{len(items)}{fmt}", *items)).decode()


def y_up(v):
    return (v.x, v.z, -v.y)


data = {
    "position": pack("h", (round(c * 32767) for v in mesh.vertices for c in y_up(v.co))),
    "normal": pack("b", (round(c * 127) for v in mesh.vertices for c in y_up(v.normal))),
    "color": pack("B", (round(c * 255) for v in paint.data for c in v.color[:3])),
    "index": pack("H", (i for tri in mesh.loop_triangles for i in tri.vertices)),
}
dest = Path(__file__).resolve().parents[1] / "public/assets/props/lupine.json"
dest.write_text(json.dumps(data) + "\n")
print(dest, len(mesh.loop_triangles), "triangles")
