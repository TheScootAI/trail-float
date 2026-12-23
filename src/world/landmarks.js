// Landmarks: the things people built that show from a long way off. A TV tower on each
// mountain's crest (the showpiece), a barn in each meadow, and in the gaps between places a
// power line crossing the trail, a fire lookout, wind turbines and an old water tower.
//
// land.js owns where each stands and what is solid (trailLandmarks, landmarkCollide); this
// draws them. Everything is stretched unit shapes (boxes, cylinders, cones), baked into one
// mesh per material and level of detail when a landmark comes within range and dropped
// behind you: two to five draw calls a landmark, and nothing drawn or run when none is about.
// (They were instanced meshes first, one per shape: a water tower was seven draws, fourteen
// with its shadows.)
//
// THE FAR-DRAW RULE. The scene's fog hides everything by about 300 m, so a tower 100 m tall
// would never be seen from further than a tree. Tall steel is therefore drawn with its own
// fog (FAR_FOG_GLSL): the usual haze up to a few metres above the camera's own height, thinning to a
// far lighter one 40 m above it ("the haze lies in the valleys", as env.js has it for
// the camera on a mountain). So a mast rises out of the haze over the treetops while its
// foot, and anything short, fades exactly as the forest does: there is nothing to pop. (Original since LOOK2: by height in the view, RISE.)
// Tall steel has three levels of detail: the lattice itself (inside LOD_LATTICE), the furniture
// round it (fences, huts, dishes, guys: inside LOD_NEAR), and beyond the lattice's range a few
// solid boxes of the same outline, because a 24 cm steel angle 150 m away is half a pixel and
// a lattice of them is a flicker: the white bands of the mast vanished against the sky.

import * as THREE from 'three';
import { unitBox as toonBox, unitRound as toonRound } from '../toon/kit.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { groundHeight, landmarkAt, landmarkCollide, powerLineHeight, LANDMARK_PERIOD } from './land.js';
import { shared, FOG_HAZE_GLSL, skyAirGlsl } from './env.js';
import { makeRng, smoothstep } from '../util.js';

const LOD_LATTICE = 95; // m: steel lattice is drawn member by member inside this, as solid boxes beyond
// LOOK2: the one becomes the other over some metres: riding in, the lattice comes in round the solid boxes [from, to], and only
// then they go [from, to], so the mast is never see-through. In one frame it was a pole and then a lattice (pop-in.md).
const LATTICE_IN = [124, 102];
const BOXES_OUT = [102, 80];
const LOD_NEAR = 240; // m: fences, huts, stairs, dishes and guy wires are drawn inside this
const SHORT_RANGE = 330; // m: how far the landmarks no taller than a tree are kept (the fog has them by then)
// A mast 2.8 m wide is one pixel of a phone's screen at 500 m: no landmark at all. Beyond FAT
// the far mast (FAR_MAST wide, a little slimmer than the lattice: solid, it weighs more) is
// drawn wider in proportion to its distance, so it holds the width it has on screen at FAT
// (about 4 px at 844 x 390) all the way out. Nothing stands beside it to give the trick away.
import { kit as port } from '../gpu/kit.js'; // (`kit` is a landmark's own box of parts here)
import { KIT, LOOK2 } from '../styles.js';
const FAT = 170;
const FAR_MAST = 2.0;
const KEEP = 50; // m of hysteresis before one is dropped again

// (the Pixar style, KIT 'pixar': every part rounded off, the same extents; src/toon/kit.js)
const BOX = KIT === 'pixar' ? toonBox(0.1) : new THREE.BoxGeometry(1, 1, 1);
const CYL = KIT === 'pixar' ? toonRound(0.5) : new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
const CONE = KIT === 'pixar' ? toonRound(0) : new THREE.CylinderGeometry(0, 0.5, 1, 14);
const TAPER = KIT === 'pixar' ? toonRound(0.3, 12) : new THREE.CylinderGeometry(0.3, 0.5, 1, 12); // a mast that narrows to 0.6 of its foot
const PYRAMID = new THREE.CylinderGeometry(0, Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4); // a hip roof over a unit square
const GEOMETRY = { box: BOX, cyl: CYL, cone: CONE, taper: TAPER, pyramid: PYRAMID };
// three blades in the xy plane about the origin, each one unit long: the root broad, the tip fine
const ROTOR = (() => {
  const blade = () => new THREE.CylinderGeometry(0.012, 0.045, 1, 4).scale(1, 1, 0.3).translate(0, 0.5, 0);
  const g = mergeGeometries([blade(), blade().rotateZ((2 * Math.PI) / 3), blade().rotateZ((4 * Math.PI) / 3)]);
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0.8), 3));
  return g;
})();

const UP = new THREE.Vector3(0, 1, 0);
const _m = new THREE.Matrix4();
const _w = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _d = new THREE.Vector3();
const _e = new THREE.Euler();
const _n = new THREE.Matrix3();
const _v = new THREE.Vector3();

// paint, as linear colour
const ORANGE = [0.86, 0.13, 0.03]; // aviation orange
const WHITE = [0.8, 0.8, 0.78];
const FAR_WHITE = [0.5, 0.52, 0.55]; // the white bands of a mast seen whole and far off: lit white is the colour of the haze, and the mast would read half its height
const GALV = [0.42, 0.45, 0.48]; // galvanised steel
const CONCRETE = [0.52, 0.51, 0.47];
const GRAVEL = [0.4, 0.38, 0.34];
const DARK = [0.06, 0.065, 0.07];
const BARN_RED = [0.45, 0.06, 0.04];
const ROOF_GREEN = [0.1, 0.2, 0.12];
const ROOF_TIN = [0.34, 0.36, 0.38];
const GLASS = [0.1, 0.16, 0.2];
// tints for the timber texture (a mid brown: near white shows the wood as it is)
const TIMBER = [1.0, 0.86, 0.7];
const OLD_TIMBER = [0.8, 0.78, 0.74]; // weathered grey
const shade = (rgb, k) => [rgb[0] * k, rgb[1] * k, rgb[2] * k];

/**
 * LOOK2: how high in the view (height over distance) tall steel is lost in the haze, and from where it is clear of it. By height alone
 * (4 to 42 m over the eye, below) a mast 600 m off came out of the haze lower than the tops of trees 300 m off, which the haze
 * hides but which still stand in front: they cut it off in the open sky in the shape of a treetop. And what is lost goes to the sky
 * that is behind it there, not to the haze's own colour. `thin`: the haze up there, times `far`, cubed and not to the fourth: red pales with distance, and is gone by the end of the range.
 */
