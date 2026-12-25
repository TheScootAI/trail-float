// Endless terrain: a quadtree of square tiles around the camera. Every tile has the
// same vertex grid, so near tiles resolve the trail bed at 0.5 m while far tiles span
// hundreds of metres. Skirts hide the cracks between detail levels.

import * as THREE from 'three';
import { groundHeight, waterAt, biome, openness, TRAIL_HALF_WIDTH } from './land.js';
import { makeNoiseTexture, DAPPLE_DEEPEN, LOW_SUN, shared, sunDir, glv, glcs } from './env.js';
import { ART } from '../timeofday.js';
import { CLEAR_LIGHT, LOOK2 } from '../styles.js';
import { burnAt } from './burnplan.js';
import { vistaOpen, rollFar } from './vistaplan.js';
import { PAPER_STYLE } from '../timeofday.js';
import { hex } from './paper.js';
import { kit } from '../gpu/kit.js';
import { tripZone, fieldGround, GROUND_LEAD, RAINBOW_PERIOD, RAINBOW_PHASE, RAINBOW_ACROSS } from './tripplan.js';

const N_FULL = 32; // segments per tile side
const ROOT = 512; // (a 512 m tile, 16 m vertices, is only ever drawn beyond SPLIT[512]: in a long view, past 640 m)
const MIN = 16;
// A tile of size S is split when the camera is closer than SPLIT[S] to it.
const SPLIT = { 32: 30, 64: 70, 128: 160, 256: 330, 512: 640 };
const VIEW = 520;
const glvSun = glv(sunDir);
const sunY = sunDir.y.toFixed(5);
const sunFlat = Math.hypot(sunDir.x, sunDir.z) || 1;
/** Toward the sun over the ground, 1 m long. */
export const SUN_XZ = [sunDir.x / sunFlat, sunDir.z / sunFlat];
const glvSunXZ = `vec2(${SUN_XZ.map((n) => n.toFixed(5)).join(', ')})`;
const FAR_VIEW = 1500; // ... and in a long view (vistaplan.js rollFar), out to where the trail is still seen (docs/features/vista.md, "Long views")

const _sample = { h: 0, d: 0, t: 0, s: 0, q: 0, b: 0 };
const _wat = { level: 0 };
/**
 * LOOK2 (docs/features/water.md): the ground by water carries how high it stands over it, as aBerm.x = that height - 1
 * (under 0; no berm is there, whose x is over 0), from 1 m up its bank down to 5 m under. 0 everywhere else.
 */
function shoreCode(x, z, h) {
  const sd = waterAt(x, z, _wat);
  if (!(sd < 10)) return 0;
  // (past the rim the land may fall away lower than the water it holds back: dry, however low)
  const over = sd > 1 ? Math.max(h - _wat.level, 0.15 + (sd - 1) * 0.07) : h - _wat.level;
  return -Math.min(Math.max(1 - over, 0), 6) * (sd > 6 ? (10 - sd) / 4 : 1);
}

/**
 * `signed`: how far each vertex of a G x G grid (`cell` m apart) is from the tread, signed across it where that is the plain trail's own
 * (`own`), 0 or more by a split's two paths and by a side trail, `trail` the same unsigned. Where the two kinds meet, the ground between
 * a trail's minus side and a side trail went through zero, and a zigzag of dirt a cell wide was drawn where no path is. So: a sign
 * changes across a tread's own middle and nowhere else (the two ends of an edge over it are no further from it together than
 * from each other). Settled along the edges nearest the dirt first, so where no signs fit (one ribbon becoming two) what is left
 * lies furthest out, where the shader reads `trail`; if any is left in a near tile it takes `trail` whole, which finds the
 * tread as well at that spacing. Looks only: the physics asks groundHeight itself.
 */
export function settleSigns(signed, own, trail, G, cell) {
  const flip = (a, b) => signed[a] * signed[b] < 0 && own[a] && own[b] && trail[a] + trail[b] <= cell * 1.3;
  const eachEdge = (see) => {
    for (let a = 0; a < G * G; a++) {
      if (a % G < G - 1 && see(a, a + 1)) return true;
      if (a + G < G * G && see(a, a + G)) return true;
    }
    return false;
  };
  if (!eachEdge((a, b) => signed[a] * signed[b] < 0 && !flip(a, b))) return; // (nearly every tile)
  const edges = [];
  eachEdge((a, b) => void edges.push([trail[a] + trail[b], a, b]));
  edges.sort((p, q) => p[0] - q[0]);
  const up = new Int16Array(G * G).map((_, i) => i);
  const odd = new Uint8Array(G * G); // this vertex's sign against its parent's
  const root = (i) => {
    let o = 0;
    while (up[i] !== i) {
      o ^= odd[i];
      i = up[i];
    }
    return [i, o];
  };
  let left = false;
  for (const [far, a, b] of edges) {
    const [ra, oa] = root(a);
    const [rb, ob] = root(b);
    const f = flip(a, b) ? 1 : 0;
    if (ra !== rb) {
      up[ra] = rb;
      odd[ra] = oa ^ ob ^ f;
    } else if ((oa ^ ob) !== f && far < 11) left = true;
  }
  for (let i = 0; i < G * G; i++) signed[i] = left && cell <= 1 ? trail[i] : root(i)[1] ? -trail[i] : trail[i];
}

/** `trip`: the tile lies by a mushroom field (tripplan.js tripZone): it also carries aTrip, how coloured the ground is (fieldGround). */
export function buildTileGeometry(x0, z0, size, trip = false) {
  // (the low-poly style: tiles of 64 m and more, beyond 70 m, have half the grid: a quarter of the triangles, bigger folds)
  const N = PAPER_STYLE && size >= 64 ? N_FULL / 2 : N_FULL;
  const cell = size / N;
  const G = N + 3; // height grid includes one extra ring for normals
  const heights = new Float32Array(G * G);
  const trail = new Float32Array(G * G);
  const signed = new Float32Array(G * G); // the same, signed across the trail where it is the trail's own (below)
  const own = new Uint8Array(G * G);
  const bermQ = new Float32Array(G * G); // where across a berm (land.js groundHeight: out.q, out.b)
  const bermH = new Float32Array(G * G);
  for (let j = 0; j < G; j++) {
    for (let i = 0; i < G; i++) {
      groundHeight(x0 + (i - 1) * cell, z0 + (j - 1) * cell, _sample);
      heights[j * G + i] = _sample.h;
      trail[j * G + i] = _sample.t; // (how far from the tread: a split's two paths are two ribbons, land.js groundHeight out.t)
      // Signed where |d| is the distance from the tread (the plain trail: not a split's paths or a circuit's), so a far tile's
      // vertices 4 or 8 m apart either side of the tread interpolate through zero on it and the ribbon survives (unsigned, two
      // vertices 4 m either side read 4 m from it all the way across: the trail was gone past about 100 m). docs/features/vista.md
      own[j * G + i] = Math.abs(Math.abs(_sample.d) - _sample.t) < 1e-4 ? 1 : 0;
      signed[j * G + i] = own[j * G + i] ? _sample.d : _sample.t;
      bermQ[j * G + i] = _sample.q;
      bermH[j * G + i] = _sample.b;
    }
  }
  settleSigns(signed, own, trail, G, cell);
  // Vertex grid: (N+1)^2 real vertices + a skirt ring => (N+3)^2
  const V = N + 3;
  const pos = new Float32Array(V * V * 3);
  const nor = new Float32Array(V * V * 3);
  const land = new Float32Array(V * V * 4);
  const berm = new Float32Array(V * V * 4); // berm q, berm h, how burnt (burnplan.js), how much a vista's open valley (vistaplan.js)
  const tripG = trip ? new Float32Array(V * V) : null;
  const skirt = size * 0.03 + 0.4;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let j = 0; j < V; j++) {
    for (let i = 0; i < V; i++) {
      const ci = Math.min(Math.max(i - 1, 0), N);
      const cj = Math.min(Math.max(j - 1, 0), N);
      const isSkirt = ci !== i - 1 || cj !== j - 1;
      const gi = ci + 1;
      const gj = cj + 1;
      const h = heights[gj * G + gi];
      const k = j * V + i;
      const wx = x0 + ci * cell;
      const wz = z0 + cj * cell;
      pos[k * 3] = ci * cell;
      pos[k * 3 + 1] = isSkirt ? h - skirt : h;
      pos[k * 3 + 2] = cj * cell;
      if (h < minY) minY = h;
      if (h > maxY) maxY = h;
      const hx = heights[gj * G + gi + 1] - heights[gj * G + gi - 1];
      const hz = heights[(gj + 1) * G + gi] - heights[(gj - 1) * G + gi];
      const inv = 1 / Math.sqrt(hx * hx + hz * hz + 4 * cell * cell);
      nor[k * 3] = -hx * inv;
      nor[k * 3 + 1] = 2 * cell * inv;
      nor[k * 3 + 2] = -hz * inv;
      land[k * 4] = trail[gj * G + gi];
      land[k * 4 + 1] = openness(wx, wz);
      land[k * 4 + 2] = biome(wx, wz);
      land[k * 4 + 3] = signed[gj * G + gi];
      berm[k * 4] = LOOK2 && bermQ[gj * G + gi] === 0 ? shoreCode(wx, wz, h) : bermQ[gj * G + gi];
      berm[k * 4 + 1] = bermH[gj * G + gi];
      berm[k * 4 + 2] = burnAt(wx, wz);
      berm[k * 4 + 3] = 1 - vistaOpen(wx, wz);
      if (tripG) tripG[k] = fieldGround(wx, wz);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('aLand', new THREE.BufferAttribute(land, 4));
  geo.setAttribute('aBerm', new THREE.BufferAttribute(berm, 4));
  if (tripG) geo.setAttribute('aTrip', new THREE.BufferAttribute(tripG, 1));
  // the CPU copies are only needed for the upload
  for (const a of Object.values(geo.attributes)) a.onUpload(freeArray);
  geo.setIndex(sharedIndex(N));
  const cy = (minY + maxY) / 2;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(size / 2, cy, size / 2), Math.hypot(size * 0.7072, (maxY - minY) / 2 + skirt));
  geo.boundingBox = new THREE.Box3(new THREE.Vector3(0, minY - skirt, 0), new THREE.Vector3(size, maxY, size));
  return geo;
}

