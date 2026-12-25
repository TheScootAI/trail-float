// The ring world: where it is seen from, and the shape of what stands there (docs/features/ringworld.md).
//
// The owner: "What if at some point you come to a place where it is like you are on a ring world like in halo?", then, with a
// picture: "I think it would go straight up.  Like this."
//
// A test spot: it is there only on a ride that picked Start at "Ring world" (main.js; src/world/ringworld.js draws it). Nothing here
// touches the land: the place is the first long view (vistaplan.js), whose forest is open already, from the rise past the foot of the
// mountain where the trail is seen going down and away over the hills.
//
// The band is the inside of a ring RADIUS m in radius and WIDE m across, seen from its own floor, so it does by itself what the eye
// expects of one: at an elevation e it is 2 R sin(e) away, it fills the valley at its foot, narrows as it climbs and goes out of the top
// of the view. It is so far away that it is drawn as a part of the sky, by direction alone: it stands still whatever the camera does.
// tools/ring_bake.py paints the picture with the same numbers (tests/ringworld.test.mjs holds the two together).
// No three.js, no DOM (tests).
import { rollAt, ROLL_FIRST } from './vistaplan.js';
import { sweepLine } from './land.js';
import { smoothstep } from '../util.js';

export const RADIUS = 40000; // m
export const WIDE = 4400; // m across
export const MARGIN = 1.12; // the picture's width over the band's: room for the thin air along its rims
export const TH0 = 1; // degrees round the ring at the picture's foot ...
export const TH1 = 84; // ... and at its top (seen half as many degrees up)
export const TH_END = 150; // ... the strip goes on to here (the picture backwards), fading (FADE_UP)
export const EYE_X = 220; // m the eye stands to the +x side of the band's middle
export const RING_AZ = -4; // degrees from +z (the way the trail runs) toward +x: where the trail goes out of sight, seen from the rise, and clear of the speed at the top of the screen
export const FADE_UP = [0.86, 0.96]; // the height (the sine of the elevation) over which the band fades out, far over anything the camera shows
/** The planet and the moon behind it: bearing and elevation of the middle, and radius, in degrees. */
export const PLANET = { az: -21.5, el: 12, r: 10.5 };
export const MOON = { az: 32, el: 17, r: 2.2 };

export const PAST_FOOT = 270; // m of z past the foot of the long view's mountain: the brow of the rise the trail comes over
const IN = [-110, 0]; // m of z about the lookout over which it appears (the forest opens there) ...
// The way out. The owner: "so it seems like it just fades away?  Maybe you should go into a tree heavy area so you loose site of the horizon
// and that is when you fade it away?" The long view's land is open to its end and a mushroom field beyond, so a ride that picked the ring has
// a wood of its own (ringWood; land.js setWood), right across the open land where the trail goes down into the hollow past the lake, and
// along its sides. The ring is all there wherever the sky is open; it only ever goes inside the wood. (m of z before the open land's end.)
export const WOOD = [315, 120]; // the wood over the trail
const OUT = [235, 180]; // over which it goes, deep in it
export const WOOD_SIDE = [540, 820]; // m either side of the trail's line: the wood along the sides (the open land is 540 m wide)
const SIDE = [650, 730]; // ... and over which it goes there
const EDGE = 8; // m over which the wood thickens

export const RING_TILT = 0.17; // radians the camera is tipped up with all of it there: the picture ends 20 degrees up otherwise, and the ring has only begun

let spot;
/** The one ring world: { kind: 'ring', s (where Start at leads: the brow), a / b (the z it is seen between) }, or null. */
export function ringSpot() {
  if (spot !== undefined) return spot;
  const v = rollAt(ROLL_FIRST);
  return (spot = v && { kind: 'ring', s: v.foot + PAST_FOOT, a: v.s + IN[0], b: v.b - OUT[1], top: v.s, end: v.b });
}
/** The ring world, if its `s` lies in [s0, s1) (checkpoints.js). */
export function trailRings(s0, s1) {
  const r = ringSpot();
  return r && r.s >= s0 && r.s < s1 ? [r] : [];
}
/** 0..1 how much of the ring world is seen from (x, z): all of it over the open land, none in the forest either end. Where the camera is, never time. */
export function ringView(x, z) {
  const r = ringSpot();
  if (!r || z <= r.a || z >= r.b) return 0;
  const along = smoothstep(r.a, r.top + IN[1], z) * (1 - smoothstep(r.end - OUT[0], r.b, z));
  return along > 0 ? along * (1 - smoothstep(SIDE[0], SIDE[1], Math.abs(x - sweepLine(z)))) : 0;
}
const band = (a, b, v) => smoothstep(a - EDGE, a, v) * (1 - smoothstep(b, b + EDGE, v));
/** 0..1 how much of its own wood stands at (x, z), on a ride that picked it (main.js gives this to land.js setWood). */
export function ringWood(x, z) {
  const r = ringSpot();
  if (!r || z < r.top - EDGE || z > r.end) return 0;
  const d = Math.abs(x - sweepLine(z));
  if (d > WOOD_SIDE[1] + EDGE) return 0;
  const w = z + 4 * Math.sin(x / 11) + 3 * Math.sin(x / 4.3 + 1); // (ragged edges)
  return Math.max(band(r.end - WOOD[0], r.end - WOOD[1], w) * (1 - smoothstep(WOOD_SIDE[1], WOOD_SIDE[1] + EDGE, d)), band(WOOD_SIDE[0], WOOD_SIDE[1], d) * band(r.top, r.end - WOOD[1], w));
}
/** True within `margin` m of where it is seen: its pictures are fetched then, and let go of beyond. */
export const ringNear = (z, margin = 400) => {
  const r = ringSpot();
  return !!r && z > r.a - margin && z < r.b + margin;
};