export const RISE = { from: 0.075, to: 0.2, thin: 1.08 };
/** The far fog (see the top of the file). `far` is the density of the haze high above the camera. */
const farFog = (far) => LOOK2 ? /* glsl */ `
#ifdef USE_FOG
  {
    vec3 owTo = normalize(vWPos - cameraPosition);
    float owFog = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth${FOG_HAZE_GLSL});
    float owFar = vFogDepth * ${(far * RISE.thin).toFixed(6)};
    owFog = mix(owFog, min(owFog, 1.0 - exp(-owFar * owFar * owFar)), smoothstep(${RISE.from.toFixed(3)}, ${RISE.to.toFixed(3)}, owTo.y));
    vec3 owHaze = mix(fogColor, OW_FOG_SUN, owSunScatter(owTo)); // (low down the far range's hazed foot is behind it, not the sky)
    gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(owHaze, owSkyAir(owTo, fogColor), smoothstep(0.03, 0.1, owTo.y)), owFog);
  }
#endif
` : /* glsl */ `
#ifdef USE_FOG
  {
    float owLift = smoothstep(4.0, 42.0, vWPos.y - cameraPosition.y);
    float owFog = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth${FOG_HAZE_GLSL});
    float owFar = vFogDepth * ${far.toFixed(6)};
    owFar *= owFar;
    owFog = mix(owFog, min(owFog, 1.0 - exp(-owFar * owFar)), owLift); // (the far haze has a harder edge: clear, then gone)
    vec3 owFogCol = mix(fogColor, OW_FOG_SUN, owSunScatter(normalize(vWPos - cameraPosition)));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, owFogCol, owFog);
  }
#endif
`;
function patchFarFog(material, far) {
  if (port.on) return port.farFog(material, far, RISE);
  material.onBeforeCompile = (shader) => {
    const before = shader.fragmentShader;
    shader.fragmentShader = before.replace('#include <fog_fragment>', farFog(far));
    if (LOOK2) shader.fragmentShader = shader.fragmentShader.replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>' + skyAirGlsl());
    if (before === shader.fragmentShader) console.warn('far fog patch did not apply (three.js chunk changed?)');
  };
  material.customProgramCacheKey = () => 'farfog' + far;
  return material;
}

// Warning lights: points that never shrink below a few pixels, so they show however far off
// the tower is; they dim with distance by themselves (a light carries through haze far
// better than the steel does). Blink is (period s, phase 0..1, share of the period lit); a
// light is never quite out, which is also what lets a still frame show them.
const LIGHT_VERT = /* glsl */ `
attribute vec3 aBlink;
attribute float aSize;
uniform float uTime;
uniform float uScale;
uniform float uMinPx;
varying float vLit;
varying float vFade;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = -mv.z;
  float t = fract(uTime / aBlink.x + aBlink.y);
  float on = smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(aBlink.z, aBlink.z + 0.12, t));
  vLit = 0.3 + 0.7 * on;
  float k = dist * FAR_DENSITY;
  vFade = exp(-k * k);
  gl_PointSize = max(uMinPx * (0.75 + 0.25 * on), aSize * uScale / dist) ;
}`;
const LIGHT_FRAG = /* glsl */ `
precision highp float;
varying float vLit;
varying float vFade;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float core = smoothstep(0.8, 0.35, r);
  float glow = smoothstep(1.0, 0.0, r);
  float a = (core + glow * glow * 0.5) * vLit * vFade;
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(vec3(0.9, 0.03, 0.01), vec3(1.9, 0.14, 0.07), core * vLit), min(a, 1.0));
}`;

/** Collects the parts of one landmark, in buckets by material and level of detail. */
class Kit {
  constructor() {
    this.buckets = new Map(); // "material:lod" -> [{ shape, m (16 numbers), rgb }]
    this.lines = { near: [], all: [] }; // world xyz pairs
    this.lights = []; // [x, y, z, period, phase, lit, size]
    this.frame(0, 0, 0, 0);
  }
  /** Parts that follow are given in this frame: origin (x, y, z), turned by yaw about y. */
  frame(x, y, z, yaw) {
    this.world = new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromAxisAngle(UP, yaw), _s.set(1, 1, 1));
  }
  _push(to, shape, rgb) {
    let b = this.buckets.get(to);
    if (!b) this.buckets.set(to, (b = []));
    b.push({ shape, m: _w.multiplyMatrices(this.world, _m).toArray(), rgb });
  }
  /** A shape centred at (x, y, z), sized (sx, sy, sz), turned by yaw then tilted (rx, rz). `to` is "material:lod". */
  put(to, shape, x, y, z, sx, sy, sz, rgb, yaw = 0, rx = 0, rz = 0) {
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, yaw, rz, 'YXZ')), _s.set(sx, sy, sz));
    this._push(to, shape, rgb);
  }
  /** A shape stretched from a to b (its y axis along the way), tx by tz thick. */
  beam(to, shape, ax, ay, az, bx, by, bz, tx, tz, rgb, twist = 0) {
    _d.set(bx - ax, by - ay, bz - az);
    const len = _d.length();
    _q.setFromUnitVectors(UP, _d.divideScalar(len));
    if (twist) _q.multiply(_q2.setFromAxisAngle(UP, twist));
    _m.compose(_p.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), _q, _s.set(tx, len, tz));
    this._push(to, shape, rgb);
  }
  /** A straight wire between two points given in the current frame. */
  wire(lod, ax, ay, az, bx, by, bz) {
    _p.set(ax, ay, az).applyMatrix4(this.world);
    this.lines[lod].push(_p.x, _p.y, _p.z);
    _p.set(bx, by, bz).applyMatrix4(this.world);
    this.lines[lod].push(_p.x, _p.y, _p.z);
  }
  light(x, y, z, period, phase, lit, size) {
    _p.set(x, y, z).applyMatrix4(this.world);
    this.lights.push(_p.x, _p.y, _p.z, period, phase, lit, size);
  }
  /**
   * A square lattice mast between heights y0 and y1, half as wide as hw(y) says, in `n`
   * sections: four legs, a ring of girts at each joint and an X on each face.
   */
  lattice(to, y0, y1, n, hw, t, colour) {
    for (let i = 0; i < n; i++) {
      const a = y0 + ((y1 - y0) * i) / n;
      const b = y0 + ((y1 - y0) * (i + 1)) / n;
      const wa = hw(a);
      const wb = hw(b);
      const rgb = colour(i, (a + b) / 2);
      for (const [ex, ez] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        this.beam(to, 'box', ex * wa, a, ez * wa, ex * wb, b, ez * wb, t, t, rgb);
        // the face from this corner round to the next: (ex, ez) -> (-ez, ex)
        const fx = -ez;
        const fz = ex;
        if (wb > 0.05) this.beam(to, 'box', ex * wb, b, ez * wb, fx * wb, b, fz * wb, t * 0.65, t * 0.65, rgb);
        this.beam(to, 'box', ex * wa, a, ez * wa, fx * wb, b, fz * wb, t * 0.5, t * 0.5, rgb);
        this.beam(to, 'box', fx * wa, a, fz * wa, ex * wb, b, ez * wb, t * 0.5, t * 0.5, rgb);
      }
    }
  }
}