function freeArray() {
  this.array = null;
}

const _indices = {};
function sharedIndex(N) {
  if (_indices[N]) return _indices[N];
  const V = N + 3;
  const idx = new Uint16Array((V - 1) * (V - 1) * 6);
  let p = 0;
  for (let j = 0; j < V - 1; j++) {
    for (let i = 0; i < V - 1; i++) {
      const a = j * V + i;
      const b = a + 1;
      const c = a + V;
      const d = c + 1;
      idx[p++] = a;
      idx[p++] = c;
      idx[p++] = b;
      idx[p++] = b;
      idx[p++] = c;
      idx[p++] = d;
    }
  }
  return (_indices[N] = new THREE.BufferAttribute(idx, 1));
}

/** Ground layers: file stem under assets/ground/ and metres per texture repeat. */
export const GROUND_LAYERS = [
  { name: 'needles', tile: 2.4 }, // conifer floor: needles, cones, twigs
  { name: 'leaves', tile: 1.9 }, // broadleaf / aspen litter
  LOOK2 ? { name: 'meadow', tile: 3.3 } : { name: 'grass', tile: 2.8 }, // mossy grass in clearings and along the verge (LOOK2: a sward of blades, tools/meadow_ground.py)
  { name: 'trail', tile: 2.3 }, // packed dirt and pebbles of the tread
];

/**
 * LOOK2's shore (docs/features/water.md; shoreCode above): the ground goes over to gravel and mud just above the water and
 * all the way down under it, dark and shiny where the water has wet it, and what lies deeper loses its red first. A thin
 * broken line of bubbles where the water meets it. The twin: src/gpu/terrain.js.
 */
export const SHORE = {
  gravel: [0.06, 0.3], // m over the water: all gravel below the first, the bank's own ground above the second
  wet: [0.03, 0.17], // m over the water: soaked below the first, dry above the second
  tint: [0.46, 0.52, 0.55], // the gravel beside the tread's pale dirt
  dark: [0.4, 0.38, 0.36], // wet, of dry
  sink: [1.7, 0.75, 0.95], // light lost a metre down, red green blue
};
const g3 = (c) => `vec3(${c.map((n) => n.toFixed(3)).join(', ')})`;
const SHORE_LAYER_GLSL = /* glsl */ `
    float owCode = max(-vBerm.x, 0.0);
    float owOver = 1.0 - owCode; // m over the water, near it
    float owPx = fwidth(owOver) + 0.0001;
    float owGravel = 0.0;
    float owWet = 0.0;
    if (owCode > 0.0) {
      float owRag = (nzS.r - 0.5) * 0.14 + (nzM.g - 0.5) * 0.36;
      owGravel = 1.0 - smoothstep(${SHORE.gravel[0].toFixed(2)}, ${SHORE.gravel[1].toFixed(2)}, owOver + owRag);
      owWet = 1.0 - smoothstep(${SHORE.wet[0].toFixed(2)}, ${SHORE.wet[1].toFixed(2)}, owOver + owRag * 0.5);
      w = mix(w, vec4(0.0, 0.0, 0.0, 1.0), owGravel);
    }`;

/**
 * LOOK2's ground (docs/features/clear-light.md "Second look pass: the ground"): a tread packed smooth down its middle with loose
 * grit and litter on its sides and a ragged edge that the photos' own heights cut, a meadow in the grass cards' colours, banks
 * whose dirt is laid on from the side, stones that never turn their backs on a low sun. The twin: src/gpu/terrain.js.
 */
export const GROUND2 = {
  rag: [0.55, 0.25], // m the edge wanders, on top of its old 0.26 and 0.2: by 1.4 m noise, by 11 m noise
  band: [0.5, 0.5], // m inside and outside the edge over which the floor's litter and grass take over
  litter: 0.44, // how much of it lies on the outer tread
  pack: [0.14, 0.6], // m from the middle: packed dirt within the first, loose stones past the second
  dirt: [0.112, 0.074, 0.037], // the packed dirt between the trail photo's stones (linear)
  wood: [[0.92, 1.36, 0.66], 0.15, 0.7], // the sward under trees and beside water: mossy green, out to the meadow's own colours over this openness
  lush: [1.02, 1.33, 0.76], // the sward's two colours, over meadow_col: sage hollows ...
  dry: [2.1, 1.8, 1.58], // ... and tawny rises
  open: [0.5, 0.85], // how open the land is (openness) from where to where the canopy's dapple goes: no trees, no blobs of their shade
  field: [14, 80], // m from the camera over which a meadow takes its far face: clumps lit from the sun's side, bands of sage and tawny ...
  willow: [55, 150], // ... and further out dark lines of willow along its hollows
  willowC: [0.034, 0.05, 0.021],
  willowW: 0.055, // how wide (of the noise either side of its middle)
  bank: [0.88, 0.68], // the ground's own normal y: turf above the first, bare bank below the second
  ashTread: [1.12, 1.0, 0.84], // a burn's ash on the tread, of its own light
  burnRag: 0.65, // how much less it wanders in a burn, where gold on black made a saw blade of it
  matt: LOW_SUN ? [0.5, 0.2, 0.7] : [0.75, 0.4, 0.7], // how much of three's sheen the sward, the litter and a burn's char lose: against the sun it greyed the whole meadow
  relief: LOW_SUN ? 0.6 : 0.9, // of the photos' bumps (a low sun makes much of the smallest)
  flat: [6, 55], // m from the camera over which those bumps go flat: past the second the normal photos are not read at all
  shade: LOW_SUN ? 0.5 : 0.3, // a bump never faces the sun less than this share of what the land under it does
};
const f3 = (n) => n.toFixed(3);
/** How dry the sward is at a spot, 0 to 1, from the ground's own two noises (nzL.b, nzM.r): meadowTone below for the grass on it. */
const TONE = [0.38, 0.62, 0.65];
let noiseData = null;
/** The same number for the grass cards standing there (groundcover.js), so a tuft is the colour of its ground. */
export function meadowTone(x, z) {
  if (!noiseData) return 0.5;
  const at = (k, ch) => {
    const u = x * k * 256 - 0.5;
    const v = z * k * 256 - 0.5;
    const iu = Math.floor(u);
    const iv = Math.floor(v);
    const t = (i, j) => noiseData[((((iv + j) & 255) * 256) + ((iu + i) & 255)) * 4 + ch] / 255;
    const fu = u - iu;
    const fv = v - iv;
    return (t(0, 0) * (1 - fu) + t(1, 0) * fu) * (1 - fv) + (t(0, 1) * (1 - fu) + t(1, 1) * fu) * fv;
  };
  const k = Math.min(Math.max((at(0.012, 2) * TONE[2] + at(0.09, 0) * (1 - TONE[2]) - TONE[0]) / (TONE[1] - TONE[0]), 0), 1);
  return k * k * (3 - 2 * k);
}
export const MEADOW_TONE = TONE;
// where each layer belongs, in place of the old weights (before the shore's gravel)
const GROUND2_LAYER_GLSL = /* glsl */ `
    grassy *= (1.0 - smoothstep(0.15, 0.6, vBerm.z)) * (1.0 - 0.8 * smoothstep(-1.3, -2.6, vLand.z)); // (in a burn and on a Sidewinder's hillside it is needles that lie there)
    float owOn = max(1.0 - smoothstep(edge - ${f3(GROUND2.band[0])}, edge + ${f3(GROUND2.band[1])}, td), wall);
    float owLit = ${f3(GROUND2.litter)} * smoothstep(0.25, 0.85, td + 0.5 * (nzS.b - 0.5)) * smoothstep(0.34, 0.6, nzM.a * 0.55 + nzS.g * 0.45) * (1.0 - 0.6 * grassy) * (1.0 - wall);
    w = vec4(vec3((1.0 - leafy) * (1.0 - grassy), leafy * (1.0 - grassy), grassy) * (1.0 - owOn) + vec3(1.0 - leafy, leafy, 0.0) * owLit * owOn, owOn * (1.0 - owLit));
    float owGrit = smoothstep(-1.3, -2.6, vLand.z) * smoothstep(0.36, 0.56, nzM.r * 0.6 + nzS.b * 0.4); // a Sidewinder's hillside is grit (the tread's own stones, in granite's colours below) with needles lying in drifts on it
    w = mix(w, vec4(0.0, 0.0, 0.0, 1.0), owGrit * 0.9);`;
