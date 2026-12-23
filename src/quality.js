// Detail presets. Everything expensive scales from here: shadow map, how far real
// tree meshes are drawn before switching to impostors, vegetation density, MSAA.
// `ground` picks the ground texture set: 'lite' is a quarter of the download (see
// tools/pack_ground.py), which is what a phone on Low or Medium gets.
// `shadowCap` is how far up-sun trees may cast (m): at a sunset a tree's shadow is 6.7 times
// its height, so casters are picked by where their shadow falls (CLAUDE.md "Pop-in").
// `grassKeep` is the share of grass and flower cards, grass clumps and ferns kept away from the trail
// (groundcover.js GRASS_THIN; ?grass=1 the old amount; docs/features/graphics-pass.md "Half the grass"). Low,
// already at 0.4 of High's density, keeps 0.7: at 0.5 its meadows showed bare ground.

const PRESETS = {
  low: { ground: 'lite', shadowSize: 1024, shadowRadius: 30, shadowCap: 120, fogDensity: 0.0085, lod0: 15, lod1: 40, lodBand: 8, cap0: 100, cap1: 300, capImp: 12000, treeRange: 220, landmarkRange: 800, treeDensity: 0.52, coverRange: 40, coverDensity: 0.4, grassKeep: 0.35, msaa: 0, bloom: false, rays: 0, parallax: false, maxPixelRatio: 1 },
  medium: { ground: 'lite', shadowSize: 2048, shadowRadius: 40, shadowCap: 150, fogDensity: 0.0072, lod0: 21, lod1: 56, lodBand: 9, cap0: 150, cap1: 500, capImp: 18000, treeRange: 280, landmarkRange: 900, treeDensity: 0.58, coverRange: 52, coverDensity: 0.7, grassKeep: 0.25, msaa: 2, bloom: true, rays: 18, parallax: true, maxPixelRatio: 1.25 },
  high: { ground: 'full', shadowSize: 2048, shadowRadius: 48, shadowCap: 180, fogDensity: 0.0062, lod0: 26, lod1: 72, lodBand: 10, cap0: 200, cap1: 700, capImp: 24000, treeRange: 340, landmarkRange: 1000, treeDensity: 0.62, coverRange: 64, coverDensity: 1, grassKeep: 0.25, msaa: 4, bloom: true, rays: 28, parallax: true, maxPixelRatio: 1.5 },
  ultra: { ground: 'full', shadowSize: 4096, shadowRadius: 58, shadowCap: 220, fogDensity: 0.0055, lod0: 34, lod1: 92, lodBand: 12, cap0: 240, cap1: 1100, capImp: 32000, treeRange: 400, landmarkRange: 1100, treeDensity: 0.66, coverRange: 80, coverDensity: 1.3, grassKeep: 0.25, msaa: 4, bloom: true, rays: 40, parallax: true, maxPixelRatio: 2 },
};

// Wildlife (world/fauna.js): `density` is the share of the world's animals a preset keeps (a
// lower preset's are a subset of a higher one's), `range` how far along the trail they are
// awake and drawn (m), `shadows` whether they cast into the shadow map.
const FAUNA = {
  low: { density: 0.6, range: 95, shadows: true },
  medium: { density: 0.8, range: 115, shadows: true },
  high: { density: 1, range: 135, shadows: true },
  ultra: { density: 1, range: 160, shadows: true },
};

// Ultra on a touch screen (the owner: "Performance is fine on High, still unplayable on my iPad at
// Ultra"; Ultra runs fine on their MacBook). An iPad held sideways is 1180 x 820 CSS px at device ratio 2:
// Ultra's ratio 2 asked for 2360 x 1640 (3.87M pixels, 1.78 times High's 2.18M on the same screen) with
// 4x MSAA on a half-float target, and a 4096 shadow map (four times High's texels). Ultra Lite (ratio
// 1.75, fewer trees and plants, the same shadow map) was "still unplayable" too. So on a touch screen
// Ultra draws at most TOUCH.pixels (about High's on that iPad; never under High's own ratio, and a phone,
// 1.32M at ratio 2, is under it anyway) and its shadow map is TOUCH.shadowSize (texels still 1.24 times
// finer than High's). Its ground cover reaches High's 64 m, not 80 (its density near stays 1.3): on this
// container's CPU the ground cover took 2.1 ms a frame on Ultra against 0.6 on High, and a tablet's CPU is
// 3 to 5 times slower, which no rung of the adapt ladder can shed. A laptop or desktop keeps the whole
// recipe. (docs/features/graphics-pass.md, "Second pass")
const TOUCH = { ultra: { pixels: 2.2e6, shadowSize: 3072, coverRange: 64 } };