// --- the landmarks ----------------------------------------------------------------------

function buildTvTower(lm, kit) {
  kit.frame(lm.x, lm.y, lm.z, lm.yaw);
  const H = lm.mast;
  const HW = 1.4; // half the width of the mast
  const BANDS = 9;
  const band = (y) => (Math.floor((y / H) * BANDS) % 2 === 0 ? ORANGE : WHITE);
  // near: the lattice, 28 sections of 5 m
  kit.lattice('steel:lattice', 0.5, H, 28, () => HW, 0.24, (i, y) => band(y));
  // far: one solid box a band (Landmarks.update fattens them with distance: see FAT)
  for (let i = 0; i < BANDS; i++) kit.put('steel:far', 'box', 0, ((i + 0.5) * H) / BANDS, 0, FAR_MAST, H / BANDS, FAR_MAST, i % 2 ? FAR_WHITE : ORANGE);
  // the antenna: a pole in four bands, with a top hat
  for (let i = 0; i < 4; i++) {
    kit.put('steel:near', 'box', 0, H + 1.5 + i * 3, 0, 0.55, 3, 0.55, i % 2 ? ORANGE : WHITE);
    kit.put('steel:far', 'box', 0, H + 1.5 + i * 3, 0, 1.1, 3, 1.1, i % 2 ? ORANGE : FAR_WHITE);
  }
  kit.put('steel:near', 'cyl', 0, H + 0.1, 0, 3.4, 0.2, 3.4, GALV);
  // panel antennas round the top of the mast, a work platform under them
  for (const y of [H - 12, H - 6]) {
    for (let f = 0; f < 4; f++) {
      const a = (f * Math.PI) / 2;
      kit.put('steel:near', 'box', Math.sin(a) * (HW + 0.45), y, Math.cos(a) * (HW + 0.45), 1.1, 2.8, 0.28, WHITE, a);
    }
  }
  kit.put('steel:far', 'box', 0, H - 9, 0, 3.6, 9, 3.6, FAR_WHITE); // (what the panels add up to from afar)
  kit.put('steel:near', 'box', 0, H - 15.5, 0, 5.2, 0.16, 5.2, GALV);
  // microwave drums: on a face of the mast, looking out
  for (const [y, face, dia] of [[112, 0, 2.6], [108, 2, 3], [84, 1, 3.2], [79, 3, 2.4], [58, 0, 2.2]]) {
    const a = (face * Math.PI) / 2 + 0.25;
    const sx = Math.sin(a);
    const sz = Math.cos(a);
    kit.beam('steel:all', 'cyl', sx * HW, y, sz * HW, sx * (HW + 1.1), y, sz * (HW + 1.1), dia, dia, WHITE);
    kit.beam('steel:near', 'cyl', sx * (HW + 1.1), y, sz * (HW + 1.1), sx * (HW + 1.16), y, sz * (HW + 1.16), dia * 0.86, dia * 0.86, shade(WHITE, 0.6));
  }
  // red lights: a flashing beacon on the antenna, steady pairs down the mast
  kit.light(0, lm.height + 0.4, 0, 2.4, 0, 0.3, 7);
  for (const y of [H, (H * 2) / 3, H / 3]) {
    kit.light(HW + 0.3, y, HW + 0.3, 2.4, 0.5, 0.8, 4);
    kit.light(-HW - 0.3, y, -HW - 0.3, 2.4, 0.5, 0.8, 4);
  }
  // the compound: a gravel pad, a plinth, a wire fence with a gate, an equipment hut
  const F = lm.half;
  kit.put('steel:near', 'box', 0, -0.35, 0, 2 * F + 3, 0.8, 2 * F + 3, GRAVEL);
  kit.put('steel:all', 'box', 0, 0.1, 0, 4.4, 1.0, 4.4, CONCRETE);
  const FH = 2.3;
  const N = 6; // bays a side
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2;
    const cs = Math.cos(a);
    const sn = Math.sin(a);
    const at = (u, v) => [u * cs + v * sn, -u * sn + v * cs]; // u along the side, v out to it
    for (let i = 0; i < N; i++) {
      const [px, pz] = at(-F + (2 * F * i) / N, F);
      kit.put('steel:near', 'box', px, FH / 2 - 0.15, pz, 0.09, FH + 0.3, 0.09, GALV);
    }
    const [mx, mz] = at(0, F);
    for (let r = 0; r < 6; r++) kit.put('steel:near', 'box', mx, 0.12 + (r * (FH - 0.2)) / 5, mz, 2 * F, r === 0 || r === 5 ? 0.06 : 0.03, 0.04, GALV, a);
    // barbed-wire arms leaning out along the top
    kit.put('steel:near', 'box', mx + sn * 0.12, FH + 0.14, mz + cs * 0.12, 2 * F, 0.025, 0.025, shade(GALV, 0.8), a);
  }
  // the gate, toward the trail: two heavier posts and a yellow notice
  for (const e of [-1, 1]) kit.put('steel:near', 'box', e * 1.6, FH / 2, F, 0.16, FH + 0.2, 0.16, shade(GALV, 0.8));
  kit.put('steel:near', 'box', 0, 1.45, F + 0.06, 0.8, 0.55, 0.04, [0.9, 0.62, 0.03]);
  const h = lm.hut;
  kit.put('steel:near', 'box', h.lx, h.h / 2, h.lz, h.hw * 2, h.h, h.hd * 2, [0.62, 0.62, 0.56]);
  kit.put('steel:near', 'box', h.lx, h.h + 0.08, h.lz, h.hw * 2 + 0.4, 0.16, h.hd * 2 + 0.4, shade(CONCRETE, 0.55));
  kit.put('steel:near', 'box', h.lx - h.hw - 0.03, 1.02, h.lz + 0.6, 0.06, 2.04, 0.95, [0.1, 0.2, 0.16]); // door, toward the mast
  kit.put('steel:near', 'box', h.lx + 0.3, h.h + 0.5, h.lz - 0.8, 0.9, 0.7, 0.9, GALV); // a vent
  // the feeder: a cable tray from the hut to the mast
  kit.beam('steel:near', 'box', h.lx - h.hw, 2.45, h.lz, HW, 2.45, 0, 0.3, 0.08, GALV);
  // guys: from each level of the mast to each anchor, and the block it is made fast to
  for (const a of lm.anchors) {
    kit.frame(0, 0, 0, 0);
    kit.put('steel:near', 'box', a.x, a.y + 0.25, a.z, 1.4, 1.3, 1.4, CONCRETE, Math.atan2(a.x - lm.x, a.z - lm.z));
    const d = Math.hypot(a.x - lm.x, a.z - lm.z);
    for (const y of lm.guyLevels) kit.wire('near', lm.x + ((a.x - lm.x) / d) * HW, lm.y + y, lm.z + ((a.z - lm.z) / d) * HW, a.x, a.y + 0.9, a.z);
  }
}

