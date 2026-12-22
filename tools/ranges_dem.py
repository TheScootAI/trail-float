"""Bake the second look pass's horizon (styles.js LOOK2) from real terrain: public/assets/ranges2.webp.

Run from the repo root (Python with numpy, scipy and pillow):  python3 tools/ranges_dem.py [--cache DIR] [--out FILE] [--width N]

A full turn seen from the floor of the Sawtooth Valley, Idaho (43.98 N, 114.83 W): the snow peaks, bare rock and forested
foothills are the real ones (USGS elevation, from the public Terrain Tiles on AWS), nearly twice as tall. Only what grows or lies
on them is made up: snow where it would stay (high, not too steep, in the gullies), forest below the tree line with single conifers
on the near ridges, bare slides and meadows between.
  R = light (sun and open sky on the slope, cast shadows), G = what it is (0 forest, 0.4 grass and scree, 0.62 rock, 1 snow),
  B = share of haze before it (distance, and the mist lying in the valley), A = coverage (the skyline).
Columns are the game's bearing: u = az / 2pi + 0.5, az = atan(d.x, d.z) (so bearings run the other way round from a compass);
rows are d.y from EMAX (top) to EMIN, below the horizon. The game colours it (src/world/env.js, src/gpu/sky.js), so day and
sunset share one picture.
"""
import argparse, concurrent.futures as cf, math, multiprocessing, os, urllib.request
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

ap = argparse.ArgumentParser()
ap.add_argument('--cache', default='/tmp/ranges-dem')
ap.add_argument('--out', default='public/assets/ranges2.webp')
ap.add_argument('--width', type=int, default=4096)  # (4096: the widest texture every WebGL 2 phone surely takes, and as sharp as the picture)
ap.add_argument('--quality', type=int, default=82)
A = ap.parse_args()

LAT, LON = 43.98, -114.83
Z, R, NEAR = 13, 42000.0, 3400.0  # tile zoom (13.7 m a cell here); the far and near end of what is drawn, m
VE, UP = 1.85, 330.0  # times as tall; the eye over the valley floor, m
EMIN, EMAX = -0.09, 0.215
NORTH = math.radians(215)  # compass bearing of the game's az 0
SUN_AZ, SUN_EL = math.radians(55), math.radians(30)  # the light on the slopes: a little to the side of the game's sun (az 25 to 28), so it rakes them
SS = 3  # supersampling, each way
W = A.width
H = round(W / (2 * math.pi) * (EMAX - EMIN))
rng = np.random.default_rng(47)


def tile(x, y):
    p = f'{A.cache}/{Z}_{x}_{y}.png'
    if not os.path.exists(p):
        url = f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{Z}/{x}/{y}.png'
        for left in range(4, -1, -1):
            try:
                data = urllib.request.urlopen(url, timeout=60).read()
                break
            except OSError:
                if not left:
                    raise
        with open(p, 'wb') as f:
            f.write(data)
    a = np.asarray(Image.open(p).convert('RGB')).astype(np.float32)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768


def terrain():
    n = 2 ** Z * 256
    px, py = (LON + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(LAT))) / math.pi) / 2 * n
    res = 156543.03392 * math.cos(math.radians(LAT)) / 2 ** Z
    r = R / res + 8
    x0, x1, y0, y1 = int((px - r) // 256), int((px + r) // 256), int((py - r) // 256), int((py + r) // 256)
    with cf.ThreadPoolExecutor(24) as ex:
        T = list(ex.map(lambda t: tile(*t), [(x, y) for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)]))
    k = x1 - x0 + 1
    return np.vstack([np.hstack(T[i * k:(i + 1) * k]) for i in range(y1 - y0 + 1)]), px - x0 * 256, py - y0 * 256, res


def shift(a, dx, dy):
    """a sampled dx cells east and dy cells south of each cell (edges repeat)."""
    ys = np.clip(np.arange(a.shape[0]) + dy, 0, a.shape[0] - 1)
    xs = np.clip(np.arange(a.shape[1]) + dx, 0, a.shape[1] - 1)
    return a[ys][:, xs]