const D = Math.PI / 180;
/**
 * How much wider than a true ring's the band is drawn `th` degrees round it. A true one goes on narrowing as 1 / sin(e), and in the 20
 * degrees of sky a rider sees that is the outline of a mountain, not of a thing that goes "straight up": so it is wider at its foot,
 * where it has to become the valley, and stops narrowing once it stands clear of the hills.
 */
export const flare = (th) => 1 + 0.4 * (1 - smoothstep(2, 18, th)) + 0.75 * smoothstep(19, 64, th);
/** The band by elevation (degrees): { half: half its width as an angle (degrees), dist: m to it }. */
export function bandAt(el) {
  const dist = 2 * RADIUS * Math.sin(el * D);
  return { dist, half: Math.atan2((WIDE / 2) * flare(2 * el), dist) / D };
}
/** The picture's row (0 its foot, 1 its top) `th` degrees round the ring: past the top, the way back down. */
export const rowAt = (th) => {
  const v = (th - TH0) / (TH1 - TH0);
  return v <= 1 ? v : 2 - v;
};

/**
 * The band as a strip of quads: { position (from the eye, in ring radii), uv, across (-1..1 rim to rim, past them in the margin), index }.
 * Straight across and finely cut along, so nothing is bent that should not be.
 */
export function bandStrip() {
  const ths = [];
  for (let th = TH0; th < TH1; th += th < 26 ? 0.6 : 2.5) ths.push(th);
  for (let i = 0; i <= 20; i++) ths.push(TH1 + ((TH_END - TH1) * i) / 20);
  const position = [];
  const uv = [];
  const across = [];
  const index = [];
  const c = Math.cos(RING_AZ * D);
  const s = Math.sin(RING_AZ * D);
  ths.forEach((th, i) => {
    for (const e of [-1, 1]) {
      const x = (((e * WIDE * MARGIN) / 2) * flare(th) - EYE_X) / RADIUS;
      const y = 1 - Math.cos(th * D);
      const z = Math.sin(th * D);
      position.push(x * c + z * s, y, z * c - x * s);
      uv.push((e + 1) / 2, rowAt(th));
      across.push(e * MARGIN);
    }
    if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1);
  });
  return { position, uv, across, index };
}

/** The planet and the moon as two squares round their middles: { position, uv, across (0), index }. Their picture is ring_planet.webp: 3 x 2, the planet in its left two thirds. */
export function discQuads() {
  const position = [];
  const uv = [];
  const across = [];
  const index = [];
  const quad = ({ az, el, r }, u0, v0, uw, vh) => {
    const n = [Math.sin(az * D) * Math.cos(el * D), Math.sin(el * D), Math.cos(az * D) * Math.cos(el * D)];
    const left = [Math.cos(az * D), 0, -Math.sin(az * D)]; // (+x is the left hand looking along +z)
    const up = [n[1] * left[2], n[2] * left[0] - n[0] * left[2], -n[1] * left[0]]; // n x left
    const k = Math.tan(r * D) * 1.03; // (the picture has a little room round each disc)
    const at = position.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      for (let i = 0; i < 3; i++) position.push(n[i] - left[i] * x * k + up[i] * y * k);
      uv.push(u0 + (uw * (x + 1)) / 2, v0 + (vh * (y + 1)) / 2);
      across.push(0);
    }
    index.push(at, at + 1, at + 2, at + 2, at + 1, at + 3);
  };
  quad(PLANET, 0, 0, 2 / 3, 1);
  quad(MOON, 2 / 3, 0.5, 1 / 3, 0.5);
  return { position, uv, across, index };
}