function buildFireTower(lm, kit) {
  kit.frame(lm.x, lm.y, lm.z, lm.yaw);
  const rng = makeRng(lm.j * 31 + 5);
  const T = 'timber:all';
  const FL = lm.floor;
  const hw = (y) => lm.foot + ((lm.neck - lm.foot) * y) / FL;
  const wood = () => shade(TIMBER, 0.8 + rng() * 0.3);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [ex, ez] of corners) kit.beam(T, 'box', ex * hw(-0.6), -0.6, ez * hw(-0.6), ex * lm.neck, FL, ez * lm.neck, 0.3, 0.3, wood());
  // four tiers: girts, an X on each face, and a flight of stairs zigzagging up inside
  const TIERS = 4;
  for (let i = 0; i < TIERS; i++) {
    const a = (FL * i) / TIERS + (i === 0 ? 0.25 : 0);
    const b = (FL * (i + 1)) / TIERS;
    const wa = hw(a);
    const wb = hw(b);
    for (const [ex, ez] of corners) {
      const fx = -ez;
      const fz = ex;
      kit.beam(T, 'box', ex * wb, b, ez * wb, fx * wb, b, fz * wb, 0.16, 0.2, wood());
      kit.beam('timber:near', 'box', ex * wa, a, ez * wa, fx * wb, b, fz * wb, 0.11, 0.11, wood());
      kit.beam('timber:near', 'box', fx * wa, a, fz * wa, ex * wb, b, ez * wb, 0.11, 0.11, wood());
    }
    // stairs: up along x, back the other way on the next tier, on alternate sides of the middle
    const dir = i % 2 ? -1 : 1;
    const z = dir * 0.62;
    const run = 1.25;
    const y0 = (FL * i) / TIERS;
    for (const e of [-0.42, 0.42]) {
      kit.beam('timber:near', 'box', -dir * run, y0 + 0.05, z + e, dir * run, b + 0.05, z + e, 0.07, 0.2, wood());
      kit.beam('timber:near', 'box', -dir * run, y0 + 1.0, z + e, dir * run, b + 1.0, z + e, 0.06, 0.06, wood()); // handrail
    }
    const STEPS = 9;
    for (let k = 0; k < STEPS; k++) {
      const u = (k + 0.5) / STEPS;
      kit.put('timber:near', 'box', dir * run * (2 * u - 1), y0 + (b - y0) * u + 0.12, z, 0.3, 0.05, 0.8, wood());
    }
    // a landing at the head of the flight, reaching across to the foot of the next
    if (i < TIERS - 1) kit.put('timber:near', 'box', dir * (run + 0.45), b + 0.02, 0, 0.95, 0.08, 2.2, wood());
  }
  // the cab: a deck with a rail round it, low walls, a band of windows, a green hip roof
  const DECK = 2.75; // half
  const CAB = 1.85;
  kit.put(T, 'box', 0, FL + 0.1, 0, DECK * 2, 0.2, DECK * 2, shade(TIMBER, 0.7));
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2;
    const cs = Math.cos(a);
    const sn = Math.sin(a);
    const at = (u, v) => [u * cs + v * sn, -u * sn + v * cs];
    const [wx, wz] = at(0, CAB);
    kit.put(T, 'box', wx, FL + 0.2 + 0.5, wz, CAB * 2 + 0.12, 1.0, 0.12, shade(TIMBER, 0.95), a);
    kit.put('steel:all', 'box', wx - sn * 0.03, FL + 1.8, wz - cs * 0.03, CAB * 2, 1.2, 0.05, GLASS, a);
    kit.put(T, 'box', wx, FL + 2.48, wz, CAB * 2 + 0.12, 0.16, 0.14, shade(TIMBER, 0.8), a);
    for (const u of [-1, -0.33, 0.33, 1]) {
      const [px, pz] = at(u * CAB, CAB);
      kit.put('timber:near', 'box', px, FL + 1.8, pz, 0.1, 1.3, 0.14, shade(TIMBER, 0.85), a);
    }
    const [rx, rz] = at(0, DECK - 0.06);
    for (const y of [0.55, 1.05]) kit.put('timber:near', 'box', rx, FL + 0.2 + y, rz, DECK * 2, 0.07, 0.07, wood(), a);
    for (const u of [-1, -0.5, 0, 0.5]) {
      const [px, pz] = at(u * (DECK - 0.06), DECK - 0.06);
      kit.put('timber:near', 'box', px, FL + 0.2 + 0.52, pz, 0.09, 1.06, 0.09, wood());
    }
  }
  kit.put('steel:all', 'pyramid', 0, FL + 2.56 + 0.75, 0, CAB * 2 + 1.5, 1.5, CAB * 2 + 1.5, ROOF_GREEN);
  kit.put('steel:near', 'box', 0, FL + 4.6, 0, 0.05, 1.4, 0.05, GALV); // lightning rod
}