// once the photos' heights have settled who shows: the tread is where its dirt shows; its packed middle; the banks
const GROUND2_BLEND_GLSL = /* glsl */ `
#ifndef OW_TRIP
    tread = mix(b.w, tread, max(owGravel, owGrit)); // (the mushroom trip's rainbow keeps its clean edge)
#endif
    float owPack = ribbon * (1.0 - smoothstep(${f3(GROUND2.pack[0])}, ${f3(GROUND2.pack[1])}, td + 0.34 * (nzM.b - 0.5) + 0.24 * (nzS.g - 0.5)));
    if (owPack > 0.0) { // (a stone in the photo is greyer and paler than the dirt round it: down the middle it is trodden in)
      float owStone = clamp((0.62 - (c3.r - c3.b) / (c3.r + 0.001)) * 8.0, 0.0, 1.0) * clamp((dot(c3.rgb, vec3(0.3333)) - 0.05) * 20.0, 0.0, 1.0);
      c3.rgb = mix(c3.rgb, ${g3(GROUND2.dirt)} * (0.35 + 0.5 * nzS.a + 4.2 * dot(c3.rgb, vec3(0.3333))), 0.88 * owStone * owPack);
    }
    vec3 owUp = normalize(vOwN);
    float owBank = (1.0 - smoothstep(${f3(GROUND2.bank[1])}, ${f3(GROUND2.bank[0])}, owUp.y + (nzS.r - 0.5) * 0.24 + (nzM.b - 0.5) * 0.4)) * (1.0 - wall) * (1.0 - owGravel) * (1.0 - tread);
    vec3 owBankC = vec3(0.0), owBankN = vec3(0.0);
    if (owBank > 0.1) { // (under that not even the photo's highest stick shows)
      bool owSide = abs(owUp.x) + (nzS.b - 0.5) * 0.3 > abs(owUp.z);
      vec2 owQ = (owSide ? vWPos.zy : vWPos.xy) * 0.45, owQx = (owSide ? owDx.zy : owDx.xy) * 0.45, owQy = (owSide ? owDy.zy : owDy.xy) * 0.45;
      vec4 owC = textureGrad(tCol0, owQ, owQx, owQy);
      vec2 owN = textureGrad(tNrm0, owQ, owQx, owQy).xy * 2.0 - 1.0;
      owBank = smoothstep(0.32, 0.62, owBank + (owC.a - 0.5) * 0.9);
      owBankC = owC.rgb * (0.45 + 0.9 * owC.a);
      owBankN = owSide ? vec3(0.0, owN.y, owN.x) : vec3(owN.x, owN.y, 0.0);
    } else owBank = 0.0;`;
const GROUND2_TREAD_GLSL = /* glsl */ `
    // the sides of the tread are loose grit, duller than the packed middle, and it is damp here and there
    col = mix(col, vec3(dot(col, vec3(0.3333))) * vec3(1.24, 1.0, 0.68), 0.4 * (1.0 - owPack) * tread);
    col *= 1.0 + (0.06 - 0.2 * smoothstep(0.48, 0.68, nzM.a * 0.7 + nzS.a * 0.3)) * tread;
    // (in a burn: ash trodden into it, least down its middle, and soot off the char on its sides)
    col = mix(col, vec3(dot(col, vec3(0.3333))) * ${g3(GROUND2.ashTread)}, vBerm.z * tread * (0.62 - 0.3 * owPack));
    col *= 1.0 - 0.45 * vBerm.z * tread * smoothstep(0.35, 0.95, td + 0.5 * (nzS.b - 0.5));`;
// a meadow from afar (GROUND2.field, willow): past the grass cards it was one flat green. The noise read again a stride toward the
// sun says which side of a clump is lit; a wide slow noise bands the valley sage and tawny, and where it crosses its middle
// a line of willows follows the hollow. Painted, so none of it can pop.
const GROUND2_FIELD_GLSL = /* glsl */ `
    float owMead = b.z * (1.0 - tread) * (1.0 - vBerm.z);
    if (owMead > 0.01 && owFar > ${f3(GROUND2.field[0])}) {
      float owAway = smoothstep(${f3(GROUND2.field[0])}, ${f3(GROUND2.field[1])}, owFar) * owMead;
      vec4 owBand = texture2D(tNoise, wxz * 0.0031);
      float owSide = nzM.a - texture2D(tNoise, (wxz + ${glvSunXZ} * 1.1) * 0.09).a;
      float owTuft = smoothstep(0.45, 0.55, nzM.a * 0.6 + nzS.b * 0.4);
      col *= mix(vec3(1.0), mix(vec3(0.82, 0.93, 0.92), vec3(1.2, 1.04, 0.88), smoothstep(0.38, 0.62, owBand.r * 0.75 + nzL.r * 0.25)), owAway);
      col *= 1.0 + owAway * ((0.36 * owTuft - 0.18) + 1.8 * clamp(owSide, -0.14, 0.14));
      float owLine = 1.0 - smoothstep(0.45, 1.0, abs(owBand.g - 0.5) / ${f3(GROUND2.willowW)} + (nzM.r - 0.5) * 2.2);
      owLine *= smoothstep(${f3(GROUND2.willow[0])}, ${f3(GROUND2.willow[1])}, owFar) * smoothstep(0.93, 0.975, owUp.y) * smoothstep(6.0, 14.0, abs(vLand.x));
      col = mix(col, ${g3(GROUND2.willowC)} * (0.55 + 1.3 * nzM.b) * (1.0 + 5.0 * clamp(owSide, -0.14, 0.14)), 0.93 * owLine * owMead);
    }`;
// burnt ground: black char, grey ash in drifts, scorched brown needles, and the photo's own light and dark kept
const GROUND2_BURN_GLSL = /* glsl */ `
      float owK = pow(clamp(owG / 0.075, 0.0, 3.0), 1.5);
      vec3 owChar = vec3(0.017, 0.0165, 0.016) + vec3(0.036, 0.035, 0.034) * owK;
      owChar = mix(owChar, vec3(0.07, 0.044, 0.028) * (0.3 + 0.7 * owK), 0.6 * smoothstep(0.52, 0.68, nzM.a * 0.6 + nzS.g * 0.4));
      col = mix(col, mix(owChar, vec3(0.115, 0.111, 0.106) * (0.4 + 0.6 * owK), 0.8 * smoothstep(0.44, 0.7, nzM.b * 0.6 + nzS.r * 0.4)), owBurn);`;
