"""Bake the ring world's band, planet and moon (docs/features/ringworld.md): public/assets/ring_day.webp, ring_sunset.webp, ring_planet.webp.

Run from the repo root (Python with numpy, scipy, pillow and numba):
  python3 tools/ring_bake.py [--cache DIR] [--out DIR] [--only day|sunset|planet] [--quick]

The band is the inside of a ring RADIUS m in radius and WIDE m across, seen from a rise on its own floor: a ray is marched for every
texel over a valley that climbs away with the ring, so near ridges stand before far ones and everything is foreshortened as it would
be. The valley's walls are real ground (the Swan Valley, Montana: USGS elevation, from the public Terrain Tiles on AWS), squeezed; what grows on it,
the river, the lakes, the clouds and the trail are made up here. The picture holds the light as it reaches the eye, haze included, one
picture for each time of day (the game loads the one it needs):
  RGB = (light / SCALE) ^ (1 / 2.2), A = how much of the sky it covers.
Columns run across the band from its -x rim (the rider's right) to its +x rim, MARGIN times as wide as it is; rows run up the ring
from TH1 degrees round it (top row) down to TH0 (bottom row): src/world/ringplan.js has the same numbers and tests/ringworld.test.mjs holds the two together.
"""
import argparse, concurrent.futures as cf, math, os, urllib.request
import numpy as np
from numba import njit, prange
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

ap = argparse.ArgumentParser()
ap.add_argument('--cache', default='/tmp/ring-dem')
ap.add_argument('--out', default='public/assets')
ap.add_argument('--only', default='')
ap.add_argument('--quick', action='store_true')
A = ap.parse_args()

RADIUS, WIDE = 40000.0, 4400.0
TH0, TH1 = 1.0, 84.0  # degrees round the ring
MARGIN = 1.12
AZ = -4.0  # the ring's bearing in the game, degrees from +z toward +x
SCALE = 1.6
W, H = 1024, 1024
SS = 1 if A.quick else 3
EYE, EYE_X = 42.0, 220.0  # m over the floor; m to the +x side of the band's middle
D2R = math.pi / 180
rng = np.random.default_rng(11)
step01 = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, np.float32) - a) / (b - a), 0, 1))

# --- the light, from src/timeofday.js (linear) -------------------------------------------------------------------------------
TIMES = {
    'day': dict(far=(0.62, 0.86, 1.0), el=35, az=28, sun=(1.0, 0.9, 0.74), I=4.2, fog=(0.52, 0.64, 0.68), fogSun=(1.0, 0.86, 0.62), scatter=(6, 0.55), zenith=(0.16, 0.36, 0.72), band=None,
                sky=(0.62, 0.8, 1.02), local=(0.72, 0.52, -0.46), clear=88000.0, air=(0.034, 0.035), water=((0.035, 0.12, 0.19), (0.34, 0.56, 0.86)), cloud=((0.62, 0.70, 0.82), (1.42, 1.36, 1.24)), rim=(0.72, 0.78, 0.86)),
    'sunset': dict(far=(0.78, 0.62, 0.95), el=10, az=25, sun=(1.0, 0.5, 0.2), I=5.6, fog=(0.22, 0.14, 0.24), fogSun=(1.0, 0.36, 0.1), scatter=(4, 0.7), zenith=(0.015, 0.035, 0.14), band=(1.0, 0.3, 0.12),
                   sky=(0.17, 0.19, 0.42), local=(0.84, 0.30, -0.45), clear=110000.0, air=(0.026, 0.03), water=((0.10, 0.05, 0.10), (1.6, 0.58, 0.14)), cloud=((0.20, 0.10, 0.25), (1.5, 0.52, 0.30)), rim=(0.9, 0.62, 0.5)),
}


def unit(v):
    v = np.asarray(v, np.float64)
    return v / np.linalg.norm(v)