function buildWaterTower(lm, kit) {
  kit.frame(lm.x, lm.y, lm.z, lm.yaw);
  const rng = makeRng(lm.j * 17 + 3);
  const T = 'timber:all';
  const FL = lm.floor;
  const wood = () => shade(OLD_TIMBER, 0.8 + rng() * 0.3);
  const leg = (i, y) => {
    const a = (i * Math.PI) / 3;
    const r = lm.ring + 0.5 * (1 - y / FL); // splayed a little
    return [Math.cos(a) * r, Math.sin(a) * r];
  };
  for (let i = 0; i < 6; i++) {
    const [ax, az] = leg(i, -0.6);
    const [bx, bz] = leg(i, FL);
    kit.beam(T, 'box', ax, -0.6, az, bx, FL, bz, 0.26, 0.26, wood());
    // girts and iron tie rods between this leg and the next, in three tiers
    for (let t = 0; t < 3; t++) {
      const y0 = (FL * t) / 3 + (t === 0 ? 0.3 : 0);
      const y1 = (FL * (t + 1)) / 3;
      const [p0x, p0z] = leg(i, y0);
      const [p1x, p1z] = leg(i, y1);
      const [q0x, q0z] = leg(i + 1, y0);
      const [q1x, q1z] = leg(i + 1, y1);
      kit.beam(T, 'box', p1x, y1 - 0.1, p1z, q1x, y1 - 0.1, q1z, 0.14, 0.18, wood());
      kit.beam('steel:near', 'box', p0x, y0, p0z, q1x, y1 - 0.1, q1z, 0.045, 0.045, DARK);
      kit.beam('steel:near', 'box', q0x, y0, q0z, p1x, y1 - 0.1, p1z, 0.045, 0.045, DARK);
    }
  }
  // the deck, the tank of staves with its iron hoops, the roof
  const R = lm.tank;
  const TANK = 4.6;
  kit.put(T, 'cyl', 0, FL + 0.12, 0, (R + 0.55) * 2, 0.24, (R + 0.55) * 2, shade(OLD_TIMBER, 0.7));
  kit.put(T, 'cyl', 0, FL + 0.24 + TANK / 2, 0, R * 2, TANK, R * 2, shade(OLD_TIMBER, 1.05));
  for (let i = 0; i < 6; i++) kit.put('steel:all', 'cyl', 0, FL + 0.5 + i * i * 0.1 + i * 0.3, 0, R * 2 + 0.07, 0.09, R * 2 + 0.07, DARK);
  kit.put('steel:all', 'cone', 0, FL + 0.24 + TANK + 0.95, 0, (R + 0.45) * 2, 1.9, (R + 0.45) * 2, [0.2, 0.13, 0.1]); // rusted tin
  kit.put('steel:near', 'cyl', 0, FL + 0.24 + TANK + 2.0, 0, 0.16, 0.5, 0.16, DARK);
  // the riser down the middle, and a spout swung out on the trail side
  kit.put('steel:all', 'cyl', 0, FL / 2, 0, 0.36, FL + 0.6, 0.36, [0.12, 0.1, 0.09]);
  kit.beam('steel:near', 'cyl', 0, FL + 0.6, R, 0, FL - 1.5, R + 2.3, 0.3, 0.3, [0.12, 0.1, 0.09]);
  // a ladder up one side, from the ground to the eave
  const lx = -(R + 0.62);
  for (const e of [-0.22, 0.22]) kit.beam('timber:near', 'box', lx - 0.5, 0, e, lx, FL + TANK, e, 0.06, 0.06, wood());
  const RUNGS = 30;
  for (let k = 1; k < RUNGS; k++) kit.put('timber:near', 'box', lx - 0.5 * (1 - k / RUNGS), ((FL + TANK) * k) / RUNGS, 0, 0.04, 0.04, 0.44, wood());
}

