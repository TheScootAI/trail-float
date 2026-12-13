"""Bake a full turn of alpine relief with Blender's ridged terrain noise.

Run from repo root with blender -b --factory-startup --python tools/ranges.py.
R = diffuse relief, G = snow, B = distance into the range, A = silhouette.
Project the height field front to back into a strip. The game colours it at
runtime so both times of day share the same peaks, snowline and download.
"""
import math
from pathlib import Path
import bpy
from mathutils import noise
import numpy as np

W, H = 4096, 192
steps = 240
az = np.arange(W) * (2 * math.pi / W)
cs, sn = np.cos(az), np.sin(az)
strip = np.zeros((H, W, 4), np.float32)
horizon = np.zeros(W, dtype=int)
prev = np.zeros(W)
cols = np.arange(W)
noise.seed_set(47)

for j in range(steps):
    t = j / (steps - 1)
    # A circular path around the noise field closes the seam at north.
    r = 3.6 + 1.8 * t
    ridge = np.array([noise.ridged_multi_fractal((x, y, 2.6), .91, 2.13, 7, 1, 2)
                      for x, y in zip(cs * r, sn * r)])
    envelope = np.sin(t * np.pi * .5) ** .75
    mass = .77 + .16 * np.cos(az * 5 + 1.6) + .07 * np.sin(az * 13 + 4 * t)
    h = envelope * (24 + ridge * 81) * mass
    # Gradient of the slope in cylindrical coordinates. The low ridges are
    # in front. Draw only newly visible faces of each successive ridge.
    dx = (np.roll(h, -1) - np.roll(h, 1)) * .5
    dy = (h - prev) * .83
    nz = 1 / np.sqrt(1 + dx * dx + dy * dy)
    light = np.clip((.59 - dx * np.sin(az - .48) * .79 + dy * np.cos(az - .48) * .32) * nz, 0, 1)
    snow = np.clip((h + 30 * nz - 111 - 9 * np.cos(az * 7)) / 12, 0, 1)
    top = np.minimum(H, np.rint(h).astype(int))
    for k in range(max(0, (top - horizon).max())):
        i = cols[horizon + k < top]
        strip[horizon[i] + k, i] = np.stack((light[i], snow[i], np.full(len(i), t), np.ones(len(i))), axis=1)
    horizon = np.maximum(horizon, top)
    prev = h

# Non-colour data. Store straight alpha and preserve numeric channel values.
img = bpy.data.images.new("Alpine relief", width=W, height=H, alpha=True, is_data=True)
img.alpha_mode = 'CHANNEL_PACKED'
img.pixels.foreach_set(strip.ravel())
img.filepath_raw = str(Path(__file__).resolve().parents[1] / "public/assets/ranges.webp")
img.file_format = 'WEBP'
img.save()
print(img.filepath_raw, horizon.min(), horizon.max())
