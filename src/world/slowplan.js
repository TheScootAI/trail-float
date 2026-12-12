// Slow areas: stretches of trail that make a rider slow down. Boulder gardens, trail splits and fords.
//
// The owner: "Need more areas to force a slowdown. Some stream crossings with large flat rocks to go
// over. Some sections with boulders to work around, etc. trail splits but each side is only half as
// wide."
//
//   * A BOULDER GARDEN (`trailBoulders`): BOULDER_LEN of trail where boulders 0.7 to 1.4 m across stand
//     in and beside the tread in a slalom. They are laid out round a corridor first: its centre line
//     weaves BOULDER_AMP either way over legs of BOULDER_LEG, and no boulder comes nearer it than
//     BOULDER_HALF, so a line BOULDER_HALF * 2 wide always runs through (by construction; the tests
//     sample it). Boulders are solid (boulderCollide: physics.js runs every board into them, a wipe-out
//     faster than CRASH_TREE, cause 'rock').
//   * A TRAIL SPLIT (`trailSplits`): the tread forks round an island SPLIT_ISLAND wide into two paths
//     half as wide as the tread (0.8 m), and joins again. `splitTread(s, ad)` is how far from the
//     nearest tread a point is, measured as the ordinary trail's |d| would be (0.8 is the edge):
//     land.js groundHeight writes it as out.t, which the terrain paints and physics.js rides (onTrail).
//   * A FORD (`fordOf(p)`): every stream place is crossed through the water, not on a bridge: a riffle
//     FORD_HALF either way along the trail, shallow over a gravel bed, with an unbroken line of flat
//     stepping slabs from bank to bank (`slabAt`, on top of the surface: physics.js). land.js waterAt and
//     groundHeight shape the water from the same record.
//   * None of them slows a board by itself: they REQUIRE slowing (the owner: "They are areas that require
//     slowdown, not force slowdown"): physics.js SLOW_CRASH, about 12 mph, is a fall in a ford. A split and a
//     garden have no speed rule at all (the owner, twice): their boulders are solid, and that is all.
//   * Since "add more trail splits and have one side have a skills obsticle like this ... And make the split
//     last WAY longer": splits are 150 m and more, a split's SKILLS_PICK path carries balance beams
//     (skillplan.js splitBeams: built from the record and the ground, which reads nothing of this), and each
//     path has a boulder its lane swerves round ("put a boulder or two in the middle of splits"). A garden has
//     boulders scattered well out either side (FLANK_*: "so it is not easy to just go around all the boulders").
//
// How it fits the world (the rules of brushplan.js, which this copies):
//   * No three.js, no DOM: the tests ride it. world/slowareas.js draws it.
//   * A boulder garden or a split has the tread to itself: land.js ordinary() is the least of its own,
//     a brush run's and 1 - slowHold(s), so there are no rollers, kickers, ledges, rocks or roots, and
//     no berm (bermAllowed). So THE PICKER NEVER SAMPLES THE GROUND OR THE TRAIL PROFILE: place records,
//     the steep drops, the long steeps, the rut sections, the brush runs, the trail curve, the water and
//     cabins (place records) and landLie only. groupAt throws if anything asks for an area while one is
//     being laid out.
//   * Picked after the brush runs and the rut sections (which never read this), before the skills
//     features (skillplan.js keeps off these), the posts, the animals and the traffic (their own files).
//   * Where: in order along the trail, up to two splits and then one garden in each group of SLOW_GROUP
//     place slots, SLOW_SPACING of trail parameter from each other and from the last, on straight-ish
//     level trail clear of every place's zone, steep, long steep, rut section, brush run and power line.

// (the base* names: a picker reads the world with no editor section laid over it, land.js "Sections")
import { sideEdgeRocks } from './sidetrailplan.js'; // (the boulders lining a side trail: run into as a garden's)
import { sectionRocks, grandHillZones, flowZones, pickPlaceAt as placeAt, inMushroomField, PLACE_PERIOD, pickSteepDrops as trailSteepDrops, pickLongSteeps as trailLongSteeps, pickRutSections as trailRutSections, cabinDistance, baseWaterAt as waterAt, landLie, baseTrailCurvature as trailCurvature, baseTrailX as trailX, baseTrailDX as trailDX, baseNearestTrail as nearestTrail, groundHeight } from './land.js';
import { pickBrush } from './brushplan.js';
import { hash2i, makeRng, smoothstep } from '../util.js';

const SEED = 51677;
export const SLOW_START = 2400; // no garden or split before this (m of trail parameter): the first stretches stay plain (the tutorial, the first pump track, the stretches the oldest tests ride)
const SLOW_GROUP = 4; // place slots per group
export const SLOW_SPAN = SLOW_GROUP * 520; // m of trail parameter per group (PLACE_PERIOD slots: no top-level value may be read from land.js, the imports are a cycle; the test holds the two equal)
export const SLOW_SPACING = 250; // m of trail parameter between the footprints of two boulder gardens, at the least ...
export const SPLIT_SPACING = 80; // ... and between a split's and any other area's (a split is long: the owner wants more of them, and room is scarce)
const SPLITS_PER_GROUP = 2; // a group of SLOW_GROUP slots holds a garden and up to this many splits
export const SLOW_LEAD = 30; // m of trail of plain tread before an area (its sign stands SLOW_SIGN_LEAD in) ...
export const SLOW_TAIL = 12; // ... and after it
export const SLOW_EASE = 30; // m of trail parameter beyond the footprint over which the tread's own features come back (ordinary)
export const SLOW_SIGN_LEAD = 24; // m of trail before an area (or a ford's water) that its sign stands
const RUN_ON = 300; // m of trail parameter a footprint may run on into the next group
const STEP = 1; // m of trail parameter the picker looks at
const ARC = 0.5; // m of trail between the rows of an area's arc-length table
const GRADE_MAX = 0.12; // the steepest the lie of the land may be along an area (over 4 m) ...
const SPLIT_GRADE = 0.2; // ... along a split (no speed rule in one: its paths are ridden like any tread, tested both ways at 12 and 20 mph)
const BEND_MAX = 1 / 24; // no tighter along an area or 12 m either side of it (no berm of a real corner is lost) ...
const SPLIT_BEND = 1 / 18; // ... a split's, which is long, may bend more (a berm of a corner in it is lost; still no warning sign in it: SIGN_BEND)
const SIGN_BEND = 1 / 17; // ... and none a warning sign would stand for within SIGN_AHEAD after it
const SIGN_AHEAD = 70;
const STRAIGHT = 6; // m of trail either side of a footprint that is held to BEND_MAX as well