function buildBarn(lm, kit) {
  kit.frame(lm.x, lm.y, lm.z, lm.yaw);
  const rng = makeRng(lm.j * 13 + 1);
  const P = 'steel:all';
  const N = 'steel:near';
  const W = lm.w / 2;
  const D = lm.d / 2;
  const WALL = 4.4;
  const KNEE = [2.3, 7.3]; // where the gambrel breaks: half width, height
  const RIDGE = 8.7;
  const red = () => shade(BARN_RED, 0.85 + rng() * 0.3);
  kit.put(P, 'box', 0, 0.1, 0, lm.w + 0.3, 0.9, lm.d + 0.3, shade(CONCRETE, 0.8)); // field-stone footing
  kit.put(P, 'box', 0, WALL / 2 + 0.3, 0, lm.w, WALL, lm.d, BARN_RED);
  // gable ends: boards stepped in under the roof
  const TOP = WALL + 0.3;
  for (let y = TOP; y < RIDGE - 0.15; y += 0.4) {
    const ym = y + 0.2;
    const half = ym < KNEE[1] ? W - ((W - KNEE[0]) * (ym - TOP)) / (KNEE[1] - TOP) : (KNEE[0] * (RIDGE - ym)) / (RIDGE - KNEE[1]);
    for (const e of [-1, 1]) kit.put(P, 'box', 0, ym, e * (D - 0.06), Math.max(0.2, half * 2 - 0.1), 0.42, 0.12, red());
  }
  // the roof: two steep slabs and two shallow ones, over a ridge cap
  const LEN = lm.d + 0.9;
  for (const e of [-1, 1]) {
    kit.beam(P, 'box', e * (W + 0.35), TOP - 0.45, 0, e * KNEE[0], KNEE[1] + 0.05, 0, 0.14, LEN, ROOF_TIN);
    kit.beam(P, 'box', e * (KNEE[0] + 0.08), KNEE[1], 0, 0, RIDGE + 0.04, 0, 0.14, LEN, shade(ROOF_TIN, 1.12));
  }
  kit.put(N, 'box', 0, RIDGE + 0.08, 0, 0.3, 0.12, LEN, shade(ROOF_TIN, 0.7));
  // white trim: corner boards, the eaves, the great door with its X, the loft door, windows
  for (const ex of [-1, 1]) for (const ez of [-1, 1]) kit.put(N, 'box', ex * W, WALL / 2 + 0.3, ez * D, 0.22, WALL, 0.22, WHITE);
  const door = (z, face) => {
    const DW = 1.7;
    const DH = 3.3;
    kit.put(N, 'box', 0, 0.35 + DH / 2, z, DW * 2, DH, 0.08, shade(BARN_RED, 0.7));
    for (const e of [-1, 1]) kit.put(N, 'box', e * DW, 0.35 + DH / 2, z + face * 0.03, 0.2, DH + 0.2, 0.1, WHITE);
    kit.put(N, 'box', 0, 0.35 + DH, z + face * 0.03, DW * 2 + 0.2, 0.2, 0.1, WHITE);
    kit.put(N, 'box', 0, 0.35 + DH / 2, z + face * 0.03, 0.14, DH, 0.1, WHITE);
    for (const e of [-1, 1]) {
      const cx = e * DW * 0.5;
      kit.beam(N, 'box', cx - DW / 2, 0.45, z + face * 0.05, cx + DW / 2, 0.25 + DH, z + face * 0.05, 0.14, 0.06, WHITE);
      kit.beam(N, 'box', cx + DW / 2, 0.45, z + face * 0.05, cx - DW / 2, 0.25 + DH, z + face * 0.05, 0.14, 0.06, WHITE);
    }
    // loft door
    kit.put(N, 'box', 0, 6.0, z + face * 0.04, 1.3, 1.4, 0.1, WHITE);
    kit.put(N, 'box', 0, 6.0, z + face * 0.07, 1.0, 1.1, 0.1, shade(BARN_RED, 0.6));
  };
  door(D + 0.04, 1);
  door(-D - 0.04, -1);
  for (const ex of [-1, 1]) {
    for (const z of [-3, 0, 3]) {
      kit.put(N, 'box', ex * (W + 0.03), 2.6, z, 0.08, 1.0, 0.9, WHITE);
      kit.put(N, 'box', ex * (W + 0.05), 2.6, z, 0.08, 0.74, 0.64, GLASS);
    }
  }
  // the silo: concrete staves, steel bands, a tin dome
  const s = lm.silo;
  kit.put(P, 'cyl', s.lx, s.h / 2 - 0.3, s.lz, s.r * 2, s.h + 0.6, s.r * 2, [0.56, 0.55, 0.5]);
  for (let y = 1.2; y < s.h; y += 1.45) kit.put(N, 'cyl', s.lx, y, s.lz, s.r * 2 + 0.06, 0.1, s.r * 2 + 0.06, shade(GALV, 0.6));
  kit.put(P, 'cone', s.lx, s.h + 0.75, s.lz, s.r * 2 + 0.25, 1.5, s.r * 2 + 0.25, ROOF_TIN);
  // the paddock: posts and three rails, each post on its own ground
  const p = lm.paddock;
  const run = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.round(len / 2.6);
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      const z = z0 + ((z1 - z0) * i) / n;
      _p.set(x, 0, z).applyMatrix4(kit.world);
      const y = groundHeight(_p.x, _p.z) - lm.y;
      kit.put('timber:near', 'box', x, y + 0.55, z, 0.13, 1.5, 0.13, shade(OLD_TIMBER, 0.8 + rng() * 0.3));
      if (prev) for (const h of [0.4, 0.8, 1.2]) kit.beam('timber:near', 'box', prev[0], prev[1] + h, prev[2], x, y + h, z, 0.05, 0.12, shade(OLD_TIMBER, 0.8 + rng() * 0.3));
      prev = [x, y, z];
    }
  };
  run(p.x0, p.z0, p.x1, p.z0);
  run(p.x1, p.z0, p.x1, p.z1);
  run(p.x1, p.z1, p.x0, p.z1);
}

function buildPowerLine(lm, kit) {
  const [A1, A2] = lm.arms;
  const PEAK = 31;
  const NECK = 0.9;
  const hw = (y) => (y < A1[0] ? 2.9 + ((NECK - 2.9) * y) / A1[0] : NECK - ((NECK - 0.65) * (y - A1[0])) / (PEAK - 2 - A1[0]));
  for (const p of lm.pylons) {
    kit.frame(p.x, p.y, p.z, lm.yaw); // local z along the line, x out along the arms
    // near: the lattice body, the arms as trusses, the strings of insulators
    kit.lattice('steel:lattice', -0.8, A1[0], 4, (y) => hw(Math.max(y, 0)), 0.24, () => GALV);
    kit.lattice('steel:lattice', A1[0], PEAK - 2, 2, hw, 0.18, () => GALV);
    for (const [ex, ez] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) kit.beam('steel:lattice', 'box', ex * hw(PEAK - 2), PEAK - 2, ez * hw(PEAK - 2), 0, PEAK, 0, 0.14, 0.14, GALV);
    for (const [y, a] of lm.arms) {
      for (const e of [-1, 1]) {
        for (const f of [-1, 1]) kit.beam('steel:lattice', 'box', e * hw(y), y - 0.7, f * hw(y), e * a, y, 0, 0.13, 0.13, GALV);
        kit.beam('steel:lattice', 'box', e * hw(y), y + 1.5, 0, e * a, y + 0.1, 0, 0.11, 0.11, GALV);
        kit.beam('steel:lattice', 'box', e * (hw(y) + a) * 0.5, y - 0.35, 0, e * (hw(y) + a) * 0.5, y + 0.85, 0, 0.08, 0.08, GALV);
        kit.put('steel:near', 'cyl', e * a, y - lm.hang / 2, 0, 0.2, lm.hang, 0.2, GLASS);
      }
    }
    // far: four legs, a neck and two bars
    for (const [ex, ez] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) kit.beam('steel:far', 'box', ex * 2.9, -0.8, ez * 2.9, ex * NECK * 0.6, A1[0], ez * NECK * 0.6, 0.5, 0.5, GALV);
    kit.put('steel:far', 'box', 0, (A1[0] + PEAK) / 2, 0, 1.3, PEAK - A1[0], 1.3, GALV);
    for (const [y, a] of lm.arms) kit.put('steel:far', 'box', 0, y + 0.3, 0, a * 2, 0.6, 0.5, GALV);
  }
  // the wires: four conductors hung from the arms and an earth wire from peak to peak
  kit.frame(0, 0, 0, 0);
  const l = lm.line;
  const SEG = 12;
  for (let i = 0; i + 1 < lm.pylons.length; i++) {
    const p = lm.pylons[i];
    const q = lm.pylons[i + 1];
    const at = (u, off, y) => [p.x + (q.x - p.x) * u + l.uz * off, y, p.z + (q.z - p.z) * u - l.ux * off];
    for (let k = 0; k < SEG; k++) {
      const u0 = k / SEG;
      const u1 = (k + 1) / SEG;
      for (const arm of lm.arms) {
        for (const e of [-1, 1]) kit.wire('all', ...at(u0, e * arm[1], powerLineHeight(lm, i, u0, arm)), ...at(u1, e * arm[1], powerLineHeight(lm, i, u1, arm)));
      }
      const earth = (u) => p.y + (q.y - p.y) * u + PEAK - 0.5 * 4 * lm.sags[i] * u * (1 - u);
      kit.wire('all', ...at(u0, 0, earth(u0)), ...at(u1, 0, earth(u1)));
    }
  }
}