const SHORE_COLOUR_GLSL = /* glsl */ `    if (owCode > 0.0) {
      // (stones: the scan's own heights, the high ones paler)
      col *= mix(vec3(1.0), ${g3(SHORE.tint)} * (0.55 + 0.95 * c3.a) * (0.8 + 0.4 * nzM.b), owGravel * (1.0 - ribbon));
      col *= mix(vec3(1.0), ${g3(SHORE.dark)}, owWet);
      col *= exp(-max(-owOver, 0.0) * ${g3(SHORE.sink)});
      float owLap = owOver + 0.05 * (nzS.b - 0.5) - 0.008 * sin(uTime * 1.3 + 9.0 * nzL.r + 5.0 * nzM.b);
      float owFoam = clamp((0.004 + 0.5 * owPx - abs(owLap)) / owPx, 0.0, 1.0) * min(1.0, 0.008 / owPx) * smoothstep(0.42, 0.62, nzS.g * 0.6 + nzM.g * 0.45) * smoothstep(0.93, 0.98, normalize(vOwN).y); // (where it is shallow: a ford, a beach)
      col = mix(col, vec3(0.62, 0.66, 0.64), owFoam * 0.5);
    }
`;

/**
 * Ground material: four photoscanned layers (Poly Haven, see tools/pack_ground.py)
 * chosen by biome, openness and distance to the trail, blended by their height maps so
 * pebbles poke through litter instead of cross-fading, with per-layer normal and
 * roughness and, close to the camera, parallax depth.
 *
 * @param textures { needles: { col, nrm }, leaves: ..., grass: ..., trail: ... }
 *   col = albedo (rgb) + height (a); nrm = normal xy (rg) + roughness (b)
 */