// Boulder gardens
// (the owner, 2026-12-01: "make the rock boulder sections twice as long, they are great": asked for 80 to 146 m, twice
// the 40 to 73 measured before; a garden takes as much of that as its room gives, down to BOULDER_MIN. Then "And loosening
// the garden spacing still feels like it would help": GARDEN_SPLIT_SPACING, GARDEN_STEEP, GARDEN_BEND below; docs/features/slowareas.md)
export const BOULDER_LEN = [80, 146]; // m of trail a garden asks for (was [40, 90])
export const BOULDER_MIN = 80; // m of trail: the shortest a garden is laid out, else none in that group (40 until the owner's follow-up, "loosening the garden spacing still feels like it would help")
export const GARDEN_SPLIT_SPACING = 40; // m of trail parameter a garden keeps from a split laid out before it (SPLIT_SPACING the other way round)
export const GARDEN_STEEP = 80; // m of trail parameter before a steep drop's lip that a garden's footprint (and STRAIGHT) keeps clear: 60 m before its sign
export const GARDEN_BEND = 1 / 12; // the tightest a garden's trail may bend (a berm in it is lost), near where it stood before (GARDEN_BEND_NEAR)
export const GARDEN_BEND_NEAR = 45; // m of trail parameter round the old site (BEND_MAX, GARDEN_OLD_MIN) that such a bend may be in
const GARDEN_OLD_MIN = 40; // m: the old shortest garden
const GARDEN_JUMP_CLEAR = 65; // m of trail parameter: a berm jump lies within this of its berm's bend, and the garden's ease (SLOW_EASE + 6) reaches it
const BERM_BEND = 1 / 45; // the trail is bent enough for a berm (land.js BERM_K0)
export const BOULDER_LEG = [10, 12.5]; // m of trail from one swing of the corridor to the next (half its wavelength): at 7 m/s the worst asks 4.6 m/s^2 of the 6 the tread grips with, at 9 m/s 7.6 (too much)
export const BOULDER_AMP = [0.8, 0.95]; // m the corridor's centre line swings either side of the trail's (1.6 to 1.9 m from swing to swing): a gate boulder stands 0.25 to 0.4 m across the centre line
export const BOULDER_HALF = 0.55; // m from the corridor's centre line to the nearest boulder, at the least: a line 1.1 m wide
export const BOULDER_R = [0.35, 0.7]; // m: a boulder's radius (0.7 to 1.4 m across)
export const BOULDER_GAP = 0.9; // m between two boulders, at the least: no walls
export const BOULDER_REACH = 2.7; // m from the centre line that no boulder of the slalom reaches past (a landmark's solids keep 3 m) ...
export const BOULDER_MID = [2, 4]; // how many more boulders stand in the corridor's own way (the owner: "couple more boulders in the trail in the boulder section"), the line still BOULDER_HALF clear
// The flanks: boulders SCATTERED either side, well out (the owner, of the first try, two tight rows: "You built a
// wall on either side.  I meant to just have a them scattered on the sides of the trail and go quite a bit out
// from the trail so it is not easy to just go around all the boulders."). Each one can be steered round; together
// they leave no clear run round the garden.
export const FLANK_IN = 3.0; // m out: where the lines the flanks cover begin (a flank boulder's middle stands no nearer than 0.5 m inside it; the corridor's scatter reaches 2.7) ...
export const FLANK_REACH = 15.5; // ... and the farthest any part of one does (thinning out with distance)
export const FLANK_R = [0.45, 1.25]; // m: a flank boulder's radius (0.9 to 2.5 m across: the bands' boulders 0.58 to 1.25, the scatter beyond and the gap fillers smaller, the scatter bigger further out)
export const FLANK_GAP = 1.5; // m between two flank boulders' surfaces, at the least (and BOULDER_GAP from the corridor's): a board can always be steered between two
export const FLANK_COVER = 11; // m out: every line along the garden from FLANK_IN to here meets a boulder ...
export const FLANK_RUN = 12; // ... within this many metres (world, along the line) of the last one, or of the garden's ends
const FLANK_TRIES = 4; // times the flanks are laid while the builder finds a line running longer than FLANK_RUN clear (the best is kept)

// Trail splits
export const SPLIT_LEN = [150, 280]; // m of trail the two paths run whole (the tapers come on top)
export const SPLIT_TAPER = 12; // m of trail over which the tread forks (and joins again)
export const SPLIT_ISLAND = [1.0, 2.0]; // m: half the island's width (2 to 4 m between the paths)
export const SPLIT_HALF = 0.4; // m: half a path's width (the tread's is 0.8)
export const TREAD = 0.8; // m: the tread's own half width (land.js TRAIL_HALF_WIDTH)
export const SKILLS_PICK = -1; // the path of every split whose lane holds the balance beams (skillplan.js splitBeams): trailLane's pick -1, the -x path, the rider's RIGHT. Everybody's default (pick +1: a respawn, the autopilots, the friends) is the plain path
export const PATH_ROCK_R = [0.35, 0.5]; // m: a boulder's radius on a split's path
export const PATH_SWERVE = 0.55; // m a path's lane moves in toward the island round its boulder ...
export const PATH_SWERVE_HALF = 7; // ... over this many metres of trail either side of it
export const PATH_ROCK_CLEAR = 0.35; // m of the path's tread left clear between the boulder and the path's inner edge (the island's grass beyond)

// Fords
export const FORD_HALF = [5, 8]; // m of trail either side of the crossing that the riffle reaches along the trail
export const FORD_LOW = 0.25; // m the water lies below the tread's level at a ford (the bank eases down to it)
export const FORD_DEEP = 0.08; // m of water over the gravel where the trail crosses (WADE_DEPTH is 0.22)
export const FORD_BANK = 0.12; // the grade the tread eases down into the water at
export const FORD_WIDE = [3, 6]; // m off the trail: the riffle and its gentle bank are whole to the first, the stream's own channel by the second
export const SLAB_PROUD = 0.08; // m a slab's flat top stands above the water
export const SLAB_EDGE = 0.3; // m over which a slab's rim rounds off to the bed
export const SLAB_LEN = [0.45, 0.7]; // m: half a line slab's length along the trail (0.9 to 1.4 m long)
export const SLAB_WIDE = [0.6, 0.85]; // m: half its width across (1.2 to 1.7 m)
export const SLAB_OVERLAP = [0.45, 0.55]; // m each line slab overlaps the last (two rims make 0.6: where they meet the top dips 2.5 cm at most)
export const SLAB_STAGGER = 0.1; // m: the most a line slab's middle is off the centre line (under b - SLAB_EDGE: the centre line rides flat tops)
export const SLAB_IN = 0.6; // m inside the riffle's end where the line begins (the bank comes down to the slabs' tops 1 to 1.4 m in)

function frame(s, out) {
  const dx = trailDX(s);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  out.x = trailX(s);
  out.inv = inv;
  out.dx = dx;
  return out;
}
const _f = { x: 0, inv: 1, dx: 0 };
/** World point d metres to the +x side of the trail at parameter s. */
function worldAt(s, d, out) {
  frame(s, _f);
  out.x = _f.x + _f.inv * d;
  out.z = s - _f.dx * _f.inv * d;
  return out;
}
/** An arc-length table: S[i] is the trail parameter i * ARC metres of trail from s0, for n rows. */
function arcTable(s0, len) {
  const n = Math.ceil(len / ARC) + 1;
  const S = new Float64Array(n);
  S[0] = s0;
  for (let i = 1; i < n; i++) {
    // (midpoint step: a metre of parameter is up to 1.5 m of trail here)
    const dx0 = trailDX(S[i - 1]);
    const mid = S[i - 1] + ARC / 2 / Math.sqrt(1 + dx0 * dx0);
    const dx = trailDX(mid);
    S[i] = S[i - 1] + ARC / Math.sqrt(1 + dx * dx);
  }
  return S;
}
/** Metres of trail from the table's start to parameter s (clamped to the table). */
function tOf(S, s) {
  const n = S.length;
  if (s <= S[0]) return 0;
  if (s >= S[n - 1]) return (n - 1) * ARC;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (S[m] <= s) lo = m;
    else hi = m;
  }
  return (lo + (s - S[lo]) / (S[hi] - S[lo])) * ARC;
}
/** The trail parameter t metres of trail from the table's start. */
function sOf(S, t) {
  const u = Math.max(0, Math.min(S.length - 1.0001, t / ARC));
  const i = Math.floor(u);
  return S[i] + (S[i + 1] - S[i]) * (u - i);
}

// --- The picker -------------------------------------------------------------------------------

export function excluded(lo, top, extra, kind = 'split') {
  const no = [...extra];
  for (let k = Math.floor(lo / PLACE_PERIOD) - 1; k <= Math.ceil(top / PLACE_PERIOD) + 1; k++) {
    const p = placeAt(k);
    if (!p) continue;
    let r = 0;
    let r1 = 0;
    if (p.type === 'mountain') {
      r = 250 + 30;
      r1 = 250 + 8 + 170 + 14 + SLOW_EASE + 4; // (its gap holds its pump track: the zone, its circuit and its sign)
    } else if (p.type === 'greatlake') r = 250 + 30;
    else if (p.type === 'sidewinder') r = p.half + 40;
    else if (p.type === 'meadow') r = p.half * 0.6; // open land: its barn stands within a quarter of that of the middle, its yard 23 m across
    else if (p.type === 'stream') r = p.flat[0] + p.flat[1] + 12; // a ford: its riffle and its sign
    else if (p.type === 'cabin' || p.type === 'lake') r = 0; // (a cabin's yard: cabinDistance below; a lake's shore keeps 5.5 m from the centre line, and the water test below keeps 7)
    else if (p.flat) r = p.flat[0] + 30; // water's level tread and its bridge
    if (r) no.push([p.s0 - r, p.s0 + Math.max(r, r1)]);
    // a stream's gap holds a power line: its pylons stand 14 m out and more, so only the wires' crossing is kept clear
    if (p.type === 'stream') no.push([(2 * k + 1) * (PLACE_PERIOD / 2) - 40, (2 * k + 1) * (PLACE_PERIOD / 2) + 40]);
  }
  for (const d of trailSteepDrops(lo - PLACE_PERIOD, top + PLACE_PERIOD)) no.push([d.s - (kind === 'boulders' ? GARDEN_STEEP : 112), d.s + 60]); // (a steep drop's footprint and sign, and the approach on which friends lead up to its lip to stop and look: buddy.js _ponder; a garden's footprint may end GARDEN_STEEP + STRAIGHT before the lip)
  for (const d of trailLongSteeps(lo - PLACE_PERIOD, top + PLACE_PERIOD)) no.push([d.a - 20, d.b + 20]);
  for (const d of trailRutSections(lo - PLACE_PERIOD, top + PLACE_PERIOD)) no.push([d.a - 20, d.b + 20]);
  for (const z of pickBrush(lo - 2 * PLACE_PERIOD, top + PLACE_PERIOD)) no.push([z.a0 - 20, z.b0 + 20]);
  for (const h of grandHillZones()) no.push([h.a - 20, h.b + 20]); // (a grand hill's hillside)
  for (const f of flowZones()) no.push([f.a - 40, f.b + 20]); // (a flow section and its sign)
  return no;
}