def sky(d, T):
    """env.js owSkyAir in the directions d (..., 3), in the game's own axes."""
    h = np.maximum(d[..., 1], 0)[..., None]
    c = np.array(T['fog']) + (np.array(T['zenith']) - np.array(T['fog'])) * h ** 0.55 * step01(0, 0.18, h)
    if T['band']:
        c = c + (np.array(T['band']) - c) * step01(0, 0.035, h) * np.exp(-h * 9) * 0.9
    s = np.array([math.sin(T['az'] * D2R) * math.cos(T['el'] * D2R), math.sin(T['el'] * D2R), math.cos(T['az'] * D2R) * math.cos(T['el'] * D2R)])
    sc = (np.maximum(d @ s, 0) ** T['scatter'][0] * T['scatter'][1])[..., None]
    return c + (np.array(T['fogSun']) - c) * sc * (1 - h ** 0.7 * 0.6)


# --- the valley: s m along the ring, x m across it (+x the rider's left) ------------------------------------------------------
CELL = 7.0
ALONG, ACROSS = 1.9, 4.0  # real metres to one of the ring's
UPS = 0.5  # the ring's metres up to a real one
NX = int(WIDE / CELL) + 1


def tile(z, x, y):
    p = f'{A.cache}/{z}_{x}_{y}.png'
    if not os.path.exists(p):
        with urllib.request.urlopen(f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png', timeout=60) as r:
            data = r.read()
        with open(p, 'wb') as f:
            f.write(data)
    a = np.asarray(Image.open(p).convert('RGB')).astype(np.float32)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768


def valley():
    Z = 12
    n = 2 ** Z * 256
    # the valley's middle, north up it from Seeley Lake (lat, lon)
    line = [(47.2345, -113.5245), (47.352, -113.574), (47.445, -113.622), (47.536, -113.657), (47.624, -113.678), (47.71, -113.693), (47.80, -113.735), (47.872, -113.785)]
    P = np.array([((lo + 180) / 360 * n, (1 - math.asinh(math.tan(la * D2R)) / math.pi) / 2 * n) for la, lo in line])
    res = 156543.03392 * math.cos(47.5 * D2R) / 2 ** Z
    cum = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P, axis=0).T))])
    L = cum[-1]
    ns = int(L * res / ALONG / CELL)
    t = np.linspace(0, L, ns)
    cx, cy = (gaussian_filter(np.interp(t, cum, P[:, i]), ns / 14, mode='nearest') for i in (0, 1))
    dx, dy = np.gradient(cx), np.gradient(cy)
    k = np.hypot(dx, dy)
    off = (np.arange(NX) * CELL - WIDE / 2) * ACROSS / res  # +x: west, the left hand going north
    X = cx[:, None] + (dy / k)[:, None] * off[None]
    Y = cy[:, None] - (dx / k)[:, None] * off[None]
    x0, x1, y0, y1 = int(X.min() // 256), int(X.max() // 256), int(Y.min() // 256), int(Y.max() // 256)
    os.makedirs(A.cache, exist_ok=True)
    with cf.ThreadPoolExecutor(16) as ex:
        T = list(ex.map(lambda q: tile(Z, *q), [(i, j) for j in range(y0, y1 + 1) for i in range(x0, x1 + 1)]))
    w = x1 - x0 + 1
    D = np.vstack([np.hstack(T[i * w:(i + 1) * w]) for i in range(y1 - y0 + 1)])
    d = map_coordinates(D, [Y - y0 * 256, X - x0 * 256], order=1).astype(np.float32)
    mid = d[:, NX // 2 - 90:NX // 2 + 90]
    floor = gaussian_filter(np.percentile(mid, 12, axis=1), 60, mode='nearest')
    return (d - floor[:, None]) * UPS


def noise(shape, cell, octaves=1, sx=1.0):
    out = 0
    amp, tot = 1.0, 0
    for o in range(octaves):
        c = cell / 2 ** o
        g = rng.standard_normal((int(shape[0] / (c * sx)) + 4, int(shape[1] / c) + 4)).astype(np.float32)
        y, x = np.meshgrid(np.arange(shape[0], dtype=np.float32) / (c * sx), np.arange(shape[1], dtype=np.float32) / c, indexing='ij')
        out = out + amp * map_coordinates(g, [y, x], order=3 if c > 12 else 1, mode='reflect')
        tot += amp * amp
        amp *= 0.55
    return (out / math.sqrt(tot)).astype(np.float32)


print('the valley ...')
dem = valley()
dem = np.concatenate([dem, dem[::-1]])  # (there and back: it goes on round the ring)
NS = dem.shape[0]
S = np.arange(NS, dtype=np.float32) * CELL
X = np.arange(NX, dtype=np.float32) * CELL - WIDE / 2
el_of = S / RADIUS / 2 / D2R  # the elevation it is seen at, degrees
far = np.maximum(2 * RADIUS * np.sin(S / RADIUS / 2), 300)  # m from the eye
print('grid', dem.shape, 'height', dem.min(), dem.max(), 'to', el_of[-1], 'degrees up')

# The river and the trail wind up the valley floor; their bends are laid out by the height they are seen at, so they read as bends all the way up
e = el_of
river = WIDE * (0.105 * np.sin(e / 3.4 * 2 * math.pi + 0.4) + 0.035 * np.sin(e / 1.37 * 2 * math.pi + 1.9)) * step01(1.2, 4.5, e) + 420 * step01(1, 3, e)
trail = WIDE * (0.105 * np.sin(e / 3.05 * 2 * math.pi + 3.4) + 0.045 * np.sin(e / 1.23 * 2 * math.pi + 0.3)) * step01(1.9, 4.6, e) - 170 * step01(2.2, 5.5, e) + (EYE_X + 20) * (1 - step01(1.6, 4.5, e))
river_w = 18 + far * 0.0011
trail_w = 11 + far * 0.0024
# lakes strung on the river: (degrees up, how long, how wide)
lakes = [(3.0, 0.4, 560), (6.4, 0.7, 600), (11.6, 1.0, 620), (18.0, 1.4, 640), (25.5, 1.6, 640), (33, 2.0, 640)]
wob = noise(dem.shape, 60, 4, 1.4)
water = np.zeros_like(dem)
near_w = np.full_like(dem, 9e9)
dxr = np.abs(X[None] - river[:, None])
near_w = dxr - river_w[:, None]
for at, long, wide in lakes:
    u = (e[:, None] - at) / long
    cx = np.interp(at, e, river)
    v = (X[None] - 0.35 * cx - 0.65 * river[:, None]) / wide
    r = np.sqrt(u * u + v * v) + 0.17 * wob
    near_w = np.minimum(near_w, (r - 1) * wide * 0.8)
water = 1 - step01(-14, 14, near_w)
near_t = np.abs(X[None] + 60 * wob * step01(2, 6, e)[:, None] - trail[:, None]) - trail_w[:, None]
road = 1 - step01(-12, 12, near_t)

# the floor is flattened to the water, and rolls a little
flat = np.maximum(np.exp(-np.maximum(near_w, 0) / 300), np.exp(-np.maximum(near_t, 0) / 260))
low = np.clip(dem, -40, 60) * 0.35 + 12 * noise(dem.shape, 50, 3)
dem = dem * (1 - 0.9 * flat) + low * 0.12 * flat
dem = np.maximum(dem, 0) + np.minimum(dem, 0) * 0.3
dem += step01(120, 420, dem) * 12 * noise(dem.shape, 12, 2)  # (broken rock: the survey is smooth at this size)
dem = dem * (1 - water)
# the near ground is the game's own: level there
dem *= step01(700, 5200, S)[:, None] * 0.75 + 0.25
# the rim: a low plain wall at each edge, with the land running up to it
rimx = WIDE / 2 - np.abs(X)
wall = 1 - step01(70, 82, rimx)
dem = dem * step01(60, 640, rimx)[None] * (1 - wall[None]) + 45 * wall[None] * step01(3000, 9000, S)[:, None]

# --- what lies on it
gs, gx = np.gradient(dem, CELL)
slope = np.hypot(gs, gx)
patch = noise(dem.shape, 70, 5, 1.2)
fine = noise(dem.shape, 5, 2)
hollow = np.clip((gaussian_filter(dem, 3) - dem) / 14, -1.5, 1.5)
snow = step01(-0.2, 0.25, (dem - 660) / 200 + hollow * 0.45 - np.clip(slope - 0.95, 0, 1) * 1.1 + patch * 0.16)
wood = step01(-0.12, 0.3, (500 - dem) / 240 - np.clip(slope - 0.9, 0, 1) * 1.6 + patch * 0.42 - np.exp(-np.maximum(near_w, 0) / 160) * 0.7 - np.exp(-np.maximum(near_t, 0) / 90) * 0.9)
wood *= step01(-0.35, 0.25, patch + dem / 160 - 0.25)
gold = step01(0.55, 1.05, noise(dem.shape, 44, 4, 1.3) + 0.25) * (1 - step01(120, 420, dem))
rock = step01(0.75, 1.15, slope + dem / 1900)
mix = lambda a, b, t: a + (b - a) * t[..., None]
c = lambda *v: np.array(v, np.float32)
alb = np.broadcast_to(c(0.105, 0.155, 0.040), dem.shape + (3,)).copy()  # meadow
alb = mix(alb, c(0.20, 0.20, 0.065), step01(0.1, 1.3, patch))
alb = mix(alb, c(0.235, 0.215, 0.185), rock)
alb = mix(alb, c(0.028, 0.062, 0.034), wood * 0.96)
alb = mix(alb, c(0.36, 0.205, 0.028), gold * (0.25 + 0.55 * wood) * 0.85)
alb *= (1 + 0.20 * fine * (0.4 + wood))[..., None].clip(0.4, 1.8)
alb = mix(alb, c(0.86, 0.89, 0.94), snow)
alb = mix(alb, c(0.33, 0.30, 0.22), (1 - step01(0, 46, near_w)) * (1 - water) * 0.75)  # shores
alb = mix(alb, c(0.86, 0.58, 0.32), road)
alb = mix(alb, c(0.95, 0.97, 1.0), np.broadcast_to(wall[None], dem.shape) * step01(3000, 9000, S)[:, None])

# --- the clouds that lie on it: where they are (they stand between BASE and BASE + TALL m)
BASE, TALL = 330.0, 520.0
side = np.abs(X)[None] / (WIDE / 2)
cn = noise(dem.shape, 230, 7, 1.6)
puff = cn * 0.62 + 0.25 * step01(0.3, 0.8, side) - 0.95 - 0.2 * (1 - step01(0.1, 0.4, side)) + 0.70 * np.exp(-((e[:, None] - 8.2) / 1.7) ** 2) * step01(0.35, 0.8, side) + 0.10 * step01(18, 30, e)[:, None]
puff *= step01(1.6, 3.4, e)[:, None]
puff = np.clip(puff, 0, 1).astype(np.float32)
bump = gaussian_filter(noise(dem.shape, 16, 4, 1.0), 1).astype(np.float32)


@njit(parallel=True, fastmath=True)
def shade(h, sx, ss, sy, steps):
    """1 in the sun, 0 in a cast shadow: toward the sun (sx across, ss along, sy up)."""
    n, m = h.shape
    out = np.ones((n, m), np.float32)
    k = math.hypot(sx, ss)
    ux, us, up = sx / k, ss / k, sy / k
    for i in prange(n):
        for j in range(m):
            best = 1.0
            d = 1.5
            while d < steps:
                a, b = i + us * d, j + ux * d
                ia, ib = int(a), int(b)
                if ia < 0 or ib < 0 or ia >= n - 1 or ib >= m - 1:
                    break
                fa, fb = a - ia, b - ib
                q = (h[ia, ib] * (1 - fb) + h[ia, ib + 1] * fb) * (1 - fa) + (h[ia + 1, ib] * (1 - fb) + h[ia + 1, ib + 1] * fb) * fa
                over = (q - h[i, j] - up * d * CELL) / (0.05 * d * CELL + 3)
                if 1 - over < best:
                    best = 1 - over
                    if best <= 0:
                        break
                d *= 1.06
            out[i, j] = max(0.0, min(1.0, best))
    return out


@njit(parallel=True, fastmath=True)
def openness(h, reach):
    n, m = h.shape
    out = np.zeros((n, m), np.float32)
    for i in prange(n):
        for j in range(m):
            s = 0.0
            for a in range(8):
                ca, sa = math.cos(a * math.pi / 4), math.sin(a * math.pi / 4)
                top = 0.0
                d = 1.5
                while d < reach:
                    ia, ib = min(n - 1, max(0, int(i + sa * d))), min(m - 1, max(0, int(j + ca * d)))
                    t = (h[ia, ib] - h[i, j]) / (d * CELL)
                    if t > top:
                        top = t
                    d *= 1.5
                s += (1 - top / math.sqrt(1 + top * top)) / 8
            out[i, j] = s
    return out


@njit(fastmath=True)
def at(a, s, x):
    """a (a grid) at s m along, x m across."""
    i, j = s / CELL, (x + WIDE / 2) / CELL
    n, m = a.shape
    if i < 0:
        i = 0.0
    if i > n - 1.001:
        i = n - 1.001
    if j < 0:
        j = 0.0
    if j > m - 1.001:
        j = m - 1.001
    ia, ib = int(i), int(j)
    fa, fb = i - ia, j - ib
    return (a[ia, ib] * (1 - fb) + a[ia, ib + 1] * fb) * (1 - fa) + (a[ia + 1, ib] * (1 - fb) + a[ia + 1, ib + 1] * fb) * fa


@njit(parallel=True, fastmath=True)
def march(dirs, dem, puff, bump, lit, amb, sun, out):
    """For each direction: the light off the land (premultiplied), how much of it is seen, how far off it is, and the clouds before it: their light's share of the sun, and their cover."""
    n = dirs.shape[0]
    for q in prange(n):
        lx, ly, lz = dirs[q, 0], dirs[q, 1], dirs[q, 2]
        t = 500.0
        px, ps, ph = 0.0, 0.0, EYE
        pt = 0.0
        ct, cl = 1.0, 0.0  # what the clouds let through, their light
        ch = 0.0
        hit = 0.0
        hs = hx = ht = 0.0
        while t < 2.02 * RADIUS:
            x, y, z = EYE_X + lx * t, EYE + ly * t, lz * t
            r = math.hypot(RADIUS - y, z)
            h = RADIUS - r
            s = RADIUS * math.atan2(z, RADIUS - y)
            if abs(x) < WIDE / 2 and s > 0:
                g = at(dem, s, x)
                if h <= g:
                    # between the last step and this one
                    g0 = at(dem, ps, px) if abs(px) < WIDE / 2 else 0.0
                    a, b = ph - g0, g - h
                    f = a / (a + b) if a > 0 and a + b > 0 else 0.0
                    if a < 0 or abs(px) >= WIDE / 2:
                        f = 1.0
                    hs, hx, ht = ps + (s - ps) * f, px + (x - px) * f, pt + (t - pt) * f
                    hit = 1.0
                    break
            if BASE < h < BASE + TALL and ct > 0.02 and abs(x) < WIDE / 2 * 1.05:
                sh = 2 * RADIUS * math.asin(min(1.0, max(0.0, ly)))  # (where it meets the ring; the clouds over the eye's own valley are the sky's)
                p = at(puff, s, x) * min(1.0, max(0.0, (s / (sh + 1.0) - 0.55) / 0.3))
                if p > 0.0:
                    k = (h - BASE) / TALL
                    edge = min(1.0, (WIDE / 2 * 1.05 - abs(x)) / 700.0)
                    b1 = at(bump, s + h * 0.9, x + h * 0.35)
                    b2 = at(bump, s * 2.3 % 60000.0 + h * 1.7, x * 0.9 - h * 0.6)
                    dens = p * 1.5 * edge - 0.16 - 0.9 * abs(k - 0.28) + 0.13 * b1 + 0.09 * b2
                    if dens > 0:
                        # toward the sun, how thick it is over this point
                        q2 = at(puff, s + sun[1] * 260, x + sun[0] * 260) * 1.5 - 0.16 - 0.9 * abs(k + sun[2] * 0.3 - 0.28) + 0.13 * at(bump, s + sun[1] * 260 + (h + 220 * sun[2]) * 0.9, x + sun[0] * 260 + h * 0.35)
                        sh = math.exp(-max(0.0, q2) * 5.0) * 0.75 + 0.25 * k
                        ds = t - pt
                        a = 1 - math.exp(-dens * 7.0 * ds / 300.0)
                        cl += ct * a * sh
                        ct *= 1 - a
            px, ps, ph, pt = x, s, h, t
            t += min(max(4.0, t * 0.0035), 60.0)
            if h > 6000 and lz > 0 and t < 1.7 * RADIUS * max(ly, 0.02):
                # (high over the floor, nothing to meet: on to where the ring comes back down to the ray)
                t += 40
        out[q, 0], out[q, 1], out[q, 2], out[q, 3], out[q, 4], out[q, 5] = hit, hs, hx, ht, cl, 1 - ct


def directions(w, h):
    """The game's direction, in the ring's own frame, of each texel (sw * sh, 3): (toward +x, up, along the ring)."""
    u = ((np.arange(w) + 0.5) / w - 0.5) * WIDE * MARGIN
    th = (TH1 - (np.arange(h) + 0.5) / h * (TH1 - TH0)) * D2R
    U, T = np.meshgrid(u, th)
    d = np.stack([U - EYE_X, RADIUS * (1 - np.cos(T)), RADIUS * np.sin(T)], -1)
    return (d / np.linalg.norm(d, axis=-1, keepdims=True)).reshape(-1, 3), U, T


def band(name):
    T = TIMES[name]
    sun = unit(T['local'])  # (across, up, along): from the rider's left and a little behind, all the way up: the real one would leave the ring's far wall unlit
    nx, ns, ny = -gx, -gs, np.ones_like(gx)
    k = 1 / np.sqrt(nx * nx + ns * ns + 1)
    lit = np.clip((nx * sun[0] + ns * sun[2] + ny * sun[1]) * k, 0, 1) * shade(dem, sun[0], sun[2], sun[1], 160)
    amb = openness(dem, 60) ** 1.5
    # the clouds' shadows on the ground
    off = 900 / sun[1]
    ys, xs = np.meshgrid(np.arange(NS), np.arange(NX), indexing='ij')
    cs = map_coordinates(puff, [ys + sun[2] * off / CELL, xs + sun[0] * off / CELL], order=1, mode='constant')
    lit *= 1 - 0.55 * step01(0.05, 0.3, gaussian_filter(cs, 3))
    # lit from edge on, a level floor would be as flat as paper: a little of it all round
    E = np.array(T['sun']) * T['I'] / math.pi
    # (at sunset the ring's own curve lifts it into the sun: dusk at the foot, gold the higher it goes)
    up = np.ones(NS) if name == 'day' else 0.5 + 0.9 * step01(3, 18, e)
    land = alb * (lit[..., None] * E * up[:, None, None] * 1.3 + amb[..., None] * np.array(T['sky']) * 0.62)
    glow = (0.35 + 0.65 * step01(2, 14, e))[:, None] * (0.86 + 0.14 * noise(dem.shape, 8, 2, 0.4))
    deep, shine = np.array(T['water'][0]), np.array(T['water'][1])
    land = land * (1 - water[..., None]) + (deep + (shine - deep) * np.clip(0.30 + 0.5 * glow + 0.25 * wob * 0.6, 0, 1)[..., None]) * water[..., None]
    w, h = W * SS, H * SS
    dirs, U, TH = directions(w, h)
    out = np.zeros((w * h, 6), np.float32)
    march(dirs, dem.astype(np.float32), puff, bump, lit.astype(np.float32), amb, sun[[0, 2, 1]], out)
    print(name, 'marched')
    hit, hs, hx, ht, cl, ca = out.T
    q = [np.clip(hs / CELL, 0, NS - 1), np.clip((hx + WIDE / 2) / CELL, 0, NX - 1)]
    rgb = np.stack([map_coordinates(land[..., i], q, order=1) for i in range(3)], -1)
    a, b = math.sin(AZ * D2R), math.cos(AZ * D2R)
    g = np.stack([dirs[:, 0] * b + dirs[:, 2] * a, dirs[:, 1], dirs[:, 2] * b - dirs[:, 0] * a], -1)
    air = sky(g, T)
    el = np.arcsin(np.clip(dirs[:, 1], 0, 1)) / D2R
    # the air: thick along the ground, thin once the eye looks up out of it
    level, rise = T['air']
    far_off = 2 * RADIUS * dirs[:, 1]
    lies = np.clip(map_coordinates(dem, q, order=1), 0, 900)
    veil = 1 - np.exp(-(level / np.maximum(np.sin(el * D2R), 0.012)) * (1 - 0.35 * lies / 900) - rise - far_off / T['clear'])
    deep = air * (1 + (np.array(T['far']) - 1) * step01(5, 20, el)[:, None])  # (what is far up it goes blue, as far hills do)
    rgb = rgb + (deep - rgb) * veil[:, None]
    lo, hi = np.array(T['cloud'][0]), np.array(T['cloud'][1])
    cc = lo * ca[:, None] + (hi - lo) * cl[:, None]
    cv = 1 - np.exp(-(level * 0.75 / np.maximum(np.sin(el * D2R), 0.012)) - far_off / 150000.0)
    cc = cc + (air * ca[:, None] - cc) * cv[:, None]
    foot = step01(0.5, 2.4, el)
    cov = ca + (1 - ca) * hit
    pre = cc + rgb * (hit * (1 - ca))[:, None]
    # the ring's own air, standing a little over its rims: a thin line of light along each edge
    out_m = np.maximum(np.abs(U.reshape(-1)) - WIDE / 2, 0)
    glow_a = 0.55 * np.exp(-out_m / 60.0) * (1 - cov)
    pre += (air * 0.7 + np.array(T['rim']) * 0.55) * glow_a[:, None]
    cov = (cov + glow_a) * foot
    pre *= foot[:, None]
    box = lambda v: v.reshape(H, SS, W, SS, -1).mean((1, 3))
    pre, cov = box(pre), box(cov[:, None])
    col = pre / np.maximum(cov, 1e-4)
    # (under no cover the colour goes on from what is beside it, so the filter never pulls in black)
    for _ in range(3):
        m = (cov > 0.02).astype(np.float32)
        bl = np.stack([gaussian_filter(col[..., i] * m[..., 0], 4) for i in range(3)], -1) / np.maximum(gaussian_filter(m[..., 0], 4), 1e-3)[..., None]
        col = np.where(m > 0, col, bl)
    im = np.concatenate([np.clip(col / SCALE, 0, 1) ** (1 / 2.2), np.clip(cov, 0, 1)], -1)
    return im, air.reshape(h, w, 3)[SS // 2::SS, SS // 2::SS]


# --- the planet and the moon: discs, lit from the upper left, by themselves (the sky is added in the game) -----------------------
def sphere_noise(p, f, octaves, seed):
    r = np.random.default_rng(seed)
    g = r.standard_normal((64, 64, 64)).astype(np.float32)
    out, amp, tot = 0, 1.0, 0
    for o in range(octaves):
        q = (p * f + 17.3 * (o + 1)) % 64
        out = out + amp * map_coordinates(g, [q[..., 0], q[..., 1], q[..., 2]], order=1 if o > 3 else 3, mode='grid-wrap')
        tot += amp * amp
        amp *= 0.56
        f *= 2.02
    return out / math.sqrt(tot)


def disc(n):
    v = (np.arange(n) + 0.5) / n * 2.06 - 1.03
    x, y = np.meshgrid(v, -v)
    r = np.hypot(x, y)
    z = np.sqrt(np.clip(1 - r * r, 0, 1))
    return x, y, z, r


def planet():
    ss = 2
    n = 512 * ss
    x, y, z, r = disc(n)
    p = np.stack([x, y, z], -1).astype(np.float32)
    L = unit((-0.50, 0.36, 0.80))
    t = 0.45  # its axis leans
    a = np.stack([x * math.cos(t) - y * math.sin(t), x * math.sin(t) + y * math.cos(t), z], -1).astype(np.float32)
    warp = np.stack([sphere_noise(a, 1.6, 4, s) for s in (1, 2, 3)], -1) * 0.16
    land = sphere_noise(a + warp, 1.25, 7, 5)
    dry = step01(0.28, 0.5, land)
    lat = a[..., 1]
    ice = step01(0.74, 0.86, np.abs(lat) + 0.05 * sphere_noise(a, 5, 4, 6))
    sea = np.array([0.035, 0.14, 0.24]) + (np.array([0.06, 0.30, 0.38]) - np.array([0.035, 0.14, 0.24])) * step01(-0.2, 0.3, land)[..., None]
    ground = np.array([0.20, 0.27, 0.15]) + (np.array([0.45, 0.36, 0.24]) - np.array([0.20, 0.27, 0.15])) * step01(-0.5, 0.9, sphere_noise(a, 3, 5, 7))[..., None]
    col = sea + (ground - sea) * dry[..., None]
    col = col + (0.85 - col) * ice[..., None]
    # clouds in belts that curl: the air turns the way the latitude says
    flow = np.stack([np.zeros_like(lat), 0.10 * sphere_noise(a, 2.1, 3, 8), np.zeros_like(lat)], -1)
    sw = a * np.array([1.0, 2.1, 1.0]) + warp * 2.6 + flow
    cl = sphere_noise(sw.astype(np.float32), 1.9, 8, 9) + 0.55 * np.cos(lat * 11) - 0.15
    cl = step01(0.05, 1.5, cl)
    col = col + (np.array([0.88, 0.91, 0.95]) - col) * (cl * 0.92)[..., None]
    nl = x * L[0] + y * L[1] + z * L[2]
    lit = 0.06 + 0.94 * step01(-0.15, 0.8, nl)
    out = col * (lit * 1.15)[..., None]
    # its own air: blue over it, brightest at the lit limb
    limb = (1 - z) ** 2.4
    out = out + np.array([0.22, 0.44, 0.75]) * ((0.10 + 0.95 * limb) * (0.5 + 0.5 * step01(-0.25, 0.55, nl)))[..., None]
    cover = 1 - step01(1 - 2.2 / n * ss, 1 + 2.2 / n * ss, r)
    halo = np.exp(-np.maximum(r - 1, 0) * 90) * (r > 0.995) * step01(-1.0, 0.6, (x * L[0] + y * L[1]) / np.maximum(r, 0.1))
    out = out * cover[..., None] + np.array([0.18, 0.36, 0.62]) * (halo * (1 - cover))[..., None]
    out = out.reshape(512, ss, 512, ss, 3).mean((1, 3))

    n = 256 * ss
    x, y, z, r = disc(n)
    a = np.stack([x, y, z], -1).astype(np.float32)
    h = 0.35 * sphere_noise(a, 1.3, 7, 21)
    cr = np.random.default_rng(4)
    for _ in range(260):
        c0 = unit(cr.standard_normal(3))
        rad = 0.02 + 0.22 * cr.random() ** 5
        d = np.arccos(np.clip(a @ c0, -1, 1)) / rad
        h = h + rad * 2.2 * (np.where(d < 1, d * d - 1, 0) + 0.45 * np.exp(-((d - 1.05) / 0.22) ** 2))
    gy, gx2 = np.gradient(gaussian_filter(h, 0.8), 2.06 / n)
    nx, ny, nz = x - gx2 * 0.10, y + gy * 0.10, z
    k = 1 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-6)
    nl = (nx * L[0] + ny * L[1] + nz * L[2]) * k
    al = 0.50 + 0.13 * sphere_noise(a, 1.1, 4, 23)
    m = (np.array([1.0, 0.97, 0.92]) * al[..., None]) * (step01(-0.04, 0.8, nl) * 1.1)[..., None]
    m = m * (1 - step01(1 - 3 / n * ss, 1 + 1 / n * ss, r))[..., None]
    m = m.reshape(256, ss, 256, ss, 3).mean((1, 3))
    im = np.zeros((512, 768, 3))
    im[:, :512] = out
    im[:256, 512:] = m
    return np.clip(im / SCALE, 0, 1) ** (1 / 2.2)


def save(im, name, q):
    p = f'{A.out}/{name}'
    Image.fromarray((im * 255 + 0.5).astype(np.uint8)).save(p, quality=q, method=6, exact=True)
    print(p, im.shape, os.path.getsize(p) // 1024, 'KB')


if A.only in ('', 'planet'):
    save(planet(), 'ring_planet.webp', 86)
for name in ('day', 'sunset'):
    if A.only not in ('', name):
        continue
    im, air = band(name)
    save(im, f'ring_{name}.webp', 84)
