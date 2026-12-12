// The people on the trail (world/passersby.js decides what they do): a hiker, and a rider on a
// mountain bike (the same mesh, drawn at 0.6 to 0.7 the size, is a kid on a small bike). Each is
// ONE merged, vertex-coloured mesh of lofted tubes (critters.js Kit), with a few rigid bones and
// a pose function, drawn instanced by world/traffic.js. Nothing is downloaded.
//
// Clothes are not baked in: every vertex has a part (aPart: 0 keeps its own colour; 1 shirt or
// jersey, 2 trousers or shorts, 3 hat or helmet, 4 pack or bike frame) and traffic.js gives each
// person on screen four colours of its own, so a handful of meshes make a crowd.
//
// Model space as critters.js: faces +Z, +Y up, +X is the LEFT, origin on the ground under the
// middle; about +X a positive angle tips +Y toward +Z, so a limb hanging down swings FORWARD with
// a negative angle. Feet do not slide: the gait's phase is distance walked (passersby.js `dist`),
// and on a bike the cranks turn with the wheels.

import * as THREE from 'three';
import { Kit, Pose, s } from './critters.js';

const TAU = Math.PI * 2;
const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const PART = 0xffffff; // a part's vertices are white: its colour comes from the palette
const SKIN = 0xc99474;
const BOOT = 0x3a2a1e;
const SHOE = 0x23252a;
const TYRE = 0x1b1b1c;
const METAL = 0x55595e;
const HAIR = 0x3a2a20;