/** One area of `kind` ('boulders' | 'split') in [lo, hi), its footprint ending by top; or null. */
function pickSite(g, kind, lo, hi, top, no, nth = 0) {
  if (hi <= lo) return null;
  const rng = makeRng(hash2i(g, kind === 'split' ? 2 + 7 * nth : 1, SEED));
  const LEN = kind === 'split' ? SPLIT_LEN : BOULDER_LEN;
  const want = LEN[0] + (LEN[1] - LEN[0]) * rng(); // as long as this if there is room
  const extra = kind === 'split' ? 2 * SPLIT_TAPER : 0;
  const free = (s) => no.every(([a, b]) => s < a || s > b);
  const n = Math.floor((top + SIGN_AHEAD + 12 - lo) / STEP) + 1;
  const okLie = new Uint8Array(n); // all but the bend rule
  const K = new Float32Array(n);
  const bendOk = new Uint8Array(n);
  const T = new Float64Array(n + 1); // metres of trail from lo
  const lie = new Float32Array(n + 4);
  for (let i = 0; i < n + 4; i++) lie[i] = landLie(lo + (i - 2) * STEP);
  for (let i = 0; i < n; i++) {
    const s = lo + i * STEP;
    const dx = trailDX(s);
    const per = Math.sqrt(1 + dx * dx);
    T[i + 1] = T[i] + per * STEP;
    const k = (K[i] = trailCurvature(s));
    bendOk[i] = k <= SIGN_BEND ? 1 : 0;
    if (Math.abs(lie[i + 4] - lie[i]) / (4 * STEP * per) > (kind === 'split' ? SPLIT_GRADE : GRADE_MAX) || !free(s)) continue;
    const x = trailX(s);
    if (waterAt(x, s) < 5 || cabinDistance(x, s) < 30) continue; // (the shore at least 5 m from the centre line: a boulder or a path reaches 2.8)
    okLie[i] = 1;
  }
  // metres of trail -> index
  const idxAt = (i0, metres) => {
    let i = i0;
    while (i < n - 1 && T[i] - T[i0] < metres) i++;
    return i;
  };
  const search = (ok, min, old = null) => {
    let best = null;
    let end = 0;
    for (let i = 0; i < n && lo + i * STEP < hi; i += 2) {
      if (!ok[i]) continue;
      if (end <= i) for (end = i; end < n && ok[end]; end++);
      // the footprint: SLOW_LEAD + the area + SLOW_TAIL, and STRAIGHT either side kept straight too (the berm rule)
      const ia = idxAt(i, SLOW_LEAD + STRAIGHT);
      const room = T[end - 1] - T[ia] - SLOW_TAIL - STRAIGHT;
      let len = Math.min(want, room - extra);
      if (len < min) continue;
      let ib = idxAt(ia, len + extra);
      let ie = idxAt(ib, SLOW_TAIL + STRAIGHT);
      if (lo + ie * STEP > top) continue;
      // no bend a warning sign would stand for just beyond it
      let signOk = true;
      for (let j = ie; j < n && T[j] - T[ie] < SIGN_AHEAD; j++) if (!bendOk[j]) signOk = false;
      if (!signOk) continue;
      // (old: where an end of the footprint goes past the old site's, no bend a berm stands in within GARDEN_JUMP_CLEAR
      // beyond it: the garden's ease would take the berm jump at that berm's end)
      if (old) {
        const E = Math.round(GARDEN_JUMP_CLEAR / STEP);
        let clear = true;
        const i0 = idxAt(i, STRAIGHT);
        const i1 = idxAt(ib, SLOW_TAIL);
        const D = Math.round((SLOW_EASE + 6) / STEP); // (the old site's own ease and a jump's fade: berm jumps there were gone already)
        const oa = Math.round((old.a0 - lo) / STEP);
        const ob = Math.round((old.b0 - lo) / STEP);
        if (i0 < oa) for (let j = Math.max(0, i0 - E); j <= Math.min(i0, oa - D) && clear; j++) if (K[j] > BERM_BEND) clear = false;
        if (i1 > ob) for (let j = Math.max(i1, ob + D); j < Math.min(n, i1 + E) && clear; j++) if (K[j] > BERM_BEND) clear = false;
        if (!clear) continue;
      }
      const climb = Math.abs(lie[ib + 2] - lie[ia + 2]) / Math.max(1, T[ib] - T[ia]);
      const score = len / 40 - 4 * climb + 0.5 * (hash2i(i, g + (kind === 'split' ? 7919 * (1 + nth) : 0), SEED) / 4294967296);
      if (!best || score > best.score) best = { score, a: lo + ia * STEP, b: lo + ib * STEP, a0: lo + idxAt(i, STRAIGHT) * STEP, b0: lo + idxAt(ib, SLOW_TAIL) * STEP, len };
    }
    return best;
  };
  const strict = okLie.map((v, i) => (v && K[i] <= (kind === 'split' ? SPLIT_BEND : BEND_MAX) ? 1 : 0));
  let best;
  if (kind === 'split') best = search(strict, LEN[0]);
  else {
    // A garden may run through a bend as tight as GARDEN_BEND (losing its berm), but only near where it would stand
    // under the old bend rule at its old shortest (GARDEN_OLD_MIN): there its ease already kept the tread's own berm
    // jumps away, so none is lost (tested: every berm jump of z 0 to 65000 is where it was).
    const old = search(strict, GARDEN_OLD_MIN);
    if (old) {
      const relaxed = okLie.map((v, i) => {
        const s = lo + i * STEP;
        return v && (K[i] <= BEND_MAX || (K[i] <= GARDEN_BEND && s > old.a0 - GARDEN_BEND_NEAR && s < old.b0 + GARDEN_BEND_NEAR)) ? 1 : 0;
      });
      best = search(relaxed, BOULDER_MIN, old);
    } else best = search(strict, BOULDER_MIN);
  }
  if (!best) return null;
  return kind === 'split' ? buildSplit(g, best, rng) : buildBoulders(g, best, rng);
}

/** m of trail parameter kept between the footprints of two areas of these kinds: SLOW_SPACING between two gardens, SPLIT_SPACING where a split is one of them. */
export const areaSpacing = (k1, k2) => (k1 === 'split' || k2 === 'split' ? SPLIT_SPACING : SLOW_SPACING);
function makeGroup(g, prev) {
  const G0 = g * SLOW_SPAN;
  const lo = Math.max(G0, SLOW_START);
  const hi = G0 + SLOW_SPAN;
  const top = hi + RUN_ON;
  const bases = { split: excluded(lo, top, [], 'split'), boulders: excluded(lo, top, [], 'boulders') };
  const out = [];
  // A garden first, then up to SPLITS_PER_GROUP splits (the owner: "add more trail splits ... And make the
  // split last WAY longer": room for a long one is scarce, so a group may hold two), each kept its
  // spacing from every area already laid out, this group's and the last ones' (a footprint runs on RUN_ON).
  const kinds = [];
  for (let i = 0; i < SPLITS_PER_GROUP; i++) kinds.push('split');
  kinds.push('boulders');
  let nSplit = 0;
  for (const kind of kinds) {
    const no = [...bases[kind]];
    for (const q of [...prev, ...out]) {
      const sp = kind === 'boulders' && q.kind === 'split' ? GARDEN_SPLIT_SPACING : areaSpacing(kind, q.kind); // (a garden laid out after a split keeps less from it; a split keeps SPLIT_SPACING from any garden, so no split moves)
      no.push([q.a0 - sp, q.b0 + sp]);
    }
    const z = pickSite(g, kind, lo, hi, top, no, kind === 'split' ? nSplit : 0);
    if (!z) continue;
    if (kind === 'split') nSplit++;
    out.push(z);
  }
  out.sort((p, q) => p.a - q.a);
  return out;
}