function buildTurbines(lm, kit) {
  const rotors = [];
  for (const m of lm.masts) {
    const yaw = Math.atan2(-lm.side, -0.55) + m.turn; // the rotor looks back across the trail and down it, at whoever is coming
    kit.frame(m.x, m.y, m.z, yaw);
    const HUB = lm.hub;
    kit.put('steel:all', 'taper', 0, (HUB - 3) / 2, 0, 3.9, HUB + 3, 3.9, WHITE);
    kit.put('steel:all', 'box', 0, HUB + 0.5, -1.2, 2.5, 2.5, 7.4, shade(WHITE, 0.94));
    kit.beam('steel:all', 'cone', 0, HUB + 0.5, 2.5, 0, HUB + 0.5, 5.3, 2.3, 2.3, WHITE);
    kit.light(0, HUB + 2.1, -3, 3, m.phase / 6.283, 0.5, 3.5);
    rotors.push({ x: m.x + Math.sin(yaw) * 3.7, y: m.y + HUB + 0.5, z: m.z + Math.cos(yaw) * 3.7, yaw, spin: m.spin, phase: m.phase });
  }
  return rotors;
}

const BUILD = { tvtower: buildTvTower, firetower: buildFireTower, watertower: buildWaterTower, barn: buildBarn, powerline: buildPowerLine, turbines: buildTurbines };