export function makeTerrainMaterial(textures, renderer, quality) {
  if (PAPER_STYLE) return paperTerrainMaterial(); // (the low-poly: a sheet of paper facets, no photographs; below)
  const aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  for (const layer of GROUND_LAYERS) {
    const { col, nrm } = textures[layer.name];
    for (const t of [col, nrm]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = aniso;
    }
    col.colorSpace = THREE.SRGBColorSpace;
    nrm.colorSpace = THREE.NoColorSpace;
  }
  const noiseTex = makeNoiseTexture(256);
  if (LOOK2) noiseData = noiseTex.image.data;
  if (kit.on) return kit.terrainMaterial(textures, noiseTex, quality);

  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  const G = ART && ART.ground; // the cartoon look (timeofday.js): the photos read from a coarser mip (smooth, and cheaper), flatter bumps, clean colours
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tNoise = { value: noiseTex };
    shader.uniforms.uFar = shared.uFar;
    if (CLEAR_LIGHT) Object.assign(shader.uniforms, { uRider: shared.uRider, uRiderDir: shared.uRiderDir });
    if (LOOK2) shader.uniforms.uTime = shared.uTime;
    GROUND_LAYERS.forEach((layer, i) => {
      shader.uniforms[`tCol${i}`] = { value: textures[layer.name].col };
      shader.uniforms[`tNrm${i}`] = { value: textures[layer.name].nrm };
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aLand;\nattribute vec4 aBerm;\nvarying vec4 vLand;\nvarying vec4 vBerm;\nvarying vec3 vOwN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvLand = aLand;\nvBerm = aBerm;\nvOwN = normal;`);

    const layers = GROUND_LAYERS.map((l, i) => ({ i, uv: `uv${i}`, scale: (1 / l.tile).toFixed(5) }));
    const heights = LOOK2 ? 'vec4(c0.a + (c0.g - 0.08) * 1.4, c1.a + (c1.g - 0.08) * 1.4, c2.a, c3.a)' : 'vec4(c0.a, c1.a, c2.a, c3.a)'; // (LOOK2: a pale leaf or needle lies on top)
    const sampleAll = (target, sampler) => G && G.paint ? '' : layers.map((l) => `if (w[${l.i}] > 0.004) ${target}${l.i} = textureGrad(${sampler}${l.i}, ${l.uv} + par * ${l.scale}, dx * ${l.scale}, dy * ${l.scale});`).join('\n      ');

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform sampler2D tNoise;${CLEAR_LIGHT ? '\nuniform vec4 uRider;\nuniform vec3 uRiderDir;' : ''}${LOOK2 ? '\nuniform float uTime;' : ''}
uniform float uFar; // 0..1 how far into a long view the camera is (env.js shared.uFar, vistaplan.js rollView)
${layers.map((l) => `uniform sampler2D tCol${l.i};\nuniform sampler2D tNrm${l.i};`).join('\n')}
varying vec4 vLand; // x: how far from the tread; y: openness; z: biome; w: x signed across the plain trail
varying vec4 vBerm; // x, y: a berm (below); z: how burnt the land is (world/burnplan.js; ruts.js too); w: a vista's open valley (vistaplan.js)
varying vec3 vOwN;
vec3 owGroundN;
float owGroundRough;${LOOK2 ? '\nfloat owGloss; // of three\'s own sheen (GROUND2.matt)' : ''}
// height blend: the layer that stands proud wins, softened over a small depth
vec4 owHeightBlend(vec4 w, vec4 h) {
  vec4 hw = mix(vec4(-8.0), h + w * 1.7, step(0.004, w));
  float top = max(max(hw.x, hw.y), max(hw.z, hw.w)) - 0.22;
  vec4 b = max(hw - top, 0.0);
  return b / (b.x + b.y + b.z + b.w);
}`,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
  {
    vec2 wxz = vWPos.xz;
    vec2 dx = dFdx(wxz)${G ? ` * ${G.blur.toFixed(1)}` : ''};
    vec2 dy = dFdy(wxz)${G ? ` * ${G.blur.toFixed(1)}` : ''};
${LOOK2 ? '    vec3 owDx = dFdx(vWPos), owDy = dFdy(vWPos);\n' : ''}    vec4 nzL = texture2D(tNoise, wxz * 0.012);
    vec4 nzM = texture2D(tNoise, wxz * 0.09);
    vec4 nzS = texture2D(tNoise, wxz * 0.73);
    ${layers.map((l) => `vec2 uv${l.i} = wxz * ${l.scale};`).join('\n    ')}

    // --- where each layer belongs: x = trail distance, y = openness, z = biome
    // (w, signed, crosses zero on the tread between vertices far apart; where the nearest point on the trail jumps, on the
    // inside of a bend or between a mountain's legs, it crosses zero too, but there x, unsigned, stays 6 m and more: x wins)
    float td = mix(abs(vLand.w), abs(vLand.x), smoothstep(4.5, 6.5, abs(vLand.x)));
    // the tread must read at a glance from a low camera: a fairly clean edge ...
    float edge = ${TRAIL_HALF_WIDTH.toFixed(2)} + (nzS.r - 0.5) * 0.26 + (nzM.g - 0.5) * 0.2;
    // a vista's valley (world/vistaplan.js): far off, the tread's worn verge reads as part of it, so it holds its width in pixels
    // a little longer (1.6 m is 2 px at 300 m on the phone held sideways); nothing changes within 150 m
    float owVista = vBerm.w;
    // In a long view (uFar) the ground out past where trees are drawn (340 m on High) is all open meadow, like the corridor:
    // beyond its edges there would be bare forest floor otherwise. And the tread widens with distance on out to a kilometre
    // and more (3 m either side at 1 km: about 2 px), and is paler.
    float owFar = distance(vWPos, cameraPosition);
    float owLong = uFar * smoothstep(300.0, 450.0, owFar);
    owVista = max(owVista, owLong);
    if (owVista > 0.0) edge += owVista * (0.9 * smoothstep(150.0, 450.0, owFar) + uFar * min(2.2, 0.0026 * max(owFar - 400.0, 0.0)));
${LOOK2 ? `#ifndef OW_TRIP\n    edge += ((nzS.r - 0.5) * ${f3(GROUND2.rag[0])} + (nzM.g - 0.5) * ${f3(GROUND2.rag[1])}) * (1.0 - ${f3(GROUND2.burnRag)} * vBerm.z);\n#endif\n` : ''}    float tread = 1.0 - smoothstep(edge - 0.16, edge + 0.2, td);
    // a berm (x: 0..1 up its wall, 1..2 down its back; y: its height here) is packed dirt
    // like the tread, a shade darker, with a pale worn lip along its crest
    float wall = smoothstep(0.03, 0.13, vBerm.y + (nzS.r - 0.5) * 0.04);
    float lip = wall * (1.0 - smoothstep(0.04, 0.2, abs(vBerm.x - 1.0)));
    float ribbon = tread;
    tread = max(tread, wall);
    float verge = (1.0 - smoothstep(1.0, 4.0, td)) * 0.22;
    float grassy = max(smoothstep(0.42, 0.62, nzM.g * 0.55 + nzL.r * 0.35 + nzS.g * 0.25 + vLand.y * 0.55 - 0.08 + verge${G ? ` + ${G.grassy.toFixed(2)}` : ''}), owLong);
    float leafy = smoothstep(0.05, 0.4, vLand.z + (nzM.b - 0.5) * 0.5);
    vec4 w = vec4((1.0 - leafy) * (1.0 - grassy), leafy * (1.0 - grassy), grassy, 0.0) * (1.0 - tread);
    w.w = tread;${LOOK2 ? GROUND2_LAYER_GLSL + SHORE_LAYER_GLSL : ''}

    vec2 par = vec2(0.0);
    vec4 c0 = vec4(0.0), c1 = vec4(0.0), c2 = vec4(0.0), c3 = vec4(0.0);
    ${sampleAll('c', 'tCol')}
    vec4 b = owHeightBlend(w, ${heights});
#ifdef OW_PARALLAX
    // one refinement step near the camera: slide the lookup along the view ray by the height
    float owDist = distance(vWPos, cameraPosition);
    if (owDist < 16.0) {
      vec3 v = normalize(cameraPosition - vWPos);
      float h = dot(b, vec4(c0.a, c1.a, c2.a, c3.a));
      par = v.xz / max(v.y, 0.3) * (h - 0.55) * 0.055 * (1.0 - smoothstep(9.0, 16.0, owDist));
      ${sampleAll('c', 'tCol')}
      b = owHeightBlend(w, ${heights});
    }
#endif
    w = b;${LOOK2 ? GROUND2_BLEND_GLSL : ''}
    vec4 n0 = vec4(0.5, 0.5, 1.0, 1.0), n1 = n0, n2 = n0, n3 = n0;
    ${LOOK2 ? `if (owFar < ${f3(GROUND2.flat[1])}) { ` : ''}${sampleAll('n', 'tNrm')}${LOOK2 ? ' }' : ''}

    // ... pale, dry, packed dirt against the darker forest floor ...
    vec3 col = c0.rgb * b.x + c1.rgb * b.y + c2.rgb * b.z + c3.rgb * b.w * vec3(1.82, 1.69, 1.48);${LOOK2 ? '\n    col = mix(col, owBankC, owBank);\n    b *= 1.0 - owBank;\n    b.x += owBank;' : ''}${G ? `
    // the cartoon look: each layer mostly its own clean colour, the photo only a soft texture in it
    col = mix(col, ${glcs(G.needles)} * b.x + ${glcs(G.leaves)} * b.y + ${glcs(G.grass)} * b.z + ${glcs(G.trail)} * b.w, ${G.flat.toFixed(2)});` : ''}${G && G.paint ? `
    // the Pixar look: painted ground. Soft two-tone blotches off the tread, pale dabs in the grass, a clean ribbon
    { float owBl = smoothstep(0.44, 0.56, nzM.r * 0.6 + nzL.b * 0.45);
      col *= mix(1.0, mix(0.8, 1.14, owBl), 1.0 - b.w);
      col = mix(col, col * vec3(1.35, 1.22, 0.7), smoothstep(0.6, 0.66, nzS.b) * b.z * 0.45);
      col = mix(col, col * vec3(0.8, 0.72, 0.7), smoothstep(0.64, 0.7, nzS.g) * b.w * 0.35); }` : ''}
    // large-scale variation so the photo repeats never line up: damp hollows, sun-dried rises
    // (much less of it on the tread, which should stay one readable ribbon)
    col *= mix(0.78 + 0.5 * nzL.g, 0.96 + 0.12 * nzL.g, b.w);
    col = mix(col, col * vec3(0.72, 0.7, 0.66), smoothstep(0.55, 0.8, nzM.r) * (1.0 - tread) * 0.6);
    // ... and a darker, damper shoulder just outside it, where feet and wheels never go
    float shoulder = smoothstep(edge - 0.1, edge + 0.25, td) * (1.0 - smoothstep(edge + 0.5, edge + 1.7, td)) * (1.0 - wall)${LOOK2 ? ' * (1.0 - tread)' : ''};
    col *= 1.0 - 0.22 * shoulder;
    col *= mix(vec3(1.0), vec3(0.7, 0.66, 0.62), wall * (1.0 - ribbon) * (1.0 - lip)) * (1.0 + 0.3 * lip);
    // worn centre line of the tread is a touch paler and smoother
    float worn = ribbon * (1.0 - smoothstep(0.0, 0.5, td));
    col *= 1.0 + 0.12 * worn;${CLEAR_LIGHT ? `
    // Clear Light (docs/features/clear-light.md): the tread a warm, dry ribbon against a cooler floor, so it leads the eye
    // through sun and shade alike. Hue does the work, not a line: the packed core wanders inside the ribbon (two noise
    // reads already taken), the litter outside goes a little greener and greyer, and the shoulder gets a broken damp band.
    float owCore = ribbon * (1.0 - smoothstep(0.2, 0.75, td + 0.22 * (nzM.b - 0.5) + 0.12 * (nzS.g - 0.5)));
    col *= mix(vec3(1.0), mix(vec3(1.08, 0.97, 0.82), vec3(1.18, 1.04, 0.84), owCore), b.w);
    col *= mix(vec3(1.0), mix(vec3(0.76, 0.84, 0.78), ${LOOK2 ? `mix(${g3(GROUND2.wood[0])}, mix(${g3(GROUND2.lush)}, ${g3(GROUND2.dry)}, smoothstep(${f3(TONE[0])}, ${f3(TONE[1])}, nzL.b * ${f3(TONE[2])} + nzM.r * ${f3(1 - TONE[2])})), smoothstep(${f3(GROUND2.wood[1])}, ${f3(GROUND2.wood[2])}, vLand.y) * (1.0 - 0.8 * smoothstep(0.0, 0.7, -vBerm.x)))` : 'vec3(0.78, 1.04, 0.68)'}, b.z), (1.0 - b.w) * (1.0 - wall));
    col *= 1.0 - 0.24 * shoulder * smoothstep(0.2, 0.55, nzS.b * 0.7 + nzM.r * 0.5);
    // the board's weight on the dirt: a soft pool of occlusion under the deck and the tyre, gone by half a metre of air
    { vec3 owGap = vWPos - uRider.xyz;
      if (dot(owGap.xz, owGap.xz) < 1.6) {
        vec2 owQ = vec2(dot(owGap.xz, uRiderDir.xz), dot(owGap.xz, vec2(-uRiderDir.z, uRiderDir.x))) / vec2(0.62, 0.24);
        col *= 1.0 - 0.38 * exp(-2.2 * dot(owQ, owQ)) * (1.0 - smoothstep(0.08, 0.5, abs(owGap.y)));
      } }` : ''}${LOOK2 ? GROUND2_TREAD_GLSL + GROUND2_FIELD_GLSL : ''}
    // a Sidewinder's hillside (land.js granite, carried as a biome far below the noise's range):
    // pale decomposed granite, greyer and lighter than forest dirt, the tread palest of all
    float granite = smoothstep(-1.3, -2.6, vLand.z);
    // (off the tread only: the tread keeps its own warm dirt, a little brighter, so it still reads at a glance)
    col = mix(col, vec3(dot(col, vec3(0.3333))) * ${LOOK2 ? 'vec3(0.98, 0.8, 0.58) * (1.7 - 0.8 * owGrit), granite * (0.45 + 0.45 * owGrit)' : 'vec3(1.02, 1.0, 0.95) + 0.02, granite * 0.66'} * (1.0 - tread));
    col *= 1.0 + ${LOOK2 ? '0.34' : '0.2'} * granite * tread;
    // a burnt forest (world/burnplan.js): off the tread the floor is char, with drifts of pale grey ash;
    // the tread keeps its own dirt, so it reads all the better against it. A ragged edge from the noise.
    float owBurn = smoothstep(0.0, 1.0, vBerm.z * 1.4 - 0.25 + (nzM.g - 0.5) * 0.5) * (1.0 - tread)${LOOK2 ? ' * (1.0 - 0.7 * owGravel)' : ''};
    if (owBurn > 0.0) {
      float owG = dot(col, vec3(0.3333));${LOOK2 ? GROUND2_BURN_GLSL : `
      float owAsh = smoothstep(0.66, 0.9, nzM.b * 0.65 + nzS.r * 0.45 + nzL.g * 0.2);
      vec3 owChar = vec3(owG) * vec3(0.17, 0.16, 0.15) + 0.002;
      col = mix(col, mix(owChar, vec3(owG) * vec3(0.62, 0.6, 0.58) + 0.015, owAsh * 0.45), owBurn);`}
    }
    col *= 1.0 + 0.12 * vBerm.z * tread; // (and the tread a shade paler there, so it holds out against the char at a low sun too)
    // a vista's valley: greener meadow grass and an evener sward (off the tread), so the pale tread winding through it reads from far up
    owNoCanopy = ${LOOK2 ? `max(owVista, smoothstep(${f3(GROUND2.open[0])}, ${f3(GROUND2.open[1])}, vLand.y))` : 'owVista'}; // (and no canopy dapple on it beyond the shadow map: there are no trees to cast it; env.js)
    if (owVista > 0.0) {
      float owSward = owVista * b.z * (1.0 - tread);
      col = mix(col, col * ${LOOK2 ? 'vec3(0.97, 1.0, 0.92)' : 'vec3(0.8, 1.05, 0.62)'} * (1.06 - 0.24 * nzL.g), owSward * 0.85);
      col *= 1.0 + 0.14 * owVista * tread;
      // a long view: the folds of the land shaded harder (the slope's lean to the sun, so far hills read as hills), the far tread paler
      if (uFar > 0.0) {
        float owLean = clamp(dot(normalize(vOwN), ${glvSun}) - ${sunY}, -0.15, 0.15);
        col *= 1.0 + uFar * owVista * (2.2 * owLean * (1.0 - tread) + 0.3 * tread * smoothstep(200.0, 600.0, owFar));
      }
    }
${LOOK2 ? SHORE_COLOUR_GLSL : ''}    diffuseColor.rgb *= col;

    vec3 nb = n0.xyz * b.x + n1.xyz * b.y + n2.xyz * b.z + n3.xyz * b.w;
    vec2 nxy = (nb.xy * 2.0 - 1.0) * ${G ? G.normal.toFixed(2) : '1.25'};${CLEAR_LIGHT ? '\n    nxy *= 1.0 - 0.3 * owCore; // (the packed core is smoother underfoot: fewer specks of shade in it)' : ''}
    // texture u runs along world +x and v along world +z
    owGroundN = normalize(normalize(vOwN) + vec3(nxy.x, 0.0, nxy.y));${LOOK2 ? `
    float owNear = 1.0 - smoothstep(${f3(GROUND2.flat[0])}, ${f3(GROUND2.flat[1])}, owFar);
    nb.z = mix(0.94, nb.z, owNear);
    nxy *= ${f3(GROUND2.relief)} * (1.0 - 0.6 * owPack) * owNear * (1.0 - owBank);
    owGroundN = normalize(owUp + vec3(nxy.x, 0.0, nxy.y) + owBankN * owBank);
    { // (a grazing sun: a stone's far side stays lit by this much, or the whole floor breaks into black specks)
      float owDip = ${f3(GROUND2.shade)} * dot(owUp, ${glvSun}) - dot(owGroundN, ${glvSun});
      owGroundN = normalize(owGroundN + ${glvSun} * max(owDip, 0.0)); }
    owGloss = (1.0 - ${f3(GROUND2.matt[0])} * b.z - ${f3(GROUND2.matt[1])} * (b.x + b.y)) * (1.0 - ${f3(GROUND2.matt[2])} * owBurn);` : ''}
    owGroundRough = clamp(nb.z * (1.0 - 0.12 * worn), 0.35, 1.0);${LOOK2 ? '\n    owGroundRough = mix(owGroundRough, owOver > -0.01 ? 0.66 : 0.95, owWet * 0.75);' : ''}${DAPPLE_DEEPEN > 0 ? '\n    owOpen = vLand.y; // forest ground keeps less sun in the dapple at a low sun (env.js)' : ''}${LOW_SUN ? '\n    owGround = 1.0; // level ground takes more of a grazing sun (env.js LOW_SUN_GLSL)\n    owRim = 0.0;' : ''}
  }
`,
      )
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = owGroundRough;`)
      .replace('#include <normal_fragment_maps>', `normal = normalize(mat3(viewMatrix) * owGroundN);`);
    if (LOOK2) shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= owGloss;\nmaterial.specularColorBlended *= owGloss;\nmaterial.specularF90 *= owGloss;');
  };
  if (quality.parallax && !G) mat.defines = { ...mat.defines, OW_PARALLAX: '' };
  mat.customProgramCacheKey = () => 'ow-terrain6' + (quality.parallax ? '-p' : '') + (G && G.paint ? '-paint' : '') + (CLEAR_LIGHT ? '-clear' : '') + (LOOK2 ? '-look2' : '');
  return mat;
}