const groups = [];
let building = false;
function groupAt(g) {
  if (g < 0) return [];
  while (groups.length <= g) {
    if (building) throw new Error('slowplan: an area was asked for while one was being laid out (the picker must read nothing that reads it back)');
    building = true;
    try {
      // (the areas of the groups before whose footprints, with their spacing, could reach into this one)
      const prev = [];
      for (let i = Math.max(0, groups.length - 2); i < groups.length; i++) prev.push(...groups[i]);
      const zs = makeGroup(groups.length, prev);
      // (a grand hill took an area that stood in this group: it is kept, unplaced (`was`), so the spacing of every later one is as it was)
      for (const h of grandHillZones()) for (const q of h.slow || []) if (q.g === groups.length) zs.push({ kind: q.kind, was: q.kind, g: q.g, a0: q.a0, b0: q.b0, a: q.a0, s: -Infinity });
      zs.sort((p, q) => p.a - q.a);
      groups.push(zs);
    } finally {
      building = false;
    }
  }
  return groups[g];
}

// --- Boulder gardens -----------------------------------------------------------------------------

/** The corridor's centre line, t metres of trail into garden z (m, + toward +x). */
export function corridorAt(z, t) {
  if (t <= 0 || t >= z.len) return 0;
  const ramp = smoothstep(0, z.leg, t) * (1 - smoothstep(z.len - z.leg, z.len, t));
  return z.amp * ramp * Math.sin((Math.PI * t) / z.leg + z.ph);
}
function buildBoulders(g, site, rng) {
  const { a, b, a0, b0, len } = site;
  const z = { kind: 'boulders', g, a0, a, b, b0, len, s: (a + b) / 2, leg: 0, amp: 0, ph: 0, rocks: [], S: null };
  z.leg = BOULDER_LEG[0] + (BOULDER_LEG[1] - BOULDER_LEG[0]) * rng();
  z.amp = BOULDER_AMP[0] + (BOULDER_AMP[1] - BOULDER_AMP[0]) * rng();
  z.ph = rng() < 0.5 ? 0 : Math.PI;
  z.S = arcTable(a, len + 1);
  const H = BOULDER_HALF;
  // how close boulder (t0, d0, r) comes to the corridor's centre line (sampled every 0.1 m of trail)
  const clearance = (t0, d0, r) => {
    let m = Infinity;
    for (let t = t0 - r - H - 0.6; t <= t0 + r + H + 0.6; t += 0.1) m = Math.min(m, Math.hypot(t - t0, d0 - corridorAt(z, t)));
    return m - r;
  };
  const rocks = [];
  const _w = { x: 0, z: 0 };
  const _n = { s: 0, d: 0 };
  const tryRock = (t0, d0, r, role) => {
    if (t0 - r < 1 || t0 + r > len - 1) return false;
    if (Math.abs(d0) + r > BOULDER_REACH) return false;
    if (clearance(t0, d0, r) < H) return false;
    for (const q of rocks) if (Math.hypot(q.t - t0, q.d - d0) < q.r + r + BOULDER_GAP + 0.2) return false; // (+0.2: measured along the trail's own frame, which a bend squeezes on its inside)
    const w = worldAt(sOf(z.S, t0), d0, _w);
    rocks.push({ t: t0, d: d0, r, role, x: w.x, z: w.z });
    return true;
  };
  /** Is the ground at (t, d) this garden's own, flank-wise: dry, nearer this stretch of trail than any other, clear of a cabin's yard? (Else nobody rides round there anyway, and no boulder goes there.) */
  const own = (t0, d0, margin) => {
    const w = worldAt(sOf(z.S, t0), d0, _w);
    if (waterAt(w.x, w.z) < margin) return false; // (a garden keeps 5 m from water on its centre line, a lake shore may come nearer out here)
    if (cabinDistance(w.x, w.z) < margin + 8) return false;
    nearestTrail(w.x, w.z, _n);
    return Math.abs(_n.d) > Math.abs(d0) - 0.5 - margin && Math.abs(_n.s - sOf(z.S, t0)) < 3 + Math.abs(d0); // (not nearer another stretch of the trail: a bend coming back)
  };
  /** A flank boulder at (t0, d0, r), if one may stand there (not yet placed), else null. */
  const flankAt = (t0, d0, r) => {
    const ad = Math.abs(d0);
    if (t0 - r < 1 || t0 + r > len - 1 || ad < FLANK_IN - 0.5 || ad + r > FLANK_REACH) return null;
    if (ad - r < z.amp + H + 0.6 && clearance(t0, d0, r) < H + 0.4) return null;
    const w = worldAt(sOf(z.S, t0), d0, _w);
    const wx = w.x;
    const wz = w.z;
    for (const q of rocks) if (Math.hypot(q.x - wx, q.z - wz) < q.r + r + (q.role === 'flank' ? FLANK_GAP + 0.05 : BOULDER_GAP + 0.1)) return null; // (in the world: out here a bend's frame is squeezed or stretched by a third)
    if (!own(t0, d0, r + 0.5)) return null;
    return { t: t0, d: d0, r, role: 'flank', x: wx, z: wz };
  };
  const tryFlank = (t0, d0, r) => {
    const q = flankAt(t0, d0, r);
    if (q) rocks.push(q);
    return !!q;
  };
  // a gate at every swing: one boulder on the inside of it, nudging into the tread, and one across the corridor from it
  for (let k = 0; ; k++) {
    const t = z.leg * (k + 0.5 - z.ph / Math.PI); // where sin(pi t / leg + ph) is +-1
    if (t > len) break;
    if (t < z.leg * 0.5) continue;
    const c = corridorAt(z, t);
    const sg = Math.sign(c) || 1;
    for (let tries = 0; tries < 6; tries++) {
      const r = BOULDER_R[0] + (BOULDER_R[1] - BOULDER_R[0]) * rng();
      const dt = (rng() - 0.5) * 1.2;
      if (tryRock(t + dt, c - sg * (H + r + 0.01 + 0.04 * rng()), r, 'gate')) break;
    }
    for (let tries = 0; tries < 6; tries++) {
      const r = BOULDER_R[0] + (BOULDER_R[1] - BOULDER_R[0]) * 0.8 * rng();
      const dt = (rng() - 0.5) * 2.5 + sg * 1.5;
      if (tryRock(t + dt, corridorAt(z, t + dt) + sg * (H + r + 0.05 + 0.25 * rng()), r, 'outer')) break;
    }
  }
  // a couple more in the corridor's own way (the owner: "couple more boulders in the trail in the boulder
  // section"): beside its line, between two gates, the line still BOULDER_HALF clear (tryRock)
  const mids = BOULDER_MID[0] + Math.floor(rng() * (BOULDER_MID[1] - BOULDER_MID[0] + 1));
  for (let i = 0, made = 0; i < 120 && made < mids; i++) {
    const r = BOULDER_R[0] + (BOULDER_R[1] - BOULDER_R[0]) * 0.7 * rng();
    const t = z.leg + rng() * (len - 2 * z.leg);
    const sg = rng() < 0.5 ? -1 : 1;
    if (tryRock(t, corridorAt(z, t) + sg * (H + r + 0.02 + 0.08 * rng()), r, 'mid')) made++;
  }
  // and the flanks: boulders scattered either side from FLANK_IN to FLANK_REACH, thinning out with distance,
  // each FLANK_GAP clear of the next (the owner: "I meant to just have a them scattered on the sides of the trail
  // and go quite a bit out from the trail so it is not easy to just go around all the boulders").
  //   1. Columns along the garden a pitch P apart (under FLANK_RUN in the world, see below), each cut across into
  //      bands a boulder wide from FLANK_IN to FLANK_COVER (each column its own cut: no lines along the trail), one
  //      boulder per band, each half a pitch along from the one inside it: no row, no wall, and any line along the
  //      garden meets about one boulder a pitch. Jittered along and in size.
  //   2. A loose scatter beyond, thinning out to FLANK_REACH.
  //   3. A sweep along the garden: whichever line (FLANK_IN to FLANK_COVER out) would next run FLANK_RUN clear
  //      (a band's boulder that could not stand) gets one as late as it can stand, turned to cover the most
  //      other open lines. (Filling all of it that way, or the longest gaps first, jammed: no room left.)
  const flankR = (ad) => FLANK_R[0] + (FLANK_R[1] - FLANK_R[0]) * Math.min(1, 0.3 * rng() + 0.7 * rng() * Math.min(1, (ad - FLANK_IN) / (FLANK_COVER - FLANK_IN)));
  // the lines: every LD out, a point every LS m of trail; a point is covered inside a boulder, or off the garden's own ground (water, another stretch of trail, a yard)
  const LS = 0.5;
  const LD = 0.2; // m between two lines
  const nT = Math.floor(len / LS) + 1;
  const lineD = [];
  for (const sg of [-1, 1]) for (let ad = FLANK_IN; ad <= FLANK_COVER + 1e-9; ad += LD) lineD.push(sg * ad);
  const nL = lineD.length;
  const PX = new Float64Array(nL * nT);
  const PZ = new Float64Array(nL * nT);
  const along = new Float64Array(nL * nT); // world metres along the line from its start
  const cover = new Uint8Array(nL * nT);
  for (let l = 0; l < nL; l++) {
    for (let i = 0; i < nT; i++) {
      const k = l * nT + i;
      const w = worldAt(sOf(z.S, i * LS), lineD[l], _w);
      PX[k] = w.x;
      PZ[k] = w.z;
      along[k] = i ? along[k - 1] + Math.hypot(w.x - PX[k - 1], w.z - PZ[k - 1]) : 0;
      if (!own(i * LS, lineD[l], 0.3)) cover[k] = 1;
    }
  }
  const mark = (q) => {
    const i0 = Math.max(0, Math.floor((q.t - 3 * q.r - 1) / LS));
    const i1 = Math.min(nT - 1, Math.ceil((q.t + 3 * q.r + 1) / LS));
    for (let l = 0; l < nL; l++) {
      if (Math.abs(lineD[l] - q.d) > 2 * q.r + 0.5) continue;
      for (let i = i0; i <= i1; i++) {
        const k = l * nT + i;
        if (!cover[k] && Math.hypot(PX[k] - q.x, PZ[k] - q.z) < q.r - 0.03) cover[k] = 1;
      }
    }
  };
  // The bands' boulders are spaced in metres along the line 7 m out (a bend stretches the world on its outside and
  // squeezes it on its inside: measured along the middle, the bands at 3 and 11 m see 0.76 to 1.24 of it, and
  // neighbouring bands keep their stagger). Each band is half a pitch on from the last; the one two bands out is a
  // boulder's width plus FLANK_GAP away across, so it may stand level with it.
  const P = 9.2; // m (along the middle line) between two boulders of a band
  const midLine = Math.round((7 - FLANK_IN) / LD);
  /** The longest run (world metres along a line FLANK_IN to FLANK_COVER out) that a board (0.15 m) rides clear of every boulder, off the garden's own ground counting as in the way: as the test measures it, on this coarser grid. */
  const hit = new Uint8Array(nL * nT);
  const worstRun = () => {
    hit.set(base);
    for (const q of rocks) {
      const i0 = Math.max(0, Math.floor((q.t - 3 * q.r - 1) / LS));
      const i1 = Math.min(nT - 1, Math.ceil((q.t + 3 * q.r + 1) / LS));
      for (let l = 0; l < nL; l++) {
        if (Math.abs(lineD[l] - q.d) > 2 * q.r + 0.6) continue;
        for (let i = i0; i <= i1; i++) {
          const k = l * nT + i;
          if (!hit[k] && Math.hypot(PX[k] - q.x, PZ[k] - q.z) < q.r + 0.1) hit[k] = 1;
        }
      }
    }
    let worst = 0;
    for (let l = 0; l < nL; l++) {
      let c = l * nT;
      for (let i = 1; i < nT; i++) {
        const k = l * nT + i;
        if (!hit[k] && i < nT - 1) continue;
        worst = Math.max(worst, along[k] - along[c]);
        c = k;
      }
    }
    return worst;
  };
  // (A longer garden meets more chances of a line the sweep had to give up on: since the owner's "make the rock boulder
  // sections twice as long", the bands, scatter and sweep are laid again, up to FLANK_TRIES times, while the builder's
  // own measure finds a line running more than FLANK_RUN + 0.5 clear, and the best try is kept (in z 0 to 31200 half the
  // gardens keep the first; up to 375 ms of Node a group, 600 for the 134 m garden at s 49494).)
  const nPre = rocks.length; // (the corridor's gates and 'mid' ones stay)
  const base = cover.slice();
  let best = null;
  for (let attempt = 0; attempt < FLANK_TRIES; attempt++) {
    if (attempt) {
      rocks.length = nPre;
      cover.set(base);
    }
    for (const sg of [-1, 1]) {
      const ml = ((sg < 0 ? 0 : nL / 2) + midLine) * nT;
      const tAt = (m) => {
        let i = 0;
        while (i < nT - 1 && along[ml + i] < m) i++;
        return i && along[ml + i] > along[ml + i - 1] ? (i - 1 + (m - along[ml + i - 1]) / (along[ml + i] - along[ml + i - 1])) * LS : i * LS;
      };
      const total = along[ml + nT - 1];
      const m0 = 1.5 + rng() * 0.4 * P;
      let h0 = 0.5 + 0.6 * rng(); // (the first band's half width wanders from column to column: it moves the rest across, a little at a time)
      // column by column along the garden (one boulder per band in each), each column cut into bands of its own
      // random widths, so the bands' boulders do not stand in lines along the trail either
      for (let k = -1 - Math.floor(m0 / P); ; k++) {
        if (m0 + k * P > total + 2 + P) break;
        let lo = FLANK_IN - 0.15 - 0.2 * rng();
        for (let j = 0; lo < FLANK_COVER; j++) {
          const h = j ? 0.94 + 0.18 * rng() : (h0 = Math.max(0.5, Math.min(1.1, h0 + 0.5 * (rng() - 0.5)))); // half the band's width: the first's anything (see h0), the others' over 0.935 (a boulder two bands out, level along, is FLANK_GAP clear across: 2 h of the band between)
          const dC = lo + h;
          lo = dC + h;
          const r = Math.min(FLANK_R[1], h + 0.08 + 0.05 * rng());
          const m = m0 + (k + (j % 2) * 0.5) * P + 1.6 * (rng() - 0.5);
          if (m > total + 2 || m < -2) continue;
          const t = Math.max(1 + r, Math.min(len - 1 - r, tAt(m)));
          const slack = Math.max(0, r - 0.07 - h);
          // (where it cannot stand, a little along either way: up to 2 m, the run's slack)
          for (let tries = 0; tries < 9; tries++) {
            const dt = Math.ceil(tries / 2) * (tries % 2 ? 1 : -1) * (0.4 + 0.1 * rng());
            if (tryFlank(Math.max(1 + r, Math.min(len - 1 - r, t + dt)), sg * (dC + (rng() - 0.5) * slack), r)) break;
          }
        }
      }
    }
    for (const sg of [-1, 1]) {
      const n0 = Math.round(len / 12);
      for (let i = 0, made = 0; i < n0 * 10 && made < n0; i++) {
        const ad = FLANK_COVER + (FLANK_REACH - FLANK_R[1] - FLANK_COVER) * rng() ** 1.3;
        const r = flankR(ad);
        if (tryFlank(r + 1 + rng() * (len - 2 - 2 * r), sg * ad, r)) made++;
      }
    }
    for (const q of rocks) mark(q);
    const RUN_T = FLANK_RUN - 1.2; // (the builder's own target: the test samples the world more finely, with a board's radius)
    const gaveUp = new Int32Array(nL).fill(-1); // per line: the point up to which it was given up (no boulder could stand there)
    for (let it = 0; it < 1000; it++) {
      // each line's deadline: the first point where the run since its last cover (or its start) passes RUN_T; the earliest of all
      let L = -1;
      let dl = nT;
      let lc = -1;
      for (let l = 0; l < nL; l++) {
        let c = gaveUp[l];
        for (let i = c + 1; i < dl; i++) {
          const k = l * nT + i;
          if (cover[k]) {
            c = i;
            continue;
          }
          if (along[k] - (c < 0 ? 0 : along[l * nT + c]) > RUN_T) {
            L = l;
            dl = i;
            lc = c;
            break;
          }
        }
      }
      if (L < 0) break;
      // the latest point of that run (from up to 2 m before the deadline) where a boulder covering line L may stand,
      // its middle moved across to cover the most other lines still open there
      let placed = null;
      const back = Math.floor(rng() * 2 / LS);
      const order = [];
      for (let i = dl - back; i > lc; i--) order.push(i);
      for (let i = dl - back + 1; i <= dl; i++) order.push(i);
      const late = []; // (the last resort: up to 2.5 m past the deadline, a run a little long rather than a hole)
      for (let i = dl + 1; i < Math.min(nT, dl + 2.5 / LS); i++) late.push(i);
      // (and if none fits, a smaller one: down to FLANK_R[0], which squeezes in between the corridor's scatter and the bands)
      for (const [where, small] of [[order, false], [order, true], [late, false], [late, true]]) {
        for (const i of where) {
          const r = small ? FLANK_R[0] + 0.1 * rng() : flankR(Math.abs(lineD[L]));
          let score = -1;
          for (const f of [-0.7, -0.35, 0, 0.35, 0.7]) {
            const q = flankAt(i * LS, lineD[L] + f * (r - 0.1), r);
            if (!q) continue;
            let sc = rng() * 0.5;
            for (let l = 0; l < nL; l++) if (Math.abs(lineD[l] - q.d) < r - 0.05 && !cover[l * nT + i]) sc++;
            if (sc > score) {
              score = sc;
              placed = q;
            }
          }
          if (placed) break;
        }
        if (placed) break;
      }
      if (placed) {
        rocks.push(placed);
        mark(placed);
      } else {
        gaveUp[L] = dl; // (a hole: the test finds any)
      }
    }
    const worst = worstRun();
    if (!best || worst < best.worst) best = { worst, rocks: rocks.slice(nPre) };
    if (worst <= FLANK_RUN + 0.5) break; // (the test allows FLANK_RUN + 1)
  }
  rocks.length = nPre;
  rocks.push(...best.rocks);
  // the corridor's scatter, either side out to BOULDER_REACH (last: the flanks' boulders nearest it come first, they cover the lines 3 m out)
  const fill = Math.round(len / 3.5);
  for (let i = 0, made = 0; i < fill * 30 && made < fill; i++) {
    const r = BOULDER_R[0] * 0.8 + (BOULDER_R[1] - BOULDER_R[0] * 0.8) * rng();
    const t = 1 + rng() * (len - 2);
    const d = (rng() < 0.5 ? -1 : 1) * (1.4 + rng() * 1.3);
    if (tryRock(t, d, r, 'fill')) made++;
  }
  rocks.sort((p, q) => p.t - q.t);
  const w = { x: 0, z: 0 };
  for (const q of rocks) {
    q.s = sOf(z.S, q.t);
    worldAt(q.s, q.d, w);
    q.x = w.x;
    q.z = w.z;
    q.seed = rng(); // (the picture: which shape, how it is turned, how tall)
  }
  z.rocks = rocks;
  return z;
}