def noise(shape, cell):
    """Smooth value noise, about 0 +- 1, `cell` cells across."""
    g = rng.standard_normal((shape[0] // cell + 3, shape[1] // cell + 3)).astype(np.float32)
    y, x = np.meshgrid(np.arange(shape[0], dtype=np.float32) / cell, np.arange(shape[1], dtype=np.float32) / cell, indexing='ij')
    return map_coordinates(g, [y, x], order=1)


def gullies(gx, gy, on, octaves):
    """Height (m), at the cells `on` picks, of ribs and gullies that run down the slope (gx, gy): in each cell of an octave a wave across the slope, from
    its own point, blended with its neighbours'; each finer octave runs down the sides of the one before it."""
    iy, ix = (v.astype(np.float32) for v in np.nonzero(on))
    gx, gy = gaussian_filter(gx, 3)[on], gaussian_filter(gy, 3)[on]
    out = np.zeros_like(gx)
    for cell, tall_m in octaves:
        ox, oy = rng.random((512, 512)).astype(np.float32), rng.random((512, 512)).astype(np.float32)
        n = np.maximum(np.hypot(gx, gy), 0.05)
        wx, wy = -gy / n * 1.25, gx / n * 1.25  # along the contour: waves a cell
        fx, fy = np.floor(ix / cell), np.floor(iy / cell)
        rx, ry = ix / cell - fx, iy / cell - fy
        cx, cy = fx.astype(np.int32), fy.astype(np.int32)
        c, dc, w = (np.zeros_like(out) for _ in range(3))
        for j in (-1, 0, 1):
            for i in (-1, 0, 1):
                kx, ky = (cx + i) % 512, (cy + j) % 512
                qx, qy = rx - i - ox[ky, kx], ry - j - oy[ky, kx]
                e = np.exp(-2.6 * (qx * qx + qy * qy))
                ph = 2 * math.pi * (qx * wx + qy * wy)
                c += e * np.cos(ph)
                dc -= e * np.sin(ph)
                w += e
        c, dc = c / w, dc / w
        out += tall_m * c
        k = tall_m * 2 * math.pi / (cell * RES)
        gx, gy = gx + dc * k * wx, gy + dc * k * wy
    return out


step01 = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
os.makedirs(A.cache, exist_ok=True)
dem, CX, CY, RES = terrain()
floor = float(np.percentile(dem[int(CY) - 60:int(CY) + 60, int(CX) - 60:int(CX) + 60], 20))
print('terrain', dem.shape, 'floor', floor, 'top', dem.max(), 'strip', W, H)

# (the real floor is flat river meadow: low wooded ridges on it, whose crests stand out of the mist when the game looks down into a valley)
flat = 1 - step01(20, 90, gaussian_filter(dem, 6) - floor)
ridge = np.clip(1 - 1.5 * np.abs(noise(dem.shape, 95)) - 0.35 * np.abs(noise(dem.shape, 30)), 0, 1)
dem += flat * (72 * ridge ** 1.5 + 7 * noise(dem.shape, 14) * ridge)
del flat, ridge

# --- what lies on it (true heights and slopes, not the stretched ones)
gy, gx = np.gradient(dem, RES)
slope = np.hypot(gx, gy)
# (the survey is smooth under 60 m or so: gullies and ribs of that size, running down the steep high ground, so a face is broken rock)
crag = step01(0.3, 0.7, gaussian_filter(slope, 3)) * step01(2420, 2720, dem)
on = crag > 0.01
dem[on] += crag[on] * gullies(gx, gy, on, ((21, 30), (10, 14), (5, 7.5), (2.6, 4)))
del crag, on
gy, gx = np.gradient(dem, RES)
slope = np.hypot(gx, gy)
hollow = np.clip((gaussian_filter(dem, 1.6) - dem) / 3.2, -1.2, 1.2) + np.clip((gaussian_filter(dem, 5) - dem) / 12, -1.2, 1.2)  # gullies and bowls over, ribs under 0
patch = sum(noise(dem.shape, c) * w for c, w in ((90, .5), (34, .35), (12, .3), (4, .2)))
north = -np.where(slope > 0.02, -gy / np.maximum(slope, 0.02), 0)  # +1 on a slope that faces north (gy: up toward the south)
snow = step01(-0.25, 0.25, (dem - 2740) / 300 + hollow * 0.5 - np.clip(slope - 0.7, -0.2, 1.2) * 1.0 + north * 0.22 + patch * 0.22)
trees = step01(-0.3, 0.45, (2690 - dem) / 210 - np.clip(slope - 0.62, 0, 1) * 2.2 - np.clip(hollow, 0, 3) * 0.2 + north * 0.35 + patch * 0.5)
trees *= step01(-0.75, -0.1, (dem - floor - 25) / 60 + patch * 0.6)  # meadows on the valley floor
bare = 0.4 + 0.22 * step01(0.3, 0.6, slope + (dem - 2600) / 1500)  # grass and scree, up to rock
what = np.maximum(bare * (1 - trees), 0) * (1 - snow) + snow

del hollow, bare, patch, north, slope

# --- the light on it, as tall as it is drawn
dem_v = dem * VE
gx, gy = gx * VE, gy * VE
nz = 1 / np.sqrt(1 + gx * gx + gy * gy)
B = NORTH - SUN_AZ  # the sun's compass bearing
sx, sy = math.sin(B), -math.cos(B)  # cells east and south toward the sun
direct = np.clip((math.sin(SUN_EL) - (gx * sx + gy * sy) * math.cos(SUN_EL)) * nz, 0, 1)
shade = np.ones_like(dem)
for d in np.geomspace(3, 700, 44):
    up = (shift(dem_v, round(sx * d), round(sy * d)) - dem_v) / (d * RES)
    shade = np.minimum(shade, 1 - step01(math.tan(SUN_EL) - 0.05, math.tan(SUN_EL) + 0.05, up))
sky = np.zeros_like(dem)
for a in range(8):
    top = np.zeros_like(dem)
    c, s = math.cos(a * math.pi / 4), math.sin(a * math.pi / 4)
    for d in np.geomspace(1.5, 160, 9):
        top = np.maximum(top, (shift(dem_v, round(c * d), round(s * d)) - dem_v) / (d * RES))
    sky += (1 - top / np.sqrt(1 + top * top)) / 8
del top
light = (0.86 * direct * shade + 0.34 * (sky - 0.35) / 0.65).astype(np.float32)
del direct, shade, sky, nz, gx, gy
print('lit', light.mean(), 'snow', snow.mean(), 'trees', trees.mean())

# --- single trees: a conifer in every CELL square, where there is forest
CELL = 9.0
K = 1024
jx, jy, tall, tone = (rng.random((K, K)).astype(np.float32) for _ in range(4))


def canopy(x, y, cover):
    """Height of the trees over the ground at x, y (m), and the light on them; `cover` is how much forest there is."""
    best = np.zeros_like(x)
    lit = np.ones_like(x)
    ix, iy = np.floor(x / CELL), np.floor(y / CELL)
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            kx, ky = (ix + ox).astype(np.int64) % K, (iy + oy).astype(np.int64) % K
            dx = x - (ix + ox + 0.15 + 0.7 * jx[ky, kx]) * CELL
            dy = y - (iy + oy + 0.15 + 0.7 * jy[ky, kx]) * CELL
            t = tall[ky, kx]
            top = (12 + 14 * t) * (tone[(ky + 7) % K, kx] < cover * 1.15)
            r = np.hypot(dx, dy)
            h = np.maximum(top * (1 - r / (2.6 + 2.2 * t)), 0) * VE
            on = h > best
            side = (dx * sx + dy * sy) / np.maximum(r, 0.4)
            best = np.where(on, h, best)
            lit = np.where(on, (0.75 + 0.35 * side) * (0.5 + 0.6 * h / (26 * VE)) * (0.8 + 0.4 * tone[ky, kx]) * 1.35, lit)
    return best, lit


def grid(a, x, y):
    return map_coordinates(a, [CY + y / RES, CX + x / RES], order=1, mode='nearest')


eye = floor * VE + UP
dist = np.geomspace(NEAR, R, 5600).astype(np.float32)
rows = EMAX - (np.arange(H * SS) + 0.5) / (H * SS) * (EMAX - EMIN)
tans = rows / np.sqrt(1 - rows * rows)
NEAR_TREES = 14000.0
HAZE, MIST, LOW = 42000, 7500, 1100  # m of level air that let 37% through: the whole sky's, the valley's (gone by the peaks), the valley floor's


def thick(zh, d, scale):
    """The mean of exp(-z / scale) on the way from the eye to a point zh over the floor."""
    a, b = UP / scale, np.maximum(zh, -40) / scale
    e = np.where(np.abs(b - a) < 1e-3, a + 1e-3, b)
    return np.clip((np.exp(-a) - np.exp(-e)) / (e - a), 0, 5) * d


def columns(c0, c1):
    az = ((np.arange(c0, c1) + 0.5) / (W * SS) - 0.5) * 2 * math.pi
    b = NORTH - az
    ex, ey = np.sin(b)[None].astype(np.float32), -np.cos(b)[None].astype(np.float32)
    x, y = dist[:, None] * ex, dist[:, None] * ey
    h = grid(dem_v, x, y)
    k = int(np.searchsorted(dist, NEAR_TREES))
    cover = grid(trees, x[:k], y[:k])
    lim = np.maximum.accumulate((h[:k] - eye) / dist[:k, None], axis=0)
    see = (cover > 0.02) & ((h[:k] + 60 - eye) / dist[:k, None] > lim)  # (only where a tree could show over what is before it)
    h[:k][see] += canopy(x[:k][see], y[:k][see], cover[see])[0]
    t = np.maximum.accumulate((h - eye - dist[:, None] ** 2 / 1.5e7) / dist[:, None], axis=0)
    out = np.zeros((H * SS, c1 - c0, 4), np.float32)
    for c in range(c1 - c0):
        i = np.searchsorted(t[:, c], tans)
        ok = i < len(dist)
        i = np.minimum(i, len(dist) - 1)
        px, py, d = x[i, c], y[i, c], dist[i]
        l, g = grid(light, px, py), grid(what, px, py)
        cover = grid(trees, px, py)
        ch, cl = canopy(px, py, cover)
        near = 1 - step01(NEAR_TREES * 0.6, NEAR_TREES, d)
        on = step01(0.5, 5, ch) * near
        l = l * (1 - on * (1 - cl)) * (1 - 0.3 * near * cover * (1 - on))
        g = g * (1 - on * 0.9)
        out[:, c] = np.stack([l, g, d, ok], -1)
    return out


step = 96
with multiprocessing.get_context('fork').Pool(4) as pool:
    strip = np.concatenate(pool.starmap(columns, [(c, min(c + step, W * SS)) for c in range(0, W * SS, step)], chunksize=2), axis=1)
d = strip[..., 2]
zh = tans[:, None] * d + UP
# the mist lies in banks, thick here and thin there, so ridges stand out of it one behind another
az = ((np.arange(W * SS) + 0.5) / (W * SS) - 0.5) * 2 * math.pi
rng = np.random.default_rng(5)
banks = 0
for size, share in ((1700, 0.5), (700, 0.33), (300, 0.17)):
    g = rng.random((128, 128)).astype(np.float32)
    banks = banks + share * map_coordinates(g, [np.cos(az) * d / size % 128, np.sin(az) * d / size % 128], order=1, mode='grid-wrap')
banks = 2.4 * step01(0.42, 0.6, banks)
strip[..., 2] = 1 - np.exp(-thick(zh, d, 2100) / HAZE - thick(zh, d, 420) / MIST * (0.45 + 0.55 * np.minimum(banks, 1.4)) - thick(zh, d, 110) / LOW * banks)
cover = strip[..., 3:]
box = lambda a: a.reshape(H, SS, W, SS, -1).mean((1, 3))
a = box(cover)
rgb = box(strip[..., :3] * cover) / np.maximum(a, 1e-6)
for y in range(H - 2, -1, -1):  # what the clear texels over the skyline hold: the ridge under them (no dark fringe when it is filtered)
    e = a[y, :, 0] == 0
    rgb[y, e] = rgb[y + 1, e]
img = (np.clip(np.concatenate([rgb, a], -1), 0, 1) * 255 + 0.5).astype(np.uint8)
img[0, :, 3] = 0
sky_line = EMAX - np.argmax(img[..., 3] > 127, axis=0) / H * (EMAX - EMIN)
at = lambda deg: sky_line[int((deg / 360 + 0.5) * W) % W]
print('skyline d.y at az', {d: round(float(at(d)), 3) for d in range(-180, 180, 15)}, 'sunset sun 25:', at(25), 'top', sky_line.max())
Image.fromarray(img, 'RGBA').save(A.out, quality=A.quality, alpha_quality=90, method=6, exact=True) if A.out.endswith('.webp') else Image.fromarray(img, 'RGBA').save(A.out)
print(A.out, os.path.getsize(A.out))