/**
 * The pixel ratio to render at (before the adapt ladder's scale): the preset's cap, and on a touch screen
 * the preset's pixel budget, but never below High's ratio (or the screen's own).
 */
export function renderRatio(q, cssW, cssH, dpr = 1, touch = false) {
  const r = Math.min(dpr || 1, q.maxPixelRatio);
  if (!touch || !q.touchPixels) return r;
  const fit = Math.sqrt(q.touchPixels / Math.max(1, cssW * cssH));
  return Math.min(r, Math.max(fit, Math.min(dpr || 1, PRESETS.high.maxPixelRatio)));
}

// 'v2': an earlier build saved a preset from a phone-sized default; those saves are dropped so
// everyone starts on High and only a pick made from now on is remembered.
const QUALITY_KEY = 'tf-quality-v2';

/** @param device `{ touch }`: a touch screen (an iPad, a phone) takes the TOUCH changes; `?touch=1` / `?touch=0` forces it */
export function pickQuality(params, device = {}) {
  let name = params.get('q');
  if (!name) {
    try {
      name = localStorage.getItem(QUALITY_KEY);
    } catch {
      /* storage may be unavailable */
    }
  }
  if (!Object.hasOwn(PRESETS, name)) {
    // (own keys only: ?q=constructor or a stored 'toString' is not a preset)
    // High unless a player picked otherwise (the owner: "default to high quality not low"). A phone
    // that cannot hold it sheds load by itself (adapt.js), so the default can be this ambitious.
    name = 'high';
  }
  const touch = params.has('touch') ? params.get('touch') === '1' : !!device.touch;
  const t = touch && TOUCH[name];
  return { name, ...PRESETS[name], ...(t ? { shadowSize: t.shadowSize, coverRange: t.coverRange, touchPixels: t.pixels } : {}), touch, fauna: FAUNA[name] };
}

/** Remember the chosen preset. Returns false if storage is unavailable. */
export function saveQuality(name) {
  try {
    localStorage.setItem(QUALITY_KEY, name);
    return localStorage.getItem(QUALITY_KEY) === name;
  } catch {
    return false;
  }
}

// Where the ground cover comes into view (groundcover.js; docs/features/pop-in.md "Coloured things first"). The owner, of
// the lupines: "Ah yes, if those were further out then it would help tremendously.  Since they have color they are really
// noticible when they appear"; "Anything that has color that pops pulls your eyes to them when they appear". So what has
// a colour reaches furthest, and green grass and ferns, which cost the triangles, less.
//   near   every plant has a rank and with it its own range, from this share of its layer's reach to all of it (it was 0.5: the
//          nearest grew out of the ground at 0.4 of the reach). It grows over GROW of its own range.
//   petal  how the flower cards' cut-out holds its size with distance (groundcover.js PETAL_GROW; 0: petals went at 22 to 45 m)
//   the rest: a layer's reach, [times the preset's coverRange, at most (m)]
// ?drawin=0 what it was (COVER_WAS and FAR_WAS below), ?drawin=lupine:1,near:0.8 other numbers. One table for the page,
// not a quality field: the numbers are written into the shaders' text.
export const GROW = { plant: [0.8, 0.98], solid: [0.72, 0.98] };
export const COVER_FAR = { near: 0.85, petal: 0.05, grass: [1, 80], flowers: [1.5, 110], lupine: [1.3, 100], fern: [0.8, 60], grass3d: [0.625, 50], mush: [0.7, 60] };
export const COVER_WAS = { near: 0.5, petal: 0, grass: [1, 80], flowers: [1, 80], lupine: [0.43, 28], fern: [0.8, 56], grass3d: [0.5, 34], mush: [0.55, 48] };
/** The table for a `?drawin=` value (null: the default). */
export function coverFar(ask) {
  if (ask === '0') return COVER_WAS;
  const out = { ...COVER_FAR };
  if (/^(\w+:[\d.]+,?)+$/.test(ask || '')) {
    for (const [k, n] of ask.split(',').filter(Boolean).map((kv) => kv.split(':'))) if (Object.hasOwn(out, k)) out[k] = k === 'near' ? Math.min(0.99, +n) : k === 'petal' ? +n : [+n, 200];
  }
  return out;
}
const ASK = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('drawin');
const DRAWIN = ASK !== '0';
export const COVER_REACH = coverFar(ASK);
/** How far a layer of kind `k` is drawn (m) on preset `q`. */
export const coverReach = (q, k, table = COVER_REACH) => Math.min(table[k][1], q.coverRange * table[k][0]);
/** The share of a reach the nearest plant's own range is (and mix(it, 1, rank) every other's). */
export const RANK_NEAR = COVER_REACH.near;