// --- Trail splits ------------------------------------------------------------------------------

function buildSplit(g, site, rng) {
  const { a, b, a0, b0, len } = site;
  const z = { kind: 'split', g, a0, a, b, b0, len, L: len + 2 * SPLIT_TAPER, s: (a + b) / 2, island: 0, S: null, rocks: [], swerves: [], skills: SKILLS_PICK };
  z.island = SPLIT_ISLAND[0] + (SPLIT_ISLAND[1] - SPLIT_ISLAND[0]) * rng();
  z.S = arcTable(a, z.L + 1);
  const rocks = [];
  // A boulder on each path (the owner: "put a boulder or two in the middle of splits to make it harder"),
  // two on a long split's plain path: on the path's outer half, so whoever rides its middle meets it.
  // Its lane (trailLane) swerves in toward the island round it, PATH_SWERVE over PATH_SWERVE_HALF either
  // way: PATH_ROCK_CLEAR of the path's tread stays clear beside it, and the island's grass beyond. Solid
  // like a garden's (boulderCollide: into it faster than CRASH_TREE is a fall, 'rock'); nothing drags.
  const whole = [SPLIT_TAPER + PATH_SWERVE_HALF + 4, z.L - SPLIT_TAPER - PATH_SWERVE_HALF - 4];
  const c = z.island + SPLIT_HALF; // (a path's middle, once forked)
  for (const sg of [-SKILLS_PICK, SKILLS_PICK]) {
    const n = sg === SKILLS_PICK || len < 200 ? 1 : 2;
    const share = (whole[1] - whole[0]) / n;
    for (let i = 0; i < n; i++) {
      const t = whole[0] + share * (i + 0.25 + 0.5 * rng());
      const r = PATH_ROCK_R[0] + (PATH_ROCK_R[1] - PATH_ROCK_R[0]) * rng();
      rocks.push({ t, d: sg * (c - SPLIT_HALF + PATH_ROCK_CLEAR + r), r, role: 'path', pick: sg });
      z.swerves.push({ t, pick: sg });
    }
  }
  // a few low rocks in the middle of the island (solid: ridden into across the island, a rock), clear of the swerves
  const n = 2 + Math.floor(rng() * 3);
  for (let i = 0, tries = 0; i < n && tries < 30; tries++) {
    const r = 0.18 + 0.14 * rng();
    const t = SPLIT_TAPER + 6 + rng() * (len - 12);
    const room = z.island - 0.45 - r; // at least 0.45 m from the paths' inner edges
    if (room <= 0) break;
    const d = (rng() * 2 - 1) * room;
    if (rocks.some((q) => Math.hypot(q.t - t, q.d - d) < q.r + r + 1.5)) continue;
    if (z.swerves.some((q) => Math.abs(q.t - t) < PATH_SWERVE_HALF + 2)) continue;
    rocks.push({ t, d, r, role: 'island' });
    i++;
  }
  rocks.sort((p, q) => p.t - q.t);
  const w = { x: 0, z: 0 };
  for (const q of rocks) {
    q.s = sOf(z.S, q.t);
    worldAt(q.s, q.d, w);
    q.x = w.x;
    q.z = w.z;
    q.seed = rng();
  }
  z.rocks = rocks;
  return z;
}
/** Where path `pick`'s lane of split z is, t metres of trail from its start (z.a): writes out.s (trail parameter), out.d (m off the centre line), out.x, out.z (world). */
export function splitLanePoint(z, t, pick, out = {}) {
  out.s = sOf(z.S, t);
  out.d = (pick < 0 ? -1 : 1) * splitW(z, t) * (z.island + SPLIT_HALF) + splitSwerve(z, t, pick);
  worldAt(out.s, out.d, out);
  return out;
}
/** How far path `pick`'s lane is moved in toward the island t metres of trail into split z, round its boulders (m, + toward +x). */
export function splitSwerve(z, t, pick) {
  const sg = pick < 0 ? -1 : 1;
  let off = 0;
  for (const q of z.swerves) {
    if (q.pick !== sg) continue;
    const x = Math.abs(t - q.t) / PATH_SWERVE_HALF;
    if (x < 1) off -= sg * PATH_SWERVE * 0.5 * (1 + Math.cos(Math.PI * x));
  }
  return off;
}
/** How far the split is forked, t metres of trail from its start: 0 one tread, 1 two paths. */
function splitW(z, t) {
  return smoothstep(0, SPLIT_TAPER, t) * (1 - smoothstep(z.L - SPLIT_TAPER, z.L, t));
}
const _sh = { w: 0, c: 0, rw: TREAD, island: 0 };
/** The split's shape at trail parameter s: w (0..1), c (m from the centre line to each path's middle), rw (a path's half width). */
export function splitShape(s, out = _sh) {
  out.w = out.c = 0;
  out.rw = TREAD;
  out.island = 0;
  const z = splitZone(s);
  if (!z || s <= z.a || s >= z.b) return out;
  const w = splitW(z, tOf(z.S, s));
  out.w = w;
  out.c = w * (z.island + SPLIT_HALF);
  out.rw = TREAD - (TREAD - SPLIT_HALF) * w;
  out.island = z.island;
  return out;
}
/**
 * How far from the tread a point |d| metres off the centre line at s is, as the ordinary trail's |d|
 * would read (0.8 is the edge): in a split, measured from the nearer path. `ad` is returned unchanged
 * anywhere else.
 */