/** A Kit that also records each vertex's part. */
class FolkKit extends Kit {
  constructor(bones) {
    super(bones);
    this.part = [];
  }
  /** tube() whose vertices belong to `part` (0: their own colour). */
  tp(part, secs, opts) {
    const n0 = this.pos.length / 3;
    this.tube(secs, opts);
    for (let i = n0; i < this.pos.length / 3; i++) this.part[i] = part;
    return this;
  }
  /** A ring (a wheel's tyre) of radius r about the X axis through (0, cy, cz). */
  ring(part, cy, cz, r, thick, bone, color, n = 12, deep = thick, from = 0, to = TAU, sides = 4) {
    const secs = [];
    for (let i = 0; i <= n; i++) {
      const a = from + (i / n) * (to - from);
      secs.push(s(0, cy + r * Math.cos(a), cz + r * Math.sin(a), thick, deep, bone, color));
    }
    return this.tp(part, secs, { sides, cap: 0, side: [1, 0, 0] });
  }
  /** A box (flat-shaded: its own corners per face) centred at c with half sizes h, on one bone. */
  box(part, c, h, bone, color) {
    const col = new THREE.Color(color);
    const b = this.ix[bone];
    for (const [ax, sg] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
      const u = (ax + 1) % 3;
      const v = (ax + 2) % 3;
      const base = this.pos.length / 3;
      for (const [cu, cv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = [0, 0, 0];
        p[ax] = c[ax] + sg * h[ax];
        p[u] = c[u] + cu * h[u];
        p[v] = c[v] + cv * h[v];
        this.pos.push(p[0], p[1], p[2]);
        this.col.push(col.r, col.g, col.b);
        this.skin.push(b, b, 1);
        this.part[this.pos.length / 3 - 1] = part;
      }
      if (sg > 0) this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      else this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
    return this;
  }
  build() {
    const g = super.build();
    const part = new Float32Array(this.pos.length / 3);
    for (let i = 0; i < part.length; i++) part[i] = this.part[i] || 0;
    g.setAttribute('aPart', new THREE.BufferAttribute(part, 1));
    return g;
  }
}

// --- a hiker ---------------------------------------------------------------------------
function hikerKit() {
  const k = new FolkKit([
    ['root', null, 0, 0.95, 0],
    ['spine', 'root', 0, 1.0, 0],
    ['head', 'spine', 0, 1.5, 0.02],
    ['hatA', 'head', 0, 1.7, 0.01], // a brimmed sun hat
    ['hatB', 'head', 0, 1.7, 0.01], // a cap with a peak
    ['hatC', 'head', 0, 1.7, 0.01], // a beanie
    ['hatD', 'head', 0, 1.7, 0.01], // a sun visor
    ['pack', 'spine', 0, 1.25, -0.17], // a day pack (not on a ranger)
    ['fanny', 'root', 0, 0.93, 0.1], // a fanny pack
    ['arml', 'spine', 0.2, 1.42, 0], ['forl', 'arml', 0.22, 1.14, 0],
    ['armr', 'spine', -0.2, 1.42, 0], ['forr', 'armr', -0.22, 1.14, 0],
    ['pole', 'forr', -0.23, 0.9, 0.04],
    ['clip', 'forl', 0.22, 0.9, 0.04], // a ranger's clipboard
    ['thl', 'root', 0.095, 0.93, 0], ['shl', 'thl', 0.095, 0.5, 0],
    ['thr', 'root', -0.095, 0.93, 0], ['shr', 'thr', -0.095, 0.5, 0],
  ]);
  // legs in trousers, and boots
  for (const [sx, l] of [[1, 'l'], [-1, 'r']]) {
    k.tp(2, [s(sx * 0.095, 0.95, 0, 0.078, 0.082, 'th' + l, PART), s(sx * 0.095, 0.72, 0.005, 0.068, 0.07, 'th' + l, PART), s(sx * 0.095, 0.5, 0, 0.056, 0.058, ['th' + l, 'sh' + l, 0.5], PART), s(sx * 0.095, 0.16, -0.01, 0.045, 0.048, 'sh' + l, PART)], { sides: 6, cap: 0.3 });
    k.tube([s(sx * 0.095, 0.075, -0.06, 0.05, 0.052, 'sh' + l, BOOT), s(sx * 0.095, 0.06, 0.06, 0.052, 0.05, 'sh' + l, BOOT), s(sx * 0.095, 0.05, 0.14, 0.044, 0.035, 'sh' + l, BOOT)], { sides: 6, side: [1, 0, 0] });
  }
  // hips and body
  k.tp(2, [s(0, 0.86, 0, 0.15, 0.1, 'root', PART), s(0, 1.0, 0, 0.16, 0.105, 'root', PART)], { sides: 8, cap: 0.4 });
  k.tp(1, [s(0, 0.98, 0, 0.158, 0.105, 'spine', PART), s(0, 1.22, 0.005, 0.165, 0.11, 'spine', PART), s(0, 1.4, 0, 0.19, 0.112, 'spine', PART), s(0, 1.47, 0, 0.12, 0.08, 'spine', PART)], { sides: 8, cap: 0.3 });
  // head, with hair at the back
  k.tube([s(0, 1.46, 0.01, 0.045, 0.045, 'spine', SKIN), s(0, 1.56, 0.015, 0.05, 0.05, 'head', SKIN), s(0, 1.62, 0.02, 0.088, 0.1, 'head', SKIN), s(0, 1.7, 0.01, 0.083, 0.095, 'head', SKIN), s(0, 1.75, 0, 0.05, 0.055, 'head', SKIN)], { sides: 8, cap: 0.5 });
  k.tube([s(0, 1.6, -0.06, 0.075, 0.04, 'head', HAIR), s(0, 1.72, -0.05, 0.075, 0.05, 'head', HAIR)], { sides: 6 });
  // three hats; all but one are scaled away
  k.tp(3, [s(0, 1.705, 0.01, 0.19, 0.19, 'hatA', PART), s(0, 1.715, 0.01, 0.19, 0.19, 'hatA', PART)], { sides: 10, cap: 0, side: [1, 0, 0] });
  k.tp(3, [s(0, 1.7, 0.01, 0.095, 0.105, 'hatA', PART), s(0, 1.79, 0.01, 0.08, 0.09, 'hatA', PART)], { sides: 8, cap: 0.4, side: [1, 0, 0] });
  k.tp(3, [s(0, 1.69, 0.005, 0.093, 0.104, 'hatB', PART), s(0, 1.77, 0, 0.075, 0.085, 'hatB', PART)], { sides: 8, cap: 0.6, side: [1, 0, 0] });
  k.tp(3, [s(0, 1.695, 0.08, 0.075, 0.012, 'hatB', PART), s(0, 1.69, 0.17, 0.06, 0.008, 'hatB', PART)], { sides: 6, cap: 0, side: [1, 0, 0] });
  k.tp(3, [s(0, 1.67, 0.005, 0.095, 0.106, 'hatC', PART), s(0, 1.76, 0, 0.08, 0.09, 'hatC', PART), s(0, 1.81, -0.01, 0.04, 0.045, 'hatC', PART)], { sides: 8, cap: 0.5, side: [1, 0, 0] });
  k.tp(3, [s(0, 1.69, 0.03, 0.1, 0.11, 'hatD', PART), s(0, 1.725, 0.03, 0.1, 0.11, 'hatD', PART)], { sides: 8, cap: 0, side: [1, 0, 0] }); // the band ...
  k.tp(3, [s(0, 1.695, 0.12, 0.1, 0.012, 'hatD', PART), s(0, 1.685, 0.23, 0.085, 0.008, 'hatD', PART)], { sides: 6, cap: 0, side: [1, 0, 0] }); // ... and a long peak
  // a day pack, with a rolled jacket on top
  k.tp(4, [s(0, 1.04, -0.17, 0.14, 0.08, 'pack', PART), s(0, 1.25, -0.19, 0.15, 0.1, 'pack', PART), s(0, 1.44, -0.17, 0.13, 0.08, 'pack', PART)], { sides: 8, cap: 0.4 });
  k.tube([s(-0.15, 1.47, -0.17, 0.045, 0.045, 'pack', 0x4a5560), s(0.15, 1.47, -0.17, 0.045, 0.045, 'pack', 0x4a5560)], { sides: 6, side: [0, 0, 1] });
  // a fanny pack on the belt, in front
  k.tp(4, [s(-0.12, 0.93, 0.11, 0.045, 0.05, 'fanny', PART), s(0, 0.935, 0.13, 0.06, 0.055, 'fanny', PART), s(0.12, 0.93, 0.11, 0.045, 0.05, 'fanny', PART)], { sides: 6, side: [0, 1, 0] });
  // a clipboard along the left forearm: flat in front when the arm comes up
  k.tube([s(0.215, 0.98, 0.075, 0.11, 0.012, 'clip', 0x8a6a42), s(0.215, 0.68, 0.075, 0.11, 0.012, 'clip', 0x8a6a42)], { sides: 4, cap: 0 });
  k.tube([s(0.215, 0.96, 0.088, 0.095, 0.004, 'clip', 0xf2f0e8), s(0.215, 0.71, 0.088, 0.095, 0.004, 'clip', 0xf2f0e8)], { sides: 4, cap: 0 });
  // arms: sleeve, then bare forearm and hand
  for (const [sx, l] of [[1, 'l'], [-1, 'r']]) {
    k.tp(1, [s(sx * 0.2, 1.44, 0, 0.055, 0.055, 'arm' + l, PART), s(sx * 0.215, 1.15, 0.005, 0.045, 0.045, ['arm' + l, 'for' + l, 0.5], PART)], { sides: 6 });
    k.tube([s(sx * 0.215, 1.15, 0.005, 0.04, 0.04, 'for' + l, SKIN), s(sx * 0.225, 0.93, 0.03, 0.033, 0.033, 'for' + l, SKIN), s(sx * 0.228, 0.86, 0.04, 0.035, 0.03, 'for' + l, SKIN)], { sides: 6 });
  }
  // a walking pole in the right hand
  k.tube([s(-0.23, 0.95, 0.04, 0.012, 0.012, 'pole', 0x9aa2a8), s(-0.23, 0.02, 0.2, 0.009, 0.009, 'pole', 0x9aa2a8)], { sides: 4, cap: 0 });
  return k;
}

/** Pose a hiker. a: a passersby.js agent; time: game seconds. */
function poseHiker(P, a, time) {
  const moving = sat(a.v / 0.9);
  const ph = (a.dist / 1.45) * TAU; // one stride cycle per 1.45 m: the feet keep to the ground
  const swingL = 0.4 * moving * Math.sin(ph);
  const swingR = -swingL;
  P.r('thl', -swingL);
  P.r('thr', -swingR);
  P.r('shl', 0.06 + 0.75 * moving * Math.max(0, Math.cos(ph)));
  P.r('shr', 0.06 + 0.75 * moving * Math.max(0, Math.cos(ph + Math.PI)));
  P.offset.y += 0.022 * moving * Math.cos(2 * ph) - 0.01;
  P.r('spine', 0.06 * moving + 0.04, 0.05 * moving * Math.sin(ph));
  const ranger = a.kind === 'ranger';
  const point = a.point || 0; // shouting at the rider: an arm out at them
  if (point > 0.05) {
    // the right arm thrust out at the rider, jabbing; a ranger's left holds the clipboard, a hiker's is on her hip
    const p = sat(point * 1.5);
    P.r('armr', (-1.45 + 0.14 * Math.sin(time * (ranger ? 11 : 8))) * p, -0.15 * p, -0.15 * p);
    P.r('forr', -0.1 * p);
    if (ranger) {
      P.r('arml', -0.35, 0, 0.1);
      P.r('forl', -1.25);
    } else {
      P.r('arml', 0.2 * p, 0, 0.5 * p);
      P.r('forl', -1.2 * p, 0.7 * p);
    }
  } else if (a.cross) {
    // arms crossed: forearms folded across the chest
    P.r('arml', -0.35, 0.2, 0.1);
    P.r('forl', -1.55, -0.9);
    P.r('armr', -0.35, -0.2, -0.1);
    P.r('forr', -1.55, 0.9);
  } else if (ranger) {
    P.r('arml', -0.35 + 0.25 * swingL, 0, 0.1);
    P.r('forl', -1.25); // the clipboard
    P.r('armr', 0.32 * swingR, 0, -0.06);
    P.r('forr', -0.25 - 0.15 * moving);
  } else if (a.wave > 0.05) {
    // a wave: the left arm (the pole is in the right hand) up and out, the hand going side to side
    const w = sat(a.wave * 1.6);
    P.r('arml', -0.2 * w, 0, 2.55 * w);
    P.r('forl', -0.2 * w, 0, 0.35 * w - 0.38 * w * Math.sin(time * 9));
    P.r('armr', 0.32 * swingR, 0, -0.06);
    P.r('forr', -0.25 - 0.15 * moving);
  } else {
    P.r('arml', 0.32 * swingL, 0, 0.06);
    P.r('forl', -0.25 - 0.15 * moving);
    P.r('armr', 0.32 * swingR, 0, -0.06);
    P.r('forr', -0.25 - 0.15 * moving);
  }
  // the pole is planted: it stays near-vertical from the hand
  P.r('pole', 0.25 - 0.3 * moving * Math.sin(ph + Math.PI));
  P.r('head', 0, a.look * 0.8);
  P.scale[P.ix.hatA] = a.hat === 0 ? 1 : 0;
  P.scale[P.ix.hatB] = a.hat === 1 ? 1 : 0;
  P.scale[P.ix.hatC] = a.hat === 2 ? 1 : 0;
  P.scale[P.ix.hatD] = a.hat === 3 ? 1 : 0;
  P.scale[P.ix.pole] = a.pole && point < 0.05 && !a.cross ? 1 : 0;
  P.scale[P.ix.pack] = ranger || a.karen ? 0 : 1;
  P.scale[P.ix.fanny] = a.karen ? 1 : 0;
  P.scale[P.ix.clip] = ranger ? 1 : 0;
}

// --- a mountain biker --------------------------------------------------------------------
const WR = 0.35; // wheel radius (27.5 in): drawn smaller for a kid by the instance's scale
const AXLE_F = 0.58;
const AXLE_R = -0.55;
const BB = [0.33, -0.02]; // bottom bracket [y, z]
const CRANK = 0.17;
const HIP = [0.98, -0.21]; // [y, z]
const THIGH = 0.43;
const SHIN = 0.44;
const FOOT_LIFT = 0.07; // the sole over the pedal axle

function bikerKit() {
  const k = new FolkKit([
    ['root', null, 0, 0, 0],
    ['wheelF', 'root', 0, WR, AXLE_F],
    ['wheelR', 'root', 0, WR, AXLE_R],
    ['crank', 'root', 0, BB[0], BB[1]],
    ['spine', 'root', 0, 1.0, -0.22],
    ['head', 'spine', 0, 1.5, 0.27],
    ['thl', 'root', 0.1, HIP[0], HIP[1]], ['shl', 'thl', 0.1, HIP[0] - THIGH, HIP[1]],
    ['thr', 'root', -0.1, HIP[0], HIP[1]], ['shr', 'thr', -0.1, HIP[0] - THIGH, HIP[1]],
    ['arml', 'spine', 0.19, 1.4, 0.18],
  ]);
  // wheels: tyre, a pale rim inside it, the hub
  for (const [b, z] of [['wheelF', AXLE_F], ['wheelR', AXLE_R]]) {
    k.ring(0, WR, z, WR - 0.035, 0.038, b, TYRE, 14);
    k.ring(4, WR, z, WR - 0.085, 0.014, b, PART, 10);
    k.tube([s(0, WR - 0.25, z, 0.008, 0.008, b, 0x8a8f94), s(0, WR + 0.25, z, 0.008, 0.008, b, 0x8a8f94)], { sides: 3, cap: 0 });
    k.tube([s(0, WR, z - 0.25, 0.008, 0.008, b, 0x8a8f94), s(0, WR, z + 0.25, 0.008, 0.008, b, 0x8a8f94)], { sides: 3, cap: 0 });
  }
  // frame (part 4): seat tube, top tube, down tube, stays; fork and bars in metal
  const tubeF = (a, b, r = 0.026) => k.tp(4, [s(a[0], a[1], a[2], r, r, 'root', PART), s(b[0], b[1], b[2], r, r, 'root', PART)], { sides: 5, cap: 0.2 });
  tubeF([0, BB[0], BB[1]], [0, 0.86, -0.19], 0.025);
  tubeF([0, 0.84, -0.17], [0, 0.93, 0.43], 0.025);
  tubeF([0, BB[0], BB[1]], [0, 0.86, 0.44], 0.03);
  for (const x of [0.055, -0.055]) {
    tubeF([0, BB[0], BB[1]], [x, WR, AXLE_R], 0.016);
    tubeF([0, 0.82, -0.17], [x, WR, AXLE_R], 0.014);
  }
  const tubeM = (a, b, r, col = METAL, bone = 'root') => k.tube([s(a[0], a[1], a[2], r, r, bone, col), s(b[0], b[1], b[2], r, r, bone, col)], { sides: 5, cap: 0.2 });
  for (const x of [0.06, -0.06]) tubeM([x * 0.6, 0.94, 0.45], [x, WR, AXLE_F], 0.02);
  tubeM([0, 0.86, 0.44], [0, 1.04, 0.47], 0.024);
  tubeM([0, 1.04, 0.47], [0, 1.07, 0.52], 0.02);
  k.tube([s(0.37, 1.08, 0.52, 0.018, 0.018, 'root', 0x2a2a2c), s(-0.37, 1.08, 0.52, 0.018, 0.018, 'root', 0x2a2a2c)], { sides: 5, side: [0, 0, 1] });
  tubeM([0, 0.86, -0.19], [0, 0.97, -0.21], 0.014);
  k.tube([s(0, 0.99, -0.33, 0.04, 0.02, 'root', 0x1d1d1f), s(0, 1.0, -0.2, 0.07, 0.025, 'root', 0x1d1d1f), s(0, 1.0, -0.08, 0.025, 0.02, 'root', 0x1d1d1f)], { sides: 6, side: [1, 0, 0] });
  // cranks and pedals turn
  k.tube([s(0.08, BB[0] + CRANK, BB[1], 0.014, 0.014, 'crank', METAL), s(0.08, BB[0] - CRANK, BB[1], 0.014, 0.014, 'crank', METAL)], { sides: 4, cap: 0 });
  k.tube([s(-0.08, BB[0] + CRANK, BB[1], 0.014, 0.014, 'crank', METAL), s(-0.08, BB[0] - CRANK, BB[1], 0.014, 0.014, 'crank', METAL)], { sides: 4, cap: 0 });
  k.tube([s(0.09, BB[0], BB[1], 0.09, 0.09, 'crank', 0x3a3d40), s(0.1, BB[0], BB[1], 0.09, 0.09, 'crank', 0x3a3d40)], { sides: 8, cap: 0, side: [0, 0, 1] });
  // the rider: shorts, jersey leaning to the bars, arms out, head and helmet
  k.tp(2, [s(0, 0.97, -0.24, 0.15, 0.11, 'spine', PART), s(0, 1.07, -0.2, 0.16, 0.11, 'spine', PART)], { sides: 8, cap: 0.4 });
  k.tp(1, [s(0, 1.04, -0.22, 0.155, 0.105, 'spine', PART), s(0, 1.22, -0.07, 0.165, 0.11, 'spine', PART), s(0, 1.37, 0.12, 0.185, 0.11, 'spine', PART), s(0, 1.43, 0.2, 0.12, 0.08, 'spine', PART)], { sides: 8, cap: 0.3 });
  k.tp(4, [s(0, 1.12, -0.33, 0.12, 0.05, 'spine', PART), s(0, 1.3, -0.16, 0.12, 0.06, 'spine', PART)], { sides: 6 }); // a hydration pack, frame-coloured
  k.tube([s(0, 1.43, 0.22, 0.045, 0.045, 'spine', SKIN), s(0, 1.5, 0.27, 0.05, 0.05, 'head', SKIN), s(0, 1.55, 0.31, 0.085, 0.095, 'head', SKIN), s(0, 1.62, 0.33, 0.07, 0.08, 'head', SKIN)], { sides: 8, cap: 0.5, side: [1, 0, 0] });
  k.tp(3, [s(0, 1.55, 0.26, 0.11, 0.13, 'head', PART), s(0, 1.63, 0.29, 0.105, 0.125, 'head', PART), s(0, 1.69, 0.31, 0.06, 0.08, 'head', PART)], { sides: 8, cap: 0.4, side: [1, 0, 0] });
  k.tp(3, [s(0, 1.6, 0.42, 0.09, 0.014, 'head', PART), s(0, 1.585, 0.47, 0.075, 0.01, 'head', PART)], { sides: 6, cap: 0, side: [1, 0, 0] }); // visor
  k.tube([s(0, 1.565, 0.42, 0.075, 0.02, 'head', 0x14171a), s(0, 1.565, 0.44, 0.07, 0.016, 'head', 0x14171a)], { sides: 6, cap: 0, side: [1, 0, 0] }); // glasses
  for (const sx of [1, -1]) {
    k.tp(1, [s(sx * 0.19, 1.41, 0.18, 0.052, 0.052, 'spine', PART), s(sx * 0.25, 1.24, 0.34, 0.043, 0.043, 'spine', PART)], { sides: 6 });
    k.tube([s(sx * 0.25, 1.24, 0.34, 0.038, 0.038, 'spine', SKIN), s(sx * 0.33, 1.1, 0.5, 0.034, 0.034, 'spine', 0x26282b)], { sides: 6 });
  }
  // legs: bind pose straight down from the hip; the pose bends them onto the pedals
  for (const [sx, l] of [[1, 'l'], [-1, 'r']]) {
    const x = sx * 0.1;
    k.tp(2, [s(x, HIP[0], HIP[1], 0.075, 0.08, 'th' + l, PART), s(x, HIP[0] - THIGH * 0.6, HIP[1], 0.062, 0.065, 'th' + l, PART), s(x, HIP[0] - THIGH + 0.03, HIP[1], 0.052, 0.055, 'th' + l, PART)], { sides: 6, cap: 0.3 });
    k.tube([s(x, HIP[0] - THIGH + 0.02, HIP[1], 0.05, 0.052, ['th' + l, 'sh' + l, 0.5], SKIN), s(x, HIP[0] - THIGH - 0.2, HIP[1] - 0.01, 0.045, 0.048, 'sh' + l, SKIN), s(x, HIP[0] - THIGH - SHIN + FOOT_LIFT + 0.03, HIP[1], 0.036, 0.036, 'sh' + l, 0xdedede)], { sides: 6, cap: 0.3 });
    const fy = HIP[0] - THIGH - SHIN + FOOT_LIFT;
    k.tube([s(x, fy, HIP[1] - 0.07, 0.045, 0.04, 'sh' + l, SHOE), s(x, fy - 0.02, HIP[1] + 0.06, 0.046, 0.035, 'sh' + l, SHOE), s(x, fy - 0.03, HIP[1] + 0.12, 0.04, 0.03, 'sh' + l, SHOE)], { sides: 6, side: [1, 0, 0] });
  }
  return k;
}

/** Two-bone leg on a bike: [thigh angle, shin angle relative to the thigh] for the foot at (fy, fz). */
function legTo(fy, fz, out) {
  const hz = HIP[1];
  const hy = HIP[0];
  let dz = fz - hz;
  let dy = fy - hy;
  let D = Math.hypot(dz, dy);
  const max = THIGH + SHIN - 0.005;
  if (D > max) {
    dz *= max / D;
    dy *= max / D;
    D = max;
  }
  const aHF = Math.atan2(-dz, -dy); // the bone angle that would point straight at the foot
  const alpha = Math.acos(Math.max(-1, Math.min(1, (THIGH * THIGH + D * D - SHIN * SHIN) / (2 * THIGH * D))));
  const at = aHF - alpha; // knee forward (toward +Z)
  const kz = hz - THIGH * Math.sin(at);
  const ky = hy - THIGH * Math.cos(at);
  const as = Math.atan2(-(hz + dz - kz), -(hy + dy - ky));
  out[0] = at;
  out[1] = as - at;
  return out;
}
const _leg = [0, 0];

function poseBiker(P, a, time) {
  const wheel = a.dist / WR / a.size; // (a kid's wheels are smaller: they turn faster)
  P.r('wheelF', wheel);
  P.r('wheelR', wheel);
  const crank = wheel / 2.1; // the gearing
  P.r('crank', crank);
  for (const [l, off] of [['l', 0], ['r', Math.PI]]) {
    const th = crank + off;
    // the pedal axle, at the end of the crank; the sole sits FOOT_LIFT above it
    legTo(BB[0] + CRANK * Math.cos(th) + FOOT_LIFT, BB[1] + CRANK * Math.sin(th), _leg);
    P.r('th' + l, _leg[0]);
    P.r('sh' + l, _leg[1]);
  }
  // pedalling rocks the body a touch; a wave is a nod and a lifted chin here
  P.r('spine', 0.02 * Math.sin(crank * 2), 0, 0.03 * Math.sin(crank));
  P.r('head', -0.15 * sat(a.wave * 2), a.look * 0.7);
}

// --- another onewheeler ----------------------------------------------------------------
// The friends ride a full character each (rider.js): 28 meshes and 7k triangles, 67 draw calls
// with its board and shadows. Strangers going by at 25 mph get this instead: one mesh of
// 1.2k triangles, the board under a rider in a low regular stance (left foot forward, chest to
// the right of travel, -X), arms out for balance, looking down the trail.
const OW_R = 0.146; // the tyre (rider/dims.js WHEEL_R)
const PAD = 0.245; // foot pads fore and aft of the axle (dims.js PAD_Z)
function onewheelKit() {
  const k = new FolkKit([
    ['root', null, 0, 0, 0],
    ['wheel', 'root', 0, OW_R, 0],
    ['spine', 'root', 0, 0.9, 0],
    ['head', 'spine', -0.07, 1.5, 0],
    ['armf', 'spine', -0.06, 1.4, 0.18],
    ['armb', 'spine', -0.06, 1.4, -0.18],
  ]);
  // the board: tyre, deck and rails (no fender: "Get rid of the fender on the onewheel. Real riders don't use those")
  k.ring(0, OW_R, 0, OW_R - 0.04, 0.13, 'wheel', TYRE, 12, 0.045, 0, TAU, 6);
  k.tube([s(0, 0.17, -0.52, 0.1, 0.022, 'root', 0x2a2b2e), s(0, 0.18, -0.2, 0.12, 0.028, 'root', 0x2a2b2e), s(0, 0.18, 0.2, 0.12, 0.028, 'root', 0x2a2b2e), s(0, 0.17, 0.52, 0.1, 0.022, 'root', 0x2a2b2e)], { sides: 6, cap: 0.4, side: [1, 0, 0] });
  for (const z of [PAD, -PAD]) k.tube([s(0, 0.205, z - 0.12, 0.115, 0.008, 'root', 0x16171a), s(0, 0.205, z + 0.12, 0.115, 0.008, 'root', 0x16171a)], { sides: 4, cap: 0, side: [1, 0, 0] });
  // legs: feet across the pads, knees bent toward the chest side
  for (const sz of [1, -1]) {
    const z = sz * PAD;
    k.tube([s(0.09, 0.24, z, 0.045, 0.05, 'root', SHOE), s(-0.06, 0.235, z, 0.05, 0.045, 'root', SHOE), s(-0.17, 0.225, z, 0.04, 0.032, 'root', SHOE)], { sides: 6, side: [0, 0, 1] });
    k.tube([s(0.02, 0.27, z, 0.04, 0.04, 'root', 0xdedede), s(-0.04, 0.33, z * 0.95, 0.045, 0.045, 'root', 0xdedede)], { sides: 6 });
    k.tp(2, [s(-0.04, 0.32, z * 0.95, 0.05, 0.05, 'root', PART), s(-0.13, 0.56, z * 0.85, 0.058, 0.058, 'root', PART), s(-0.02, 0.9, sz * 0.12, 0.075, 0.08, 'root', PART)], { sides: 6, cap: 0.3 });
  }
  k.tp(2, [s(-0.02, 0.86, 0, 0.11, 0.17, 'spine', PART), s(-0.02, 0.99, 0, 0.11, 0.17, 'spine', PART)], { sides: 8, cap: 0.4 });
  // jacket, leaning a little over the toes, shoulders square to the side
  k.tp(1, [s(-0.02, 0.96, 0, 0.11, 0.16, 'spine', PART), s(-0.05, 1.2, 0, 0.115, 0.17, 'spine', PART), s(-0.07, 1.38, 0, 0.115, 0.19, 'spine', PART), s(-0.07, 1.45, 0, 0.08, 0.12, 'spine', PART)], { sides: 8, cap: 0.3 });
  k.tube([s(-0.07, 1.44, 0, 0.045, 0.045, 'spine', SKIN), s(-0.07, 1.52, 0.01, 0.05, 0.05, 'head', SKIN), s(-0.08, 1.58, 0.03, 0.095, 0.085, 'head', SKIN), s(-0.08, 1.65, 0.03, 0.08, 0.075, 'head', SKIN)], { sides: 8, cap: 0.5 });
  k.tp(3, [s(-0.07, 1.57, 0.02, 0.12, 0.12, 'head', PART), s(-0.07, 1.66, 0.025, 0.115, 0.115, 'head', PART), s(-0.07, 1.72, 0.025, 0.06, 0.06, 'head', PART)], { sides: 8, cap: 0.4 });
  k.tube([s(-0.15, 1.575, 0.05, 0.012, 0.06, 'head', 0x14171a), s(-0.155, 1.575, 0.12, 0.01, 0.04, 'head', 0x14171a)], { sides: 4, cap: 0 }); // shades, looking down the trail
  // arms hang from the shoulders; the pose lifts them out
  for (const [sz, b] of [[1, 'armf'], [-1, 'armb']]) {
    k.tp(1, [s(-0.06, 1.42, sz * 0.18, 0.05, 0.05, b, PART), s(-0.07, 1.16, sz * 0.2, 0.043, 0.043, b, PART)], { sides: 6 });
    k.tube([s(-0.07, 1.16, sz * 0.2, 0.038, 0.038, b, SKIN), s(-0.08, 0.92, sz * 0.2, 0.034, 0.034, b, SKIN), s(-0.08, 0.86, sz * 0.2, 0.034, 0.03, b, 0x26282b)], { sides: 6 });
  }
  return k;
}

function poseOnewheel(P, a, time) {
  P.r('wheel', a.dist / OW_R);
  // sending it: low, arms out wide (the front one forward a bit), swaying with the carve
  const w = Math.sin(time * 2.3 + a.wob) * 0.12;
  P.r('armf', -0.95 - w, 0, 0.25);
  P.r('armb', 0.85 + w, 0, 0.35);
  P.r('spine', 0, 0, 0.08 + a.lean * 0.3);
  P.r('head', 0, -0.15 + a.look * 0.5);
  if (a.wave > 0.05) P.r('armf', -1.2 * a.wave, 0, 0.6 * a.wave); // a hand thrown up as they go by
}

// --- a park truck, parked on the shoulder by a ranger ------------------------------------
function truckKit() {
  const k = new FolkKit([['root', null, 0, 0, 0]]);
  const GREEN = 0x2e5b3c;
  const DARK = 0x1a1c1e;
  const GLASS = 0x2a3a44;
  k.box(0, [0, 0.95, 0.15], [0.92, 0.42, 2.45], 'root', GREEN); // the body, nose to tail
  k.box(0, [0, 1.62, 0.55], [0.88, 0.32, 0.8], 'root', GREEN); // the cab
  k.box(0, [0, 1.64, 0.56], [0.9, 0.24, 0.66], 'root', GLASS); // its windows (a little proud of it)
  k.box(0, [0, 1.62, 1.37], [0.8, 0.22, 0.03], 'root', GLASS); // windscreen
  k.box(0, [0, 1.4, -1.2], [0.9, 0.05, 1.05], 'root', 0x24472f); // the bed's rails
  k.box(0, [0, 0.98, 0.15], [0.935, 0.05, 2.0], 'root', 0xe8e4d6); // a white stripe down each side
  k.box(0, [0, 1.98, 0.55], [0.6, 0.05, 0.1], 'root', 0xd8c040); // a light bar
  k.box(0, [0, 0.62, 2.6], [0.85, 0.1, 0.06], 'root', 0x8a8e92); // bumpers
  k.box(0, [0, 0.62, -2.3], [0.85, 0.1, 0.06], 'root', 0x8a8e92);
  for (const x of [0.82, -0.82]) {
    for (const z of [1.55, -1.45]) {
      k.tube([s(x - 0.13 * Math.sign(x), 0.4, z, 0.4, 0.4, 'root', DARK), s(x + 0.03 * Math.sign(x), 0.4, z, 0.4, 0.4, 'root', DARK)], { sides: 10, cap: 0.2, side: [0, 0, 1] });
    }
  }
  return k;
}

/** { hiker, biker, onewheel, truck }: { geometry, bones, tall, apply(a, time, array, at) } */
export function buildFolk() {
  const make = (kit, pose, tall) => {
    const P = new Pose(kit);
    return {
      geometry: kit.build(),
      bones: kit.bones.length,
      tall,
      apply(a, time, array, at) {
        P.reset();
        pose(P, a, time);
        P.write(array, at);
      },
    };
  };
  return { hiker: make(hikerKit(), poseHiker, 1.85), biker: make(bikerKit(), poseBiker, 1.75), onewheel: make(onewheelKit(), poseOnewheel, 1.8), truck: make(truckKit(), () => {}, 2.1) };
}