/**
 * The low-poly style's ground (world/paper.js, timeofday.js PAPER_STYLE; docs/features/style-lowpoly.md): no photos. The land is a sheet of
 * folded paper: a triangular lattice in world space (owTri, env.js), each triangle one flat colour and one
 * tilt, small folds near the camera and large ones beyond. Which colour is the classic ground's own logic
 * (how far from the tread, how open, which biome, a berm, a burn, granite, a vista), worked out per fold,
 * so the tread is where it always was: one pale ribbon with a cut edge and a darker rim.
 * Same vertex attributes and the same globals for the light (owOpen, owGround, owNoCanopy) as the classic one.
 */
function paperTerrainMaterial() {
  const G = PAPER_STYLE.paper.ground;
  const v3 = (h) => `vec3(${hex(h).map((n) => n.toFixed(4)).join(', ')})`;
  const F = PAPER_STYLE.facet.toFixed(2);
  const mat = new THREE.MeshLambertMaterial({});
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFar = shared.uFar;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aLand;\nattribute vec4 aBerm;\nvarying vec4 vLand;\nvarying vec4 vBerm;\nvarying vec3 vOwN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvLand = aLand;\nvBerm = aBerm;\nvOwN = normal;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uFar;\nvarying vec4 vLand;\nvarying vec4 vBerm;\nvarying vec3 vOwN;\nvec3 owGroundN;`)
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
  {
    vec2 wxz = vWPos.xz;
    float owFar = distance(vWPos, cameraPosition);
    // two sizes of fold: small ones near, gone by 90 m (they would shimmer), large ones always
    vec2 cS = owTri(wxz / ${F}) * ${F};
    vec2 cL = owTri(wxz / (${F} * 4.5)) * (${F} * 4.5);
    vec3 hS = vec3(owHash(cS * 7.13), owHash(cS * 3.71 + 17.3), owHash(cS * 5.29 + 41.7));
    vec3 hL = vec3(owHash(cL * 1.13), owHash(cL * 0.71 + 7.3), owHash(cL * 0.93 + 21.7));
    float nearK = 1.0 - smoothstep(40.0, 90.0, owFar);
    float td = mix(abs(vLand.w), abs(vLand.x), smoothstep(4.5, 6.5, abs(vLand.x)));
    // the tread: a cut edge, stepping a little from fold to fold
    float edge = ${TRAIL_HALF_WIDTH.toFixed(2)} + (hS.x - 0.5) * 0.2 * nearK;
    float owVista = vBerm.w;
    float owLong = uFar * smoothstep(300.0, 450.0, owFar);
    owVista = max(owVista, owLong);
    if (owVista > 0.0) edge += owVista * (0.9 * smoothstep(150.0, 450.0, owFar) + uFar * min(2.2, 0.0026 * max(owFar - 400.0, 0.0)));
    float aa = 0.02 + owFar * 0.0015;
    float tread = 1.0 - smoothstep(edge - aa, edge + aa, td);
    float wall = step(0.07, vBerm.y);
    float lip = wall * (1.0 - smoothstep(0.06, 0.16, abs(vBerm.x - 1.0)));
    float ribbon = tread;
    tread = max(tread, wall);
    float verge = (1.0 - smoothstep(1.0, 4.0, td)) * 0.22;
    float nM = owNoise(cS * 0.31) * nearK + owNoise(cL * 0.31) * (1.0 - nearK);
    float nL = owNoise(cL * 0.045);
    float grassy = max(step(0.5, nM * 0.4 + nL * 0.35 + vLand.y * 0.55 - 0.02 + verge), step(0.5, owLong));
    float leafy = step(0.22, vLand.z + (nL - 0.5) * 0.5);
    vec3 col = mix(mix(${v3(G.needles)}, ${v3(G.leaves)}, leafy), mix(${v3(G.grass)}, ${v3(G.meadow)}, step(0.55, vLand.y + (hL.y - 0.5) * 0.3)), grassy);
    // each fold its own tone
    col *= (0.9 + 0.2 * mix(hL.z, hS.z, nearK)) * (0.94 + 0.12 * hL.x);
    // a Sidewinder's granite hillside, a burnt forest's char and ash (off the tread)
    float granite = smoothstep(-1.3, -2.6, vLand.z);
    col = mix(col, ${v3(G.granite)} * (0.86 + 0.24 * hS.y), granite * 0.8);
    float owBurn = step(0.5, vBerm.z * 1.4 - 0.25 + (hS.y - 0.5) * 0.5);
    col = mix(col, mix(${v3(G.char)}, ${v3(G.ash)}, step(0.93, hS.z * 0.6 + hL.x * 0.5)) * (0.8 + 0.5 * hS.x), owBurn);
    // a vista's valley: all meadow
    owNoCanopy = owVista;
    col = mix(col, ${v3(G.meadow)} * (0.88 + 0.22 * hL.z), owVista * (1.0 - owBurn) * 0.85);
    // the tread over all of it: pale, a darker rim just outside its edge, a berm's wall a shade deeper with a pale lip
    float rim = smoothstep(edge - aa, edge + aa, td) * (1.0 - smoothstep(edge + 0.3 - aa, edge + 0.3 + aa, td)) * (1.0 - wall);
    col = mix(col, col * 0.62 + ${v3(G.trailEdge)} * 0.2, rim * (1.0 - smoothstep(60.0, 140.0, owFar)));
    vec3 dirt = ${v3(G.trail)} * (0.95 + 0.1 * hS.z * nearK);
    dirt = mix(dirt, ${v3(G.trailEdge)} * (0.92 + 0.16 * hS.y), wall * (1.0 - ribbon) * (1.0 - lip));
    dirt *= 1.0 + 0.1 * lip + 0.06 * ribbon * (1.0 - smoothstep(0.0, 0.5, td)) + 0.1 * granite + 0.14 * owVista;
    col = mix(col, dirt, tread);
    if (uFar > 0.0 && owVista > 0.0) {
      float owLean = clamp(dot(normalize(vOwN), ${glvSun}) - ${sunY}, -0.15, 0.15);
      col *= 1.0 + uFar * owVista * (2.2 * owLean * (1.0 - tread) + 0.3 * tread * smoothstep(200.0, 600.0, owFar));
    }
    diffuseColor.rgb *= col;
    // each fold tilted a little: the facets catch the light differently (none on the tread, which stays one ribbon)
    vec3 tilt = (vec3(hS.x, 0.0, hS.y) - vec3(0.5, 0.0, 0.5)) * 0.42 * nearK + (vec3(hL.x, 0.0, hL.y) - vec3(0.5, 0.0, 0.5)) * 0.3;
    owGroundN = normalize(normalize(vOwN) + tilt * (1.0 - tread));${DAPPLE_DEEPEN > 0 ? '\n    owOpen = vLand.y;' : ''}${LOW_SUN ? '\n    owGround = 1.0;\n    owRim = 0.0;' : ''}
  }
`,
      )
      // (the ruts' strip, ruts.js, darkens its grooves by vertex colour: on flat pale paper they need to be deeper and browner to read)
      .replace('#include <color_fragment>', '#include <color_fragment>\n#ifdef USE_COLOR\n  diffuseColor.rgb *= mix( vec3( 0.5, 0.36, 0.26 ), vec3( 1.0 ), smoothstep( 0.5, 0.98, vColor.g ) );\n#endif')
      .replace('#include <normal_fragment_maps>', `normal = normalize(mat3(viewMatrix) * owGroundN);`);
  };
  mat.customProgramCacheKey = () => 'ow-terrain-paper';
  return mat;
}