function splitTread(s, ad) {
  const z = splitZone(s);
  if (!z || s <= z.a || s >= z.b) return ad;
  const w = splitW(z, tOf(z.S, s));
  if (w <= 0) return ad;
  const c = w * (z.island + SPLIT_HALF);
  const rw = TREAD - (TREAD - SPLIT_HALF) * w;
  return Math.max(0, TREAD + Math.abs(ad - c) - rw);
}
// --- Fords -------------------------------------------------------------------------------------

/**
 * The ford of stream place p: { s0 (the crossing), half (m of trail the riffle reaches either way), top
 * (the slabs' flat tops), slabs: [{ s, t, d, x, z, a, b, yaw, sin, cos, h, seed }], S (arc table from
 * s0 - half - 4) }. Built from the place record alone, kept on it.
 */
export function fordOf(p) {
  if (!p || p.type !== 'stream') return null;
  if (p.ford) return p.ford;
  const rng = makeRng(hash2i(p.k, 991, SEED));
  const half = FORD_HALF[0] + (FORD_HALF[1] - FORD_HALF[0]) * rng();
  const t0 = half + 4;
  const S = arcTable(p.s0 - 30, 60); // (60 m of trail from 30 m of parameter before the crossing: more than a riffle needs)
  const tc = tOf(S, p.s0); // the crossing, in metres of the table
  const top = p.water + SLAB_PROUD;
  const flat = half - (FORD_LOW + FORD_DEEP) / FORD_BANK; // the bed is flat within this of the crossing
  const slabs = [];
  const add = (t, d, a, b, role, turn = 0.5) => {
    const s = sOf(S, tc + t);
    const dx = trailDX(s);
    const inv = 1 / Math.sqrt(1 + dx * dx);
    const yaw = Math.atan(dx) + (rng() - 0.5) * turn;
    slabs.push({ type: 'slab', role, s, t, d, x: trailX(s) + inv * d, z: s - dx * inv * d, a, b, yaw, sin: Math.sin(yaw), cos: Math.cos(yaw), top, h: FORD_DEEP + SLAB_PROUD, seed: rng(), variant: rng() }); // (h: what it stands over the gravel, as a rock's height: physics.js _meet)
  };
  // the line (the owner: "the rocks need to be closer together all the way across like you could actually
  // ride over them"): slab after slab from bank to bank, each overlapping the last by SLAB_OVERLAP so their
  // rims meet high (the top dips a centimetre or two between two, never down to the gravel), staggered only
  // a little either side of the centre line. It begins SLAB_IN inside the riffle's end, where the bank is
  // still above the slabs' tops, so the first slab's flat meets the bank coming down to it: nothing to roll onto.
  // (The riffle is centred on the stream's own line, which wanders: land.js waterAt measures it as below,
  // from the record and the trail curve alone, so its two ends are found the same way here.)
  const riffle = (tt) => {
    const s = sOf(S, tc + tt);
    const dx = trailDX(s);
    return Math.abs(s - p.s0 - p.amp * Math.sin((trailX(s) - p.x0) / p.wave)) * Math.sqrt(1 + dx * dx) - half;
  };
  let tA = 0;
  while (tA > -half - 6 && riffle(tA) < -SLAB_IN) tA -= 0.05;
  let tB = 0;
  while (tB < half + 6 && riffle(tB) < -SLAB_IN) tB += 0.05;
  let a = SLAB_LEN[0] + (SLAB_LEN[1] - SLAB_LEN[0]) * rng();
  let t = tA + a;
  for (;;) {
    const b = SLAB_WIDE[0] + (SLAB_WIDE[1] - SLAB_WIDE[0]) * rng();
    add(t, (rng() * 2 - 1) * SLAB_STAGGER, a, b, 'line', 0.24);
    if (t + a >= tB) break;
    const a1 = SLAB_LEN[0] + (SLAB_LEN[1] - SLAB_LEN[0]) * rng();
    t += a + a1 - (SLAB_OVERLAP[0] + (SLAB_OVERLAP[1] - SLAB_OVERLAP[0]) * rng());
    a = a1;
  }
  // and some beside the line, further out in the riffle
  const extra = 2 + Math.floor(rng() * 3);
  for (let i = 0, tries = 0; i < extra && tries < 20; tries++) {
    const ea = 0.35 + 0.25 * rng();
    const eb = 0.45 + 0.3 * rng();
    const et = (rng() * 2 - 1) * (flat - ea - 0.2);
    const ed = (rng() < 0.5 ? -1 : 1) * (1.9 + rng() * 0.6); // (clear of the line's wider slabs)
    if (slabs.some((q) => Math.abs(q.t - et) < q.a + ea + 0.3 && Math.abs(q.d - ed) < q.b + eb + 0.3)) continue;
    add(et, ed, ea, eb, 'side');
    i++;
  }
  p.ford = { k: p.k, s0: p.s0, half, flat, top, water: p.water, slabs, S, tc, t0 };
  return p.ford;
}
const placeNear = (s) => placeAt(Math.round(s / PLACE_PERIOD));
/** The ford whose riffle (and `margin` m of trail parameter more) covers s, or null. */
export function fordNear(s, margin = 0) {
  const p = placeNear(s);
  if (!p || p.type !== 'stream') return null;
  const f = fordOf(p);
  return Math.abs(s - f.s0) < f.half + 4 + margin ? f : null;
}
/** Every ford whose crossing lies in [s0, s1), in order. */
export function trailFords(s0, s1, out = []) {
  for (let k = Math.max(1, Math.ceil(s0 / PLACE_PERIOD - 0.5)); (k - 0.5) * PLACE_PERIOD < s1 + 60; k++) {
    const p = placeAt(k);
    if (p && p.type === 'stream' && p.s0 >= s0 && p.s0 < s1) out.push(fordOf(p));
  }
  return out;
}
/**
 * How far a slab's top stands over `ground` at (x, z): 0 off every slab, the full height on its flat top,
 * rounding off over SLAB_EDGE at its rim. If `out` is given and a slab is there, out.ob is the slab.
 */