// Drawing in, far and soft (docs/features/pop-in.md "Drawing in"; the owner, dictated: "There are a lot of pushes that I
// can see drawing in and it makes me a bit nautious. they need to come in further out"). Fades by distance never show
// in the pop meter, so they are measured with tools/fademeter.cjs (changed pixels per metre ridden, per fade). The
// nearest were the small plants' (bushes, saplings: the full mesh into the mid LOD at 7 to 10 m, the mid LOD into the
// billboard at 22 to 32 m on High), then the trees' mid LOD into the billboard and the plants growing out of the ground.
// `FAR`: the bands now; `quality.popfar === false` (?popfar=0) the old ones (`NEAR`), to compare; ?popfar=key:n,...
// tries other numbers. Measured (docs/features/pop-in.md "Drawing in"): moving the small plants' handovers out halved the
// change per metre ridden in a brush run (in the open forest the total stayed about the same, just further out). Widening bands inward was not shown to help (the band then starts
// nearer, where things are big; tools/fademeter.cjs counts pixels and cannot judge how gentle a wider band looks).
//   smallLod0  a small plant keeps its full mesh to at least this share of the preset's lod0 (was 0.45, 11.7 m on High, then 0.75:
//              the brush run's bushes changed their leaves 7 to 11 m away, 10,000 px per metre ridden)
//   smallLod1  ... and its mid LOD to at least this share of lod1 (was 0.45: billboards from 22 m; then 0.75, from 44)
//   band0      the full mesh dithers into the mid LOD over min(lodBand x band0, lod0 x band0Max), ending CULL_MOVE
//              inside lod0
//   bandImp    the mid LOD dithers into the billboard over lodBand times this, ending at lod1
//   brushLod0, brushLod1   the same two for the brush run's own bush (hundreds in view: its full mesh further out is a quarter more
//              triangles there; docs/features/pop-in.md "Coloured things first")
export const FAR = { smallLod0: 1, smallLod1: 1, brushLod0: 0.75, brushLod1: 1, band0: 0.6, band0Max: 0.3, bandImp: 1 };
export const FAR_WAS = { smallLod0: 0.75, smallLod1: 0.75, brushLod0: 0.75, brushLod1: 0.75, band0: 0.6, band0Max: 0.3, bandImp: 1 }; // (?drawin=0: until 2026-12-23)
export const NEAR = { smallLod0: 0.45, smallLod1: 0.45, brushLod0: 0.45, brushLod1: 0.45, band0: 0.6, band0Max: 0.3, bandImp: 1 };
// the bands for a preset: NEAR with ?popfar=0, FAR with any of its numbers overridden (?popfar=smallLod1:1,bandImp:3)
const farOf = (q) => {
  if (q && q.popfar === false) return NEAR;
  const far = (q?.drawin ?? DRAWIN) === false ? FAR_WAS : FAR;
  return q && q.popfar ? { ...far, ...q.popfar } : far;
};
const BRUSH_H = 1.6; // m: the brush run's bush (1.4 m) is under it, every other bush (1.7 m up) over

/**
 * A tree prototype's levels of detail (forest.js _setup) for a preset `q` and the prototype's height (m): `lod0` (full
 * mesh held to), `fade0` (full mesh gone by: lod0 less `cullMove`), `band0` (its dither into the mid LOD, ending at
 * fade0), `lod1` (mid LOD gone, billboard whole by), `bandImp` (the mid LOD's dither into the billboard, ending at lod1).
 */
export function treeLod(q, height, cullMove) {
  const o = farOf(q);
  const f = Math.min(1, Math.max(0.45, height / 16)); // small plants hand over sooner
  const brush = height < BRUSH_H;
  const lod0 = q.lod0 * Math.max(f, brush ? o.brushLod0 : o.smallLod0);
  const lod1 = q.lod1 * Math.max(f, brush ? o.brushLod1 : o.smallLod1);
  const band0 = Math.min(q.lodBand * o.band0, lod0 * o.band0Max);
  return { lod0, fade0: lod0 - cullMove, band0, lod1, bandImp: q.lodBand * o.bandImp };
}