/**
 * The same ground material with vertex colours multiplied in (the same shader patch, the same
 * textures: a separate program only for the `vertexColors` define). world/ruts.js draws a long
 * steep's ruts with it, darkening the grooves.
 */
export function terrainVariant(base, key) {
  if (kit.on) return kit.terrainVariant(base);
  const m = PAPER_STYLE || base.isMeshLambertMaterial ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, vertexColors: true }); // (Lambert: the low-poly's ground)
  m.onBeforeCompile = base.onBeforeCompile;
  m.defines = { ...base.defines };
  m.customProgramCacheKey = () => base.customProgramCacheKey() + '-' + key;
  return m;
}

/**
 * The mushroom trip's ground (docs/features/mushroom-trip.md; the owner: "The mushroom trip needs to be very colorful.
 * More mushrooms throughout, none of the grey ground, the ground should be covered with flowers and mushrooms.  Colorful
 * and trippy."): the same ground (classic or paper) with the field's floor painted in big soft patches of magenta,
 * violet, teal and orange (a fixed function of where: nothing moves), the photo's light and dark kept in it. A separate program, drawn only on the tiles by a field (Terrain._build): Original's
 * own shader text is not touched (tests/original-shader.test.mjs). aTrip is tripplan.js fieldGround (the whole trip,
 * fading after the trees come back). The tread a rainbow along z (the owner: "What if the trail was a rainbow?";
 * tripplan.js treadRainbow), with a dark rim outside its edge.
 */
// the tread's rainbow: its brightness from the photo's (a + b x its luminance, clamped to c..d), and how much the rim darkens
const RAINBOW_LIGHT = [0.4, 1.2, 0.55, 0.9];
const RAINBOW_WHITE = 0.1;
const RAINBOW_RIM = 0.8;
const RAINBOW_WALL = 0.5;
export const RAINBOW = { period: RAINBOW_PERIOD, phase: RAINBOW_PHASE, across: RAINBOW_ACROSS, light: RAINBOW_LIGHT, white: RAINBOW_WHITE, rim: RAINBOW_RIM, wall: RAINBOW_WALL }; // (src/gpu/terrain.js)
export const TRIP_PALETTE = [[0.62, 0.03, 0.38], [0.3, 0.06, 0.62], [0.02, 0.3, 0.3], [0.75, 0.22, 0.02]]; // linear
const TRIP_GLSL = /* glsl */ `
    float owTripG = smoothstep(0.2, 0.7, vTrip);
    float owTrip = owTripG * (1.0 - tread);
    if (owTrip > 0.0) {
      vec2 owQ = vWPos.xz;
      float owP = sin(owQ.x * 0.061 + 1.7 * sin(owQ.y * 0.043)) + sin(owQ.y * 0.057 + 1.9 * sin(owQ.x * 0.039 + 1.3)) + 0.6 * sin((owQ.x + owQ.y) * 0.13 + 2.0 * sin(owQ.x * 0.021));
      owP += 0.3 * sin(owQ.x * 0.37 + 2.1 * sin(owQ.y * 0.23)) * sin(owQ.y * 0.33 + 1.7 * sin(owQ.x * 0.29)); // (ragged edges between the patches)
      float owU = fract(owP * 0.25 + 0.5) * 4.0;
      int owI = int(owU);
      vec3 owPal[4] = vec3[4](${TRIP_PALETTE.map((c) => `vec3(${c.map((n) => n.toFixed(3)).join(', ')})`).join(', ')});
      vec3 owC = mix(owPal[owI], owPal[(owI + 1) - 4 * ((owI + 1) / 4)], smoothstep(0.3, 0.7, fract(owU)));
      float owLum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col, owC * clamp(0.25 + 3.4 * owLum, 0.4, 1.35), owTrip); // (the photo's light and dark kept in it)
    }
    if (owTripG > 0.0) {
      // the tread a rainbow (tripplan.js treadRainbow, by z: the same numbers), brighter than the patches and a dark rim
      // just outside its edge, so the trail still reads against the painted ground
      float owAcross = clamp(vLand.w / edge, -1.0, 1.0); // (signed across the tread: its bands run along it, side by side)
      vec3 owRb = 0.5 + 0.5 * cos(6.2831853 * (vWPos.z / ${RAINBOW_PERIOD.toFixed(1)} + ${RAINBOW_ACROSS.toFixed(3)} * owAcross - vec3(${RAINBOW_PHASE.map((n) => n.toFixed(6)).join(', ')})));
      owRb = mix(owRb, vec3(1.0), ${RAINBOW_WHITE.toFixed(2)}); // (a little paler than the pure hue: lighter than any patch beside it)
      owRb *= 1.0 - ${RAINBOW_WALL.toFixed(2)} * wall * (1.0 - ribbon); // (a berm's wall a shade deeper than the ribbon, as on the plain ground, so the tread's edge still shows)
      float owTl = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col, owRb * clamp(${RAINBOW_LIGHT[0].toFixed(2)} + ${RAINBOW_LIGHT[1].toFixed(2)} * owTl, ${RAINBOW_LIGHT[2].toFixed(2)}, ${RAINBOW_LIGHT[3].toFixed(2)}), owTripG * tread);
      float owRim = (1.0 - ribbon) * (1.0 - smoothstep(edge + 0.4, edge + 0.95, td)); // (on a berm's wall too: the ribbon's edge shows against it)
      col *= 1.0 - ${RAINBOW_RIM.toFixed(2)} * owRim * owTripG;
    }
    diffuseColor.rgb *= col;`;