export function slabAt(x, z, ground, out) {
  const f = fordNear(z, 2);
  if (!f) return 0;
  let best = 0;
  for (const q of f.slabs) {
    const ex = x - q.x;
    const ez = z - q.z;
    if (Math.abs(ez) > q.a + q.b || Math.abs(ex) > q.a + q.b) continue;
    const u = Math.abs(ex * q.sin + ez * q.cos); // along it
    const v = Math.abs(ex * q.cos - ez * q.sin); // across it
    if (u >= q.a || v >= q.b) continue;
    // a rounded rectangle: flat inside, its rim falling away over the last SLAB_EDGE (a smooth ramp, never a step)
    const e = Math.min(1 - smoothstep(q.a - SLAB_EDGE, q.a, u), 1 - smoothstep(q.b - SLAB_EDGE, q.b, v));
    const y = (q.top - ground) * e;
    if (y > best) {
      best = y;
      if (out) out.ob = q;
    }
  }
  return best;
}

// --- Asking about them -------------------------------------------------------------------------

/** Every boulder garden whose middle is in [s0, s1), in order. */
export function trailBoulders(s0, s1, out = [], all = false) {
  return listKind('boulders', s0, s1, out, all);
}
/** (the pickers' lists: every one, those left out of a mushroom field included; land.js pickPlaceAt) */
export const pickBoulders = (s0, s1, out = []) => trailBoulders(s0, s1, out, true);
export const pickSplits = (s0, s1, out = []) => trailSplits(s0, s1, out, true);
/** Every trail split whose middle is in [s0, s1), in order. */
export function trailSplits(s0, s1, out = [], all = false) {
  return listKind('split', s0, s1, out, all);
}
/** An area that would stand in a mushroom field (land.js pickPlaceAt): laid out in the chain, left out of the world. */
const away = (z) => z.out ?? (z.out = !z.was && inMushroomField(z.a0, z.b0));
function listKind(kind, s0, s1, out, all = false) {
  for (let g = Math.max(0, Math.floor(s0 / SLOW_SPAN) - 1); g * SLOW_SPAN < s1; g++) {
    for (const z of groupAt(g)) if (!z.was && (all || !away(z)) && z.kind === kind && z.s >= s0 && z.s < s1) out.push(z);
  }
  return out;
}
/** The garden or split whose footprint, widened by `margin` m of trail parameter, holds s; or null. */
export function slowZone(s, margin = 0, all = false) {
  const g = Math.floor(s / SLOW_SPAN);
  for (let i = g + (s + margin >= (g + 1) * SLOW_SPAN ? 1 : 0); i >= g - 1; i--) {
    for (const z of groupAt(i)) if (!z.was && (all || !away(z)) && s >= z.a0 - margin && s <= z.b0 + margin) return z;
  }
  return null;
}
/** The split whose path holds s (its footprint, widened by margin), or null. */
export function splitZone(s, margin = 0) {
  const z = slowZone(s, margin);
  return z && z.kind === 'split' ? z : null;
}
/** 1 on a garden's or a split's footprint, easing to 0 over SLOW_EASE beyond it: land.js ordinary() is at most 1 less this. */
export function slowHold(s, all = false) {
  const z = slowZone(s, SLOW_EASE, all);
  return z ? 1 - smoothstep(0, SLOW_EASE, Math.max(z.a0 - s, s - z.b0)) : 0;
}