/** One geometry from many stretched unit shapes: positions, normals, uvs and a colour per vertex. */
function bake(parts, ox = 0, oz = 0) {
  let nv = 0;
  let ni = 0;
  for (const p of parts) {
    nv += GEOMETRY[p.shape].attributes.position.count;
    ni += GEOMETRY[p.shape].index.count;
  }
  const pos = new Float32Array(nv * 3);
  const nor = new Float32Array(nv * 3);
  const col = new Float32Array(nv * 3);
  const uv = new Float32Array(nv * 2);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v = 0;
  let k = 0;
  for (const p of parts) {
    const g = GEOMETRY[p.shape];
    const gp = g.attributes.position;
    const gn = g.attributes.normal;
    _m.fromArray(p.m);
    _n.getNormalMatrix(_m);
    for (let i = 0; i < gp.count; i++) {
      _v.fromBufferAttribute(gp, i).applyMatrix4(_m);
      pos[(v + i) * 3] = _v.x - ox;
      pos[(v + i) * 3 + 1] = _v.y;
      pos[(v + i) * 3 + 2] = _v.z - oz;
      _v.fromBufferAttribute(gn, i).applyMatrix3(_n).normalize();
      nor[(v + i) * 3] = _v.x;
      nor[(v + i) * 3 + 1] = _v.y;
      nor[(v + i) * 3 + 2] = _v.z;
      col.set(p.rgb, (v + i) * 3);
    }
    uv.set(g.attributes.uv.array, v * 2);
    const gi = g.index.array;
    for (let i = 0; i < gi.length; i++) idx[k + i] = gi[i] + v;
    v += gp.count;
    k += gi.length;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

/** Horizontal distance from (x, z) to the nearest part of a landmark that matters for range. */
function distanceTo(lm, x, z) {
  if (lm.type === 'powerline') {
    const l = lm.line;
    const t = Math.min(l.t1, Math.max(l.t0, (x - l.x) * l.ux + (z - l.z) * l.uz));
    return Math.hypot(x - l.x - l.ux * t, z - l.z - l.uz * t);
  }
  if (lm.type === 'turbines') return Math.min(...lm.masts.map((m) => Math.hypot(x - m.x, z - m.z)));
  return Math.hypot(x - lm.x, z - lm.z);
}

export class Landmarks {
  /** @param timber the Structures' timber material (shared: its texture arrives after the title screen) */
  constructor(scene, timber, quality, renderer) {
    this.renderer = renderer;
    this.kind = 'landmark'; // crash cause reported by the physics for anything of theirs you hit
    this.group = new THREE.Group();
    this.group.name = 'landmarks';
    scene.add(this.group);
    this.range = quality.landmarkRange;
    // the haze high up is set so that a tower is nine tenths gone where it is first drawn (1 - exp(-1.25^4))
    const far = 1.25 / this.range;
    // (a copy of the timber that takes its tint from the vertices; the textures are the same
    // objects, so the planks arrive in both when Structures.loadTextures swaps them in)
    const wood = timber.clone();
    wood.vertexColors = true;
    this.materials = {
      timber: wood,
      steel: patchFarFog(new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }), far),
      // the same paint under the scene's own fog, for the short landmarks: with the far fog a
      // lookout's roof would outlast the timber legs it stands on
      paint: new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }),
    };
    this.lineMaterial = patchFarFog(new THREE.LineBasicMaterial({ color: new THREE.Color(0.07, 0.075, 0.08) }), far);
    this.fades = []; // steel that is let go of, each { lattice, far }: see _steelFade
    this.far = far;
    this.rotorMaterial = this.materials.steel;
    this.lightMaterial = port.on ? port.landmarkLightMaterial(0.9 / this.range) : new THREE.ShaderMaterial({
      vertexShader: LIGHT_VERT,
      fragmentShader: LIGHT_FRAG,
      defines: { FAR_DENSITY: (0.9 / this.range).toFixed(6) },
      uniforms: { uTime: shared.uTime, uScale: { value: 400 }, uMinPx: { value: 3 } },
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    this.built = new Map(); // j -> { lm, object, lattice: [], near: [], far: [], fat, rotors, rotorMesh }
    this.near = []; // the landmarks drawn now (records), for the debug hook
  }

  /**
   * The steel of one landmark between its levels (LOOK2): blended, each level by its own opacity. Not the forest's share of the samples
   * (trees.js owCover): the mast stands alone before a plain sky, where four samples are four small pops.
   */
  _steelFade() {
    const make = () => {
      const m = patchFarFog(new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, transparent: true }), this.far);
      if (port.on) m.outputNode = this.materials.steel.outputNode; // (the same nodes: one shader for all of them)
      return m;
    };
    return this.fades.pop() || { lattice: make(), far: make() };
  }

  /** Draw one level of detail by the share `k` of it that shows. */
  _show(meshes, k, fade) {
    for (const o of meshes) {
      o.visible = k > 0;
      if (!fade) continue;
      // (hidden it has the blended one too: the warm-up, main.js warmSteps, draws what is hidden and so builds that shader)
      o.material = k < 1 ? fade : this.materials.steel;
      o.renderOrder = k < 1 ? -1 : 0; // before all else that is blended: water, dust, its own lights
    }
    if (fade) fade.opacity = k;
  }

  _range(lm) {
    if (lm.type === 'tvtower' || lm.type === 'turbines') return this.range;
    if (lm.type === 'powerline') return Math.min(this.range, 600);
    return SHORT_RANGE;
  }

  _build(lm) {
    const kit = new Kit();
    const rotors = BUILD[lm.type](lm, kit);
    const entry = { lm, object: new THREE.Group(), lattice: [], near: [], far: [], fat: null, rotors: null, rotorMesh: null, fade: null };
    // the short ones are never far enough off to need a second level of detail: one mesh a material
    const short = this._range(lm) === SHORT_RANGE;
    const merged = new Map(); // "material:lod" -> parts
    for (const [key, parts] of kit.buckets) {
      const to = short ? key.split(':')[0] + ':all' : key;
      if (merged.has(to)) merged.get(to).push(...parts);
      else merged.set(to, parts.slice());
    }
    for (const [key, parts] of merged) {
      const [material, lod] = key.split(':');
      const fat = lod === 'far' && lm.type === 'tvtower'; // about the mast's own axis, so it can be scaled sideways (FAT)
      const mesh = new THREE.Mesh(bake(parts, fat ? lm.x : 0, fat ? lm.z : 0), this.materials[short && material === 'steel' ? 'paint' : material]);
      // lattices cast no shadow: every member would be drawn again for a few stripes on the ground
      mesh.castShadow = lod === 'near' || (lod === 'all' && short);
      mesh.receiveShadow = lod !== 'far';
      entry.object.add(mesh);
      if (lod !== 'all') entry[lod].push(mesh);
      if (fat) {
        mesh.position.set(lm.x, 0, lm.z);
        entry.fat = mesh;
      }
    }
    for (const lod of ['near', 'all']) {
      const pts = kit.lines[lod];
      if (!pts.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      geo.computeBoundingSphere();
      const lines = new THREE.LineSegments(geo, this.lineMaterial);
      entry.object.add(lines);
      if (lod === 'near') entry.near.push(lines); // (a GL line is a pixel wide at any distance, so the long wires stay)
    }
    if (LOOK2 && entry.lattice.length) entry.fade = this._steelFade();
    if (kit.lights.length) {
      const n = kit.lights.length / 7;
      const pos = new Float32Array(n * 3);
      const blink = new Float32Array(n * 3);
      const size = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        pos.set(kit.lights.slice(i * 7, i * 7 + 3), i * 3);
        blink.set(kit.lights.slice(i * 7 + 3, i * 7 + 6), i * 3);
        size[i] = kit.lights[i * 7 + 6];
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aBlink', new THREE.BufferAttribute(blink, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
      geo.computeBoundingSphere();
      entry.object.add(port.on ? port.sprites(geo, this.lightMaterial) : new THREE.Points(geo, this.lightMaterial));
    }
    if (rotors) {
      entry.rotors = rotors;
      entry.rotorMesh = new THREE.InstancedMesh(ROTOR, this.rotorMaterial, rotors.length);
      entry.rotorMesh.frustumCulled = false; // three of them, turning: not worth a sphere that has to follow
      entry.object.add(entry.rotorMesh);
    }
    return entry;
  }

  _drop(j) {
    const e = this.built.get(j);
    this.group.remove(e.object);
    e.object.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      else if (o.geometry) o.geometry.dispose(); // (the rotor's geometry is shared: an instanced mesh, above)
    });
    if (e.fade) this.fades.push(e.fade);
    this.built.delete(j);
  }

  /** Stream landmarks in and out round the camera, pick each one's level of detail, turn the rotors. */
  update(camera) {
    const x = camera.position.x;
    const z = camera.position.z;
    const j0 = Math.floor((z - this.range) / LANDMARK_PERIOD) - 1;
    const j1 = Math.ceil((z + this.range) / LANDMARK_PERIOD) + 1;
    for (const [j, e] of this.built) if (j < j0 || j > j1 || distanceTo(e.lm, x, z) > this._range(e.lm) + KEEP) this._drop(j);
    this.near.length = 0;
    for (let j = Math.max(1, j0); j <= j1; j++) {
      const lm = landmarkAt(j);
      if (!lm) continue;
      const d = distanceTo(lm, x, z);
      let e = this.built.get(j);
      if (!e) {
        if (d > this._range(lm)) continue;
        e = this._build(lm);
        this.built.set(j, e);
        this.group.add(e.object);
      }
      this.near.push(lm);
      for (const o of e.near) o.visible = d < LOD_NEAR;
      const f = e.fade;
      this._show(e.lattice, f ? 1 - smoothstep(LATTICE_IN[1], LATTICE_IN[0], d) : +(d < LOD_LATTICE), f && f.lattice);
      this._show(e.far, f ? smoothstep(BOXES_OUT[1], BOXES_OUT[0], d) : +(d >= LOD_LATTICE), f && f.far);
      if (e.fat) e.fat.scale.set(Math.max(1, d / FAT), 1, Math.max(1, d / FAT));
      if (e.rotors) {
        const t = shared.uTime.value;
        e.rotors.forEach((r, i) => {
          _m.compose(_p.set(r.x, r.y, r.z), _q.setFromEuler(_e.set(0, r.yaw, r.phase + t * r.spin, 'YXZ')), _s.set(e.lm.blade, e.lm.blade, e.lm.blade));
          e.rotorMesh.setMatrixAt(i, _m);
        });
        e.rotorMesh.instanceMatrix.needsUpdate = true;
      }
    }
    // a light is its size in metres, but never under a few pixels (1/65 of the picture's height)
    const h = this.renderer.domElement.height;
    this.lightMaterial.uniforms.uScale.value = camera.projectionMatrix.elements[5] * 0.5 * h;
    this.lightMaterial.uniforms.uMinPx.value = Math.max(6, h / 65);
  }

  /** Walls, fences, legs and masts: same contract as Forest.collide. */
  collide(x, z, radius, out) {
    return landmarkCollide(x, z, radius, out);
  }
}