/** `base` (makeTerrainMaterial's, classic or paper) with the trip's colour patched in before the ground's colour is applied. */
export function tripTerrainVariant(base) {
  if (kit.on) return kit.tripTerrain(base);
  const m = base.clone();
  m.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer);
    if (!shader.fragmentShader.includes('diffuseColor.rgb *= col;')) throw new Error('terrain.js tripTerrainVariant: the ground shader changed');
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTrip;\nvarying float vTrip;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrip = aTrip;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTrip;').replace('    diffuseColor.rgb *= col;', TRIP_GLSL);
  };
  m.defines = { ...base.defines, ...(LOOK2 ? { OW_TRIP: '' } : {}) };
  m.customProgramCacheKey = () => base.customProgramCacheKey() + '-trip';
  return m;
}

class Tile {
  constructor(x, z, size) {
    this.x = x;
    this.z = z;
    this.size = size;
    this.mesh = null;
    this.lastUsed = 0;
  }
}

export class Terrain {
  constructor(scene, material) {
    this.material = material;
    this.tripMaterial = tripTerrainVariant(material); // (the tiles by a mushroom field: compiled when the first one is drawn, or warmed: main.js tripKit)
    this.view = VIEW; // m out to which the ground is drawn: VIEW, or more in a long view (update)
    this.group = new THREE.Group();
    this.group.name = 'terrain';
    scene.add(this.group);
    this.tiles = new Map();
    this.visible = [];
    this.wanted = [];
    this.pending = [];
    this.lastX = Infinity;
    this.lastZ = Infinity;
    this.dirty = false; // the wanted tile set differs from what is on screen
    this.frame = 0;
  }

  _collect(x, z, size, cx, cz, out) {
    const dx = Math.max(x - cx, 0, cx - (x + size));
    const dz = Math.max(z - cz, 0, cz - (z + size));
    const dist = Math.hypot(dx, dz);
    if (dist > this.view) return;
    if (size > MIN && dist < SPLIT[size]) {
      const h = size / 2;
      this._collect(x, z, h, cx, cz, out);
      this._collect(x + h, z, h, cx, cz, out);
      this._collect(x, z + h, h, cx, cz, out);
      this._collect(x + h, z + h, h, cx, cz, out);
    } else {
      out.push(x, z, size, dist);
    }
  }

  _tile(x, z, size) {
    const key = `${size}:${x}:${z}`;
    let t = this.tiles.get(key);
    if (!t) {
      t = new Tile(x, z, size);
      this.tiles.set(key, t);
    }
    return t;
  }

  _build(t) {
    const trip = !!tripZone(t.z + t.size / 2, t.size / 2 + GROUND_LEAD); // (a mushroom field's coloured ground: tripTerrainVariant)
    const geo = buildTileGeometry(t.x, t.z, t.size, trip);
    const mesh = new THREE.Mesh(geo, trip ? this.tripMaterial : this.material);
    mesh.position.set(t.x, 0, t.z);
    mesh.receiveShadow = true;
    // The ground shader is the costliest in the scene and most of the ground is hidden
    // behind trunks and undergrowth: draw it after them so the depth test rejects it.
    mesh.renderOrder = 1;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.visible = false;
    this.group.add(mesh);
    t.mesh = mesh;
  }

  /** @param {boolean} sync build everything needed right now (used while loading) */
  update(camX, camZ, sync = false) {
    this.frame++;
    if (Math.hypot(camX - this.lastX, camZ - this.lastZ) > 3 || sync) {
      this.lastX = camX;
      this.lastZ = camZ;
      // a long view draws the ground further out, grown and shrunk with the camera's z (vistaplan.js rollFar: the end of the ground stays in the haze)
      const view = (this.view = VIEW + (FAR_VIEW - VIEW) * rollFar(camZ));
      const list = [];
      const r0x = Math.floor((camX - view) / ROOT);
      const r1x = Math.floor((camX + view) / ROOT);
      const r0z = Math.floor((camZ - view) / ROOT);
      const r1z = Math.floor((camZ + view) / ROOT);
      for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) this._collect(rx * ROOT, rz * ROOT, ROOT, camX, camZ, list);
      this.wanted = [];
      this.pending = [];
      for (let i = 0; i < list.length; i += 4) {
        const t = this._tile(list[i], list[i + 1], list[i + 2]);
        t.dist = list[i + 3];
        this.wanted.push(t);
        if (!t.mesh) this.pending.push(t);
      }
      this.pending.sort((a, b) => b.dist - a.dist); // pop() takes nearest
      this.dirty = true;
    }
    // Build a few tiles per frame; swap the visible set once the new one is complete.
    const budget = sync ? Infinity : 1; // ~1 ms per tile on the main thread
    let built = 0;
    while (this.pending.length && built < budget) {
      this._build(this.pending.pop());
      built++;
    }
    if (this.dirty && this.pending.length === 0) {
      for (const t of this.visible) t.mesh.visible = false;
      for (const t of this.wanted) {
        t.mesh.visible = true;
        t.lastUsed = this.frame;
      }
      this.visible = this.wanted;
      this.dirty = false;
      this._evict();
    }
  }

  /** Every tile again at the next update (a ride's own wood came or went: land.js setWood). */
  redo() {
    for (const t of this.tiles.values()) {
      if (!t.mesh) continue;
      t.mesh.geometry.setIndex(null); // (shared between tiles)
      t.mesh.geometry.dispose();
    }
    this.restore();
  }

  /**
   * After a lost WebGL context: every tile's arrays went on upload (freeArray), so all tiles go and are built again
   * (the next update). Not disposed: their buffers died with the old context (a dispose would only ask the new one to
   * delete objects it never had).
   */
  restore() {
    for (const t of this.tiles.values()) if (t.mesh) this.group.remove(t.mesh);
    this.tiles.clear();
    this.visible = [];
    this.wanted = [];
    this.pending = [];
    this.lastX = this.lastZ = Infinity;
  }

  _evict() {
    if (this.tiles.size < 700) return;
    const old = [...this.tiles.entries()].filter(([, t]) => t.lastUsed !== this.frame && t.mesh).sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    for (let i = 0; i < old.length - 250; i++) {
      const [key, t] = old[i];
      this.group.remove(t.mesh);
      t.mesh.geometry.setIndex(null); // index buffer is shared between tiles
      t.mesh.geometry.dispose();
      this.tiles.delete(key);
    }
  }
}