/** 1 on a garden's or a split's footprint, easing to 0 over STRAIGHT beyond it: no berm there (land.js bermAllowed; within STRAIGHT of it the trail bends no tighter than BEND_MAX anyway). */
export function slowCore(s) {
  const z = slowZone(s, STRAIGHT);
  return z ? 1 - smoothstep(0, STRAIGHT, Math.max(z.a0 - s, s - z.b0)) : 0;
}
/**
 * Where across the trail (m, + toward +x, as nearestTrail's d) somebody following it should ride at
 * trail parameter s: the corridor's centre line in a boulder garden, the middle of one path of a
 * split (`pick` > 0 the +x path, < 0 the other), 0 anywhere else.
 */
export function trailLane(s, pick = 1) {
  const z = slowZone(s);
  if (!z || s <= z.a || s >= z.b) return 0;
  const t = tOf(z.S, s);
  if (z.kind === 'boulders') return corridorAt(z, t);
  return (pick < 0 ? -1 : 1) * splitW(z, t) * (z.island + SPLIT_HALF) + splitSwerve(z, t, pick);
}

/** How sharply the lane (trailLane) bends at s (1/m), the most anywhere in the area: 0 outside one. physics.js trailAim shortens the look-ahead for it, as for a bend. */
export function laneBend(s) {
  const z = slowZone(s, 10);
  if (!z) return 0;
  return z.kind === 'boulders' ? z.amp * (Math.PI / z.leg) ** 2 : Math.max((6 * (z.island + SPLIT_HALF)) / (SPLIT_TAPER * SPLIT_TAPER), 0.5 * PATH_SWERVE * (Math.PI / PATH_SWERVE_HALF) ** 2);
}
const NO_ROCKS = Object.freeze([]);
/**
 * The boulders as something to run into: same contract as Forest.collide (null, or `out` filled with
 * the outward normal and depth for a circle of `radius` at (x, z)). The garden's and the island rocks.
 */
export function boulderCollide(x, z, radius, out) {
  const zn = slowZone(z, 4);
  const R = zn ? zn.rocks : sectionRocks(); // (an editor section's own boulders, land.js "Sections": never inside a garden or a split, so one list or the other)
  const S = zn ? NO_ROCKS : sideEdgeRocks(z); // (and the boulders lining a side trail, sidetrailplan.js: never near a garden or a split either)
  for (let i = 0, n = R.length + S.length; i < n; i++) {
    const q = i < R.length ? R[i] : S[i - R.length];
    const ex = x - q.x;
    const ez = z - q.z;
    const rr = q.r + radius;
    if (Math.abs(ez) > rr || Math.abs(ex) > rr) continue;
    const d2 = ex * ex + ez * ez;
    if (d2 >= rr * rr) continue;
    const d = Math.sqrt(d2) || 1e-6;
    out.nx = ex / d;
    out.nz = ez / d;
    out.depth = rr - d;
    out.rock = q;
    return out;
  }
  return null;
}
/** How far (x, z) is from the nearest boulder's surface (a garden's, a split island's), Infinity where there is none near. Nothing grows inside one. */
export function rockDistance(x, z) {
  const zn = slowZone(z, 6);
  let best = Infinity;
  for (const q of zn ? zn.rocks : sectionRocks()) {
    if (Math.abs(z - q.z) > 6) continue;
    best = Math.min(best, Math.hypot(x - q.x, z - q.z) - q.r);
  }
  return best;
}
/**
 * How tall boulder q stands over the ground at its centre (m): its crown. groundcover.js draws it this
 * tall; physics.js holds a rider's leaning body against it (only a part lower than this hits it).
 */
export function boulderTall(q) {
  return q.r * (1.3 + 0.5 * ((q.seed * 3.7) % 1)) * (q.role === 'island' ? 0.7 : q.role === 'flank' ? 0.75 : 1); // (a flank boulder is broad, up to 2.3 m across: lower, 1 to 1.4 radii)
}
/** The world height of boulder q's crown (cached on the record: one ground sample, the first time a body comes near). */
export function boulderTop(q) {
  if (q.top === undefined) q.top = groundHeight(q.x, q.z) + boulderTall(q);
  return q.top;
}
/** boulderCollide for a body part at world height y: only a boulder whose crown stands above y (physics.js "Body"). Deepest hit. */
export function boulderCollideAbove(x, z, radius, y, out) {
  const zn = slowZone(z, 4);
  let hit = null;
  const R = zn ? zn.rocks : sectionRocks();
  const S = zn ? NO_ROCKS : sideEdgeRocks(z); // (as boulderCollide)
  for (let i = 0, n = R.length + S.length; i < n; i++) {
    const q = i < R.length ? R[i] : S[i - R.length];
    const ex = x - q.x;
    const ez = z - q.z;
    const rr = q.r + radius;
    if (Math.abs(ez) > rr || Math.abs(ex) > rr) continue;
    const d2 = ex * ex + ez * ez;
    if (d2 >= rr * rr) continue;
    const d = Math.sqrt(d2) || 1e-6;
    if ((hit && rr - d <= out.depth) || boulderTop(q) <= y) continue;
    out.nx = ex / d;
    out.nz = ez / d;
    out.depth = rr - d;
    out.rock = q;
    hit = out;
  }
  return hit;
}
/** A collider for lists of them (main.js: the ragdoll's). physics.js runs every board into the boulders itself, so it skips this one (`board: false`). */
export const BOULDERS = { kind: 'rock', board: false, collide: boulderCollide, collideAbove: boulderCollideAbove };

/** The slow area a rider at s is coming to or is in, starting within `ahead` m of parameter; or null. { kind, a (where it starts), b (where it ends), v (how fast followers take it) }. */
const _ah = { kind: '', a: 0, b: 0 };
export function slowAhead(s, ahead = 40) {
  const f = fordNear(s, ahead);
  if (f && s < f.s0 + f.half + 1) {
    _ah.kind = 'ford';
    _ah.a = f.s0 - f.half - 1;
    _ah.b = f.s0 + f.half + 1;
    return _ah;
  }
  const z = slowZone(s, ahead);
  if (!z || s > z.b || z.a - s > ahead) return null;
  _ah.kind = z.kind;
  _ah.a = z.a;
  _ah.b = z.b;
  return _ah;
}

const _nt = { s: 0, d: 0 };
/** True where (x, z) is in a garden, a split or a ford (within `margin` metres more along the trail, and 4 m either side of the tread's reach): nobody is put there. */
export function inSlow(x, z, margin = 0) {
  const zn = slowZone(z, margin + 40);
  const f = fordNear(z, margin + 10);
  if (!zn && !f) return false;
  nearestTrail(x, z, _nt);
  if (f && Math.abs(_nt.s - f.s0) < f.half + 2 + margin && Math.abs(_nt.d) < 8) return true;
  const q = slowZone(_nt.s, margin);
  if (!q || _nt.s <= q.a - margin || _nt.s >= q.b + margin) return false;
  return Math.abs(_nt.d) < 3 + 4 || (q.kind === 'boulders' && rockDistance(x, z) < 1 + margin / 4); // (a garden's flank boulders stand out to FLANK_REACH, among the trees: nobody inside or against one)
}
