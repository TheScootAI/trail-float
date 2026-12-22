// The board: a self-balancing single-wheel electric skateboard, modelled in code from a
// reference photo of the real thing (shape and colour only, no logos or lettering; see
// docs/features/board-model.md). Local frame: +Z nose, +X rider's heel side, +Y up, origin at
// the tyre's contact patch. Inside `tilt` the origin is the axle.
//
// Parts: a knobby tyre (a lathed carcass with rounded shoulders and herringbone lugs as real
// geometry that wrap the shoulders, tops exactly at WHEEL_R), a dark rim with a ring of vents and a
// motor cap; the frame: two rail guards whose side profile tapers toward the ends (deep at the axle,
// the underside rising to the tips), a housing under each footpad and rounded bumper tips (both in
// the bumper colour), two dished grip-taped footpads that kick up a few degrees toward the ends,
// sensor buttons and a charge port on the rails, light bars in the bumpers. Everything the rider
// stands on keeps the heights in dims.js (unchanged): the pad top over each foot (z = +-PAD_Z) is 2 mm
// lower than in the old model, so the soles rest on the grip instead of inside it.

import { PAPER_STYLE } from '../timeofday.js';
import { papercraft } from '../world/lowpoly.js';
import * as THREE from 'three';

import { WHEEL_R, PAD_TOP, PAD_Z } from './dims.js';
import { mergeStatic } from './merge.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { GUARD_COLORS, GUARD_FALLBACK } from '../boardstyle.js';
import { TIME } from '../timeofday.js';
import { makeRng } from '../util.js';
import { KIT } from '../styles.js';

export { GUARD_COLORS };

// --- shape numbers (tilt frame: axle at the origin) ------------------------------------
const LUG = 0.0045; // tread lug height: the carcass is this much under WHEEL_R
const RC = WHEEL_R - LUG; // carcass crown radius
const TW = 0.08; // tyre half width at the shoulders' widest
const CROWN = 0.04; // half width of the flat crown; the shoulders are round beyond it
const RHO = TW - CROWN; // shoulder radius
const BEAD = 0.084; // where the tyre meets the rim
const PITCHES = 28; // herringbone pitches round the tyre
const KICK = 0.045; // the pads' tilt toward nose and tail (rad, about 2.6 degrees)
const FOOT_Y = PAD_TOP - WHEEL_R + 0.0027; // pad top over the feet: the pose solver puts the soles 0.7 mm under it (2.7 in the old model)
const PAD_IN = 0.15; // pads run from here ...
const PAD_OUT = 0.372; // ... to here (|z|)
const PAD_HW = 0.117; // pad half width
const RAIL_X0 = 0.112; // rail guard inner face ...
const RAIL_X1 = 0.124; // ... and outer face (|x|)
const RAIL_TOP = 0.043; // rail top beside the wheel; it follows the kick beyond PAD_IN

/** Top of the frame under a pad at |z| (the pads and rails kick up toward the ends). */
const kickY = (az) => Math.max(0, az - PAD_IN) * KICK;

/** Seeded grey noise on a canvas (deterministic, so every board and every load looks the same). */
function noiseCanvas(size, seed, lo, hi, specks = 0) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const rnd = makeRng(seed);
  for (let i = 0; i < img.data.length; i += 4) {
    let v = lo + rnd() * (hi - lo);
    if (specks && rnd() < specks) v = hi + 25; // a brighter grain of grit
    img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.min(255, v);
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Extrude a side profile (a Shape in board (z, y)) across board x from x0 to x1. */
function sideExtrude(shape, x0, x1, bevel = 0.002, bevelSegments = 2, curveSegments = 4) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: x1 - x0 - 2 * bevel,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments,
    curveSegments,
  });
  geo.rotateY(-Math.PI / 2); // shape x -> board z, extrusion -> board -x
  geo.translate(x1 - bevel, 0, 0);
  return geo;
}

/** Collapse an index and give flat normals (lugs, buttons: hard edges read as moulded parts). */
function flat(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}

// --- the tyre ---------------------------------------------------------------------------

/** Carcass cross-section: radius and outward normal (in the (x, r) plane) at axial offset x. */
function carcass(x) {
  const ax = Math.abs(x);
  if (ax <= CROWN) return { r: RC, nx: 0, nr: 1 };
  const a = Math.asin(Math.min(1, (ax - CROWN) / RHO)); // 0 on the crown, pi/2 at the widest
  return { r: RC - RHO + RHO * Math.cos(a), nx: Math.sign(x) * Math.sin(a), nr: Math.cos(a) };
}

function tyreCarcass() {
  // lathe profile (radius, axial) from one bead round the shoulders to the other
  const pts = [new THREE.Vector2(BEAD, -TW + 0.007), new THREE.Vector2(RC - RHO - 0.008, -TW + 0.0005)];
  const S = 5;
  for (let i = 0; i <= S; i++) {
    const a = (Math.PI / 2) * (1 - i / S);
    pts.push(new THREE.Vector2(RC - RHO + RHO * Math.cos(a), -CROWN - RHO * Math.sin(a)));
  }
  pts.push(new THREE.Vector2(RC, 0));
  for (let i = 0; i <= S; i++) {
    const a = (Math.PI / 2) * (i / S);
    pts.push(new THREE.Vector2(RC - RHO + RHO * Math.cos(a), CROWN + RHO * Math.sin(a)));
  }
  pts.push(new THREE.Vector2(RC - RHO - 0.008, TW - 0.0005), new THREE.Vector2(BEAD, TW - 0.007));
  const geo = new THREE.LatheGeometry(pts, 48);
  geo.rotateZ(Math.PI / 2); // lathe axis (y) -> the axle (x)
  return geo;
}

/**
 * Herringbone lugs: per pitch one lug each side of the centre line, slanted back from the
 * centre and wrapping the shoulder, the two rows half a pitch apart. Each lug is a block
 * standing LUG proud of the carcass along its normal, in four segments so it hugs the curve.
 */
function tyreLugs() {
  const pos = [];
  const uv = [];
  const M = 4; // segments along a lug
  const X0 = 0.006;
  const X1 = TW + 0.002; // past the widest point, onto the sidewall
  const SLANT = 0.03; // how far back (along the tread) the outer end sits
  const HALF = 0.0058; // half the lug's width along the tread
  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  const quad = (a, b, c, d, inside) => {
    // face normal of (a, b, c) against the direction from `inside` to the quad's centre
    v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(w.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]));
    let dot = 0;
    for (let k = 0; k < 3; k++) dot += v.getComponent(k) * ((a[k] + b[k] + c[k] + d[k]) / 4 - inside[k]);
    if (dot < 0) [b, d] = [d, b];
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
  };
  for (let i = 0; i < PITCHES; i++) {
    for (const side of [-1, 1]) {
      const th0 = ((i + (side > 0 ? 0 : 0.5)) / PITCHES) * Math.PI * 2;
      const st = []; // per station: [baseA, baseB, topA, topB] as [x, y, z]
      for (let m = 0; m <= M; m++) {
        const u = m / M;
        const x = side * (X0 + (X1 - X0) * u);
        const c = carcass(x);
        const sMid = SLANT * u * u * 0.6 + SLANT * u * 0.4; // curving back toward the shoulder
        const h = LUG * (1 - 0.35 * u * u); // a little lower on the sidewall
        const ring = (th, lift) => {
          const r = c.r + c.nr * lift;
          const xx = x + c.nx * lift;
          return [xx, Math.sin(th) * r, Math.cos(th) * r];
        };
        const tA = th0 + (sMid - HALF) / RC;
        const tB = th0 + (sMid + HALF) / RC;
        st.push([ring(tA, -0.001), ring(tB, -0.001), ring(tA, h), ring(tB, h)]);
      }
      // each face is wound to point away from the middle of the block it bounds
      const mid = (...stations) => {
        const c = [0, 0, 0];
        for (const s of stations) for (const p of s) for (let k = 0; k < 3; k++) c[k] += p[k] / (4 * stations.length);
        return c;
      };
      for (let m = 0; m < M; m++) {
        const [a0, b0, ta0, tb0] = st[m];
        const [a1, b1, ta1, tb1] = st[m + 1];
        const c = mid(st[m], st[m + 1]);
        quad(ta0, ta1, tb1, tb0, c); // top
        quad(a0, a1, ta1, ta0, c); // one wall
        quad(tb0, tb1, b1, b0, c); // the other
      }
      const [a, b, ta, tb] = st[M];
      quad(a, b, tb, ta, mid(st[M - 1])); // outer end
      const [a2, b2, ta2, tb2] = st[0];
      quad(a2, b2, tb2, ta2, mid(st[1])); // inner end
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

/** The rim and motor: a dark dish inside the bead with a raised cap in the middle, both sides. */
function rimGeo() {
  const half = [
    [0.0001, 0.08],
    [0.022, 0.08],
    [0.028, 0.078],
    [0.032, 0.073],
    [0.038, 0.069],
    [0.074, 0.069],
    [0.079, 0.072],
    [BEAD + 0.001, TW - 0.009],
    [BEAD + 0.001, TW - 0.02],
  ];
  const pts = [...half.map(([r, x]) => new THREE.Vector2(r, -x)), ...half.reverse().map(([r, x]) => new THREE.Vector2(r, x))];
  const geo = new THREE.LatheGeometry(pts, 24);
  geo.rotateZ(Math.PI / 2);
  return geo;
}

// --- the frame -------------------------------------------------------------------------

/** Rail guard side profile in (z, y): deep at the axle, the underside rising toward rounded ends. */
function railShape(lift = 0) {
  const s = new THREE.Shape();
  const E = 0.376; // end
  s.moveTo(-0.352, -0.004 + lift);
  s.quadraticCurveTo(-0.22, -0.034 + lift, -0.1, -0.034 + lift);
  s.lineTo(0.1, -0.034 + lift);
  s.quadraticCurveTo(0.22, -0.034 + lift, 0.352, -0.004 + lift);
  s.quadraticCurveTo(E + 0.003, 0.004 + lift * 0.5, E, 0.024 + lift * 0.3);
  s.quadraticCurveTo(E - 0.002, RAIL_TOP + kickY(E), E - 0.016, RAIL_TOP + kickY(E - 0.016));
  s.lineTo(PAD_IN, RAIL_TOP);
  s.lineTo(-PAD_IN, RAIL_TOP);
  s.lineTo(-E + 0.016, RAIL_TOP + kickY(E - 0.016));
  s.quadraticCurveTo(-E + 0.002, RAIL_TOP + kickY(E), -E, 0.024 + lift * 0.3);
  s.quadraticCurveTo(-E - 0.003, 0.004 + lift * 0.5, -0.352, -0.004 + lift);
  return s;
}

/** The housing under the nose pad (z > 0), between the rails: the underside follows the rails'. */
function housingShape() {
  const s = new THREE.Shape();
  s.moveTo(0.162, -0.016);
  s.lineTo(0.2, -0.021);
  s.quadraticCurveTo(0.27, -0.022, 0.352, 0.0);
  s.lineTo(0.352, RAIL_TOP + kickY(0.352) - 0.002);
  s.lineTo(0.162, RAIL_TOP + kickY(0.162) - 0.002);
  s.closePath();
  return s;
}

/**
 * The nose bumper (z > 0): rounded in plan like the pad's end (a rounded rectangle extruded upward
 * with rounded edges), then each point lifted between an underside and a top that follow the side
 * profile: the underside dips to the tip's lowest point (what a resting board stands on) and rises
 * round the end.
 */
function bumperGeo(curveSegments = 6, bevelSegments = 3) {
  const z0 = 0.344;
  const z1 = 0.398; // (+ the rounded edge: the tip is at 0.4045)
  const hw = 0.126;
  const r = 0.042;
  const s = new THREE.Shape(); // in (x, -z) so that the extrusion turned upright lands at +z
  s.moveTo(-hw, -z0);
  s.lineTo(hw, -z0);
  s.lineTo(hw, -(z1 - r));
  s.quadraticCurveTo(hw, -z1, hw - r, -z1);
  s.lineTo(-hw + r, -z1);
  s.quadraticCurveTo(-hw, -z1, -hw, -(z1 - r));
  s.closePath();
  const D = 0.05;
  const B = 0.007;
  const geo = new THREE.ExtrudeGeometry(s, { depth: D, bevelEnabled: true, bevelThickness: B, bevelSize: B - 0.0005, bevelSegments, curveSegments });
  geo.rotateX(-Math.PI / 2); // extrusion -> +y, shape y (-z) -> +z
  const bottom = (z) => {
    const t = (z - z0) / (z1 - z0);
    return -0.006 - 0.009 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.75) + 0.012 * Math.max(0, t - 0.75) * 4;
  };
  const top = (z) => RAIL_TOP + kickY(z) + 0.003;
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    const f = (p.getY(i) + B) / (D + 2 * B);
    p.setY(i, bottom(z) + f * (top(z) - bottom(z)));
  }
  return smooth(geo);
}

/** Smooth normals across a curved part (faces that share a position and uv are welded first). */
function smooth(geo) {
  geo.deleteAttribute('normal');
  const g = mergeVertices(geo, 1e-5);
  g.computeVertexNormals();
  return g;
}

/**
 * A footpad (nose side, z > 0): a rounded rectangle, the top dished across (edges 2 mm up), kicking
 * up toward the end with a small lip there, a rounded top edge, sides down to the frame. Built in
 * rings from the centre out so the dish is real geometry; the underside is never seen and not built.
 */
function padGeo(hero = false) {
  const z0 = PAD_IN + 0.002;
  const z1 = PAD_OUT;
  const cz = (z0 + z1) / 2;
  const hw = PAD_HW;
  const hl = (z1 - z0) / 2;
  // outline (x, z) with outward normals: four corners (bigger at the end), points along the straight runs
  const out = [];
  const CS = hero ? 8 : 4; // steps round a corner
  const RS = hero ? 12 : 5; // points along a straight run
  const corner = (cx, czz, r, a0) => {
    for (let i = 0; i <= CS; i++) {
      const a = a0 + (i / CS) * (Math.PI / 2);
      out.push({ x: cx + Math.cos(a) * r, z: czz + Math.sin(a) * r, nx: Math.cos(a), nz: Math.sin(a) });
    }
  };
  const run = (x0, zA, x1, zB, nx, nz, n) => {
    for (let i = 1; i < n; i++) {
      const t = i / n;
      out.push({ x: x0 + (x1 - x0) * t, z: zA + (zB - zA) * t, nx, nz });
    }
  };
  const rE = 0.045; // end corners
  const rI = 0.014; // corners by the wheel
  corner(hw - rE, cz + hl - rE, rE, 0); // +x, end
  run(hw - rE, cz + hl, -hw + rE, cz + hl, 0, 1, RS);
  corner(-hw + rE, cz + hl - rE, rE, Math.PI / 2);
  run(-hw, cz + hl - rE, -hw, cz - hl + rI, -1, 0, RS);
  corner(-hw + rI, cz - hl + rI, rI, Math.PI);
  run(-hw + rI, cz - hl, hw - rI, cz - hl, 0, -1, RS);
  corner(hw - rI, cz - hl + rI, rI, -Math.PI / 2);
  run(hw, cz - hl + rI, hw, cz + hl - rE, 1, 0, RS);
  const N = out.length;
  const topY = (x, z) => FOOT_Y + (z - PAD_Z) * KICK + 0.002 * (x / hw) ** 2 + 0.005 * THREE.MathUtils.smoothstep(z, z1 - 0.05, z1);
  const bottomY = (z) => RAIL_TOP + kickY(z) + 0.001;
  const E = 0.004; // edge rounding
  const rings = [];
  const K = hero ? 10 : 4; // rings across the dish
  for (let k = 1; k <= K; k++) rings.push({ s: k / K, inset: E, drop: 0 });
  const ES = hero ? 5 : 2; // steps round the rounded top edge
  for (let j = 1; j <= ES; j++) {
    const f = (j / ES) * (Math.PI / 2);
    rings.push({ s: 1, inset: E * (1 - Math.sin(f)), drop: E * (1 - Math.cos(f)) });
  }
  rings.push({ s: 1, inset: 0, bottom: true });
  const pos = [];
  const uv = [];
  const push = (x, y, z) => {
    pos.push(x, y, z);
    uv.push(x * 4, z * 4);
  };
  push(0, topY(0, cz), cz); // the centre
  for (const r of rings) {
    for (const p of out) {
      const ox = p.x - p.nx * r.inset;
      const oz = p.z - p.nz * r.inset;
      const x = ox * r.s;
      const z = cz + (oz - cz) * r.s;
      push(x, r.bottom ? bottomY(z) : topY(x, z) - r.drop, z);
    }
  }
  const idx = [];
  // the outline runs counter-clockwise seen from above (+y): fan and strips wound so faces point out
  for (let j = 0; j < N; j++) idx.push(0, 1 + ((j + 1) % N), 1 + j);
  for (let k = 0; k < rings.length - 1; k++) {
    const a = 1 + k * N;
    const b = 1 + (k + 1) * N;
    for (let j = 0; j < N; j++) {
      const j1 = (j + 1) % N;
      idx.push(a + j, a + j1, b + j, a + j1, b + j1, b + j);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** A round button standing out of the rail's outer face (+x side; mirrored by the caller). */
function button(r, depth, seg = 10) {
  const g = new THREE.CylinderGeometry(r, r * 1.08, depth, seg);
  g.rotateZ(-Math.PI / 2); // axis along +x
  return g;
}

// --- the Workshop's hero board (makeBoard({ detail: 'hero' })) ----------------------------
// The owner: "I think for the board couldn't you have one with more triangle in the workshop than
// what we see when riding?" Only one exists, close up on the bench, so it can spend what a riding
// board cannot. It has the riding board's outline and heights (dims.js; the same rail, housing,
// bumper and pad shapes, only finer) and on top of them: a siped, chamfered tread with shoulder lugs
// and trail dust in vertex colour, a rim with a lip, a finned motor cap with bolts and an axle nut,
// vent pockets, screws in the rail guards, ringed sensor buttons, a charge port under a cover, a
// domed axle cover, a raised grip pattern (a normal map), rubber texture on the bumpers, light bars
// of LED cells behind a lens. See docs/features/board-model.md.

const LIN = (hex) => new THREE.Color().setHex(hex); // (setHex converts sRGB to the linear working space)
const C_RUBBER = LIN(0x161616);
const C_WORN = LIN(0x262524); // scuffed lug tops
const C_DUST = LIN(0x4a3e30); // a little trail dust in the grooves and on the shoulders

/** A deterministic smooth-ish noise in about 0..1 round the tyre (angle, axial offset). */
const tyreNoise = (th, x) => 0.5 + 0.28 * Math.sin(th * 7 + 1.3 + Math.sin(th * 3) * 1.7) * Math.cos(x * 90 + th * 2) + 0.22 * Math.sin(th * 23 + x * 140);

/** Colour of the tyre at a point (tilt frame, axle at the origin): dust low down, worn grey on lug tops. */
function tyreColor(x, y, z, out) {
  const th = Math.atan2(y, z);
  const c = carcass(x);
  const lift = Math.max(0, Math.min(1, (Math.hypot(y, z) - c.r) / (LUG * Math.max(0.3, c.nr))));
  const n = Math.max(0, Math.min(1, tyreNoise(th, x)));
  const shoulder = THREE.MathUtils.smoothstep(Math.abs(x), CROWN - 0.01, TW);
  out.copy(C_RUBBER).lerp(C_DUST, (0.05 + 0.2 * shoulder) * n * (1 - lift * 0.9));
  if (lift > 0.8) out.lerp(C_WORN, 0.45 * (0.4 + 0.6 * n) * (1 - shoulder * 0.7));
  return out;
}

/** Give a geometry a vertex colour from tyreColor (merged with { colors: true }). */
function dust(geo) {
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    tyreColor(p.getX(i), p.getY(i), p.getZ(i), c);
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return geo;
}

/** The carcass, finer: more shoulder steps, a moulded rib on each sidewall, 128 segments round. */
function heroCarcass() {
  const half = []; // (radius, axial) on the -x side, from the bead to the middle of the crown
  const R1 = RC - RHO - 0.008;
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const r = BEAD + (R1 - BEAD) * t;
    const rib = 0.0012 * Math.exp(-(((r - 0.0885) / 0.0011) ** 2)); // a thin ring moulded in the sidewall
    half.push([r, -TW + 0.007 - 0.0065 * t - rib]);
  }
  const S = 12;
  for (let i = 0; i <= S; i++) {
    const a = (Math.PI / 2) * (1 - i / S);
    half.push([RC - RHO + RHO * Math.cos(a), -CROWN - RHO * Math.sin(a)]);
  }
  for (let i = 1; i <= 4; i++) half.push([RC, -CROWN + (CROWN * i) / 4]);
  const pts = [...half, ...half.slice(0, -1).reverse().map(([r, x]) => [r, -x])].map(([r, x]) => new THREE.Vector2(r, x));
  const geo = new THREE.LatheGeometry(pts, 128);
  geo.rotateZ(Math.PI / 2); // lathe axis (y) -> the axle (x)
  return dust(geo);
}

/**
 * The tread: per pitch one herringbone lug each side, slanted back and wrapping the shoulder (the
 * riding board's layout), but each lug is two chamfered blocks with a sipe between them, and a
 * smaller shoulder lug sits between neighbouring lugs. Tops are exactly WHEEL_R on the crown.
 */
function heroLugs() {
  const pos = [];
  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  // a triangle wound to face away from `inside`
  const tri = (a, b, c, inside) => {
    v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(w.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]));
    let dot = 0;
    for (let k = 0; k < 3; k++) dot += v.getComponent(k) * ((a[k] + b[k] + c[k]) / 3 - inside[k]);
    if (dot < 0) pos.push(...a, ...c, ...b);
    else pos.push(...a, ...b, ...c);
  };
  const quad = (a, b, c, d, inside) => {
    tri(a, b, c, inside);
    tri(a, c, d, inside);
  };
  /**
   * One chamfered block along a lug from u0 to u1 (u: 0 at X0 by the centre line, 1 at X1 on the
   * shoulder): `along(u)` is how far back along the tread its middle sits, `half` its half width,
   * `height(u)` its height, `ch` the chamfer on its two long top edges.
   */
  const block = (side, th0, X0, X1, u0, u1, M, along, half, height, ch) => {
    const st = [];
    const axis = [];
    for (let m = 0; m <= M; m++) {
      const u = u0 + ((u1 - u0) * m) / M;
      const x = side * (X0 + (X1 - X0) * u);
      const c = carcass(x);
      const s = along(u);
      const h = height(u);
      const at = (o, lift) => {
        const th = th0 + (s + o) / RC;
        const r = c.r + c.nr * lift;
        return [x + c.nx * lift, Math.sin(th) * r, Math.cos(th) * r];
      };
      const k = Math.min(ch, h * 0.4);
      st.push([at(-half, -0.001), at(-half, h - k), at(-half + k, h), at(half - k, h), at(half, h - k), at(half, -0.001)]);
      axis.push(at(0, h * 0.45));
    }
    for (let m = 0; m < M; m++) {
      const inside = axis[m].map((q, i) => (q + axis[m + 1][i]) / 2);
      for (let j = 0; j < 5; j++) quad(st[m][j], st[m + 1][j], st[m + 1][j + 1], st[m][j + 1], inside);
    }
    for (const [m, n] of [
      [0, 1],
      [M, M - 1],
    ]) {
      const P = st[m];
      const cen = [0, 1, 2].map((i) => P.reduce((sum, q) => sum + q[i], 0) / 6);
      for (let j = 0; j < 6; j++) tri(cen, P[j], P[(j + 1) % 6], axis[n]);
    }
  };
  const X0 = 0.006;
  const X1 = TW + 0.002;
  const SLANT = 0.03;
  const along = (u) => SLANT * u * u * 0.6 + SLANT * u * 0.4;
  const height = (u) => LUG * (1 - 0.35 * u * u);
  const pitch = (Math.PI * 2 * RC) / PITCHES; // metres of tread per pitch
  const shAlong = (u) => SLANT * 0.62 + pitch * 0.5 + 0.01 * u;
  const shHeight = (u) => LUG * (0.72 - 0.3 * u);
  for (let i = 0; i < PITCHES; i++) {
    for (const side of [-1, 1]) {
      const th0 = ((i + (side > 0 ? 0 : 0.5)) / PITCHES) * Math.PI * 2;
      block(side, th0, X0, X1, 0, 0.4, 3, along, 0.0058, height, 0.0012); // the inner block, ...
      block(side, th0, X0, X1, 0.47, 1, 4, along, 0.0058, height, 0.0012); // ... the sipe, the outer block
      // a shoulder lug half a pitch on, between this lug's outer end and the next one's
      block(side, th0, CROWN + 0.014, TW + 0.001, 0, 1, 3, shAlong, 0.0034, shHeight, 0.0009);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  geo.computeVertexNormals(); // (non-indexed: flat faces, crisp moulded edges)
  return dust(geo);
}

/** The rim, finer and with a lip proud of the tyre's bead; a stepped motor cap in the middle. */
function heroRimGeo() {
  const half = [
    [0.0001, 0.0805],
    [0.0135, 0.0805],
    [0.0145, 0.0798],
    [0.021, 0.0794],
    [0.023, 0.0786],
    [0.032, 0.0735],
    [0.036, 0.0705],
    [0.038, 0.069],
    [0.074, 0.069],
    [0.0775, 0.0702],
    [0.0795, 0.0735],
    [0.0812, 0.0748],
    [0.0836, 0.0748],
    [0.0846, 0.0738],
    [BEAD + 0.001, TW - 0.009],
    [BEAD + 0.001, TW - 0.02],
  ];
  const pts = [...half.map(([r, x]) => new THREE.Vector2(r, -x)), ...half.reverse().map(([r, x]) => new THREE.Vector2(r, x))];
  const geo = new THREE.LatheGeometry(pts, 96);
  geo.rotateZ(Math.PI / 2);
  return geo;
}

/** Height of the rail guard's underside at |z| (railShape(lift)'s lower edge). */
function railBottom(az, lift) {
  if (az <= 0.1) return -0.034 + lift;
  // the quadratic from (0.1, -0.034) with control (0.22, -0.034) to (0.352, -0.004): solve z(t) = az
  let t = 0.5;
  for (let i = 0; i < 20; i++) {
    const z = (1 - t) * (1 - t) * 0.1 + 2 * t * (1 - t) * 0.22 + t * t * 0.352;
    const dz = 2 * (1 - t) * (0.22 - 0.1) + 2 * t * (0.352 - 0.22);
    t = Math.max(0, Math.min(1, t - (z - az) / dz));
  }
  return -0.034 + 0.03 * t * t + lift;
}

/** A grip pattern for the pads: raised diamonds with grit, as a normal map (a canvas, no download). */
function gripNormalTex(size = 512, cells = 10, seed = 23) {
  const h = new Float32Array(size * size);
  const rnd = makeRng(seed);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const a = ((x + y) / size) * cells;
      const b = ((x - y) / size) * cells;
      const d = Math.max(Math.abs(a - Math.floor(a) - 0.5), Math.abs(b - Math.floor(b) - 0.5));
      h[y * size + x] = THREE.MathUtils.smoothstep(d, 0.45, 0.36) + rnd() * 0.16;
    }
  }
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const K = 2.4;
  const at = (xx, yy) => h[((yy + size) % size) * size + ((xx + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (at(x - 1, y) - at(x + 1, y)) * K;
      const ny = (at(x, y + 1) - at(x, y - 1)) * K;
      const l = Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      img.data[i] = (nx / l) * 127.5 + 127.5;
      img.data[i + 1] = (ny / l) * 127.5 + 127.5;
      img.data[i + 2] = (1 / l) * 127.5 + 127.5;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** What the hero wheel has beyond its tyre and rim: fins, bolts and nut on the motor cap, vent pockets. */
function heroWheelDetails(wheel, { hubMat, plastic, steel }) {
  const fin = flat(new THREE.BoxGeometry(0.0035, 0.009, 0.0011)); // (y: radial once turned into place)
  const bolt = flat(button(0.0024, 0.0024, 6));
  const washer = button(0.0078, 0.0014, 24);
  const nut = flat(button(0.0052, 0.0045, 6));
  const slot = flat(new THREE.BoxGeometry(0.0008, 0.019, 0.0085));
  const frameLong = flat(new THREE.BoxGeometry(0.0024, 0.0212, 0.0012));
  const frameShort = flat(new THREE.BoxGeometry(0.0024, 0.0012, 0.0086));
  const add = (parent, geo, mat, x, y, z, rx = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    parent.add(m);
  };
  // each side built at +x, the other turned half round (a rotation, never a mirror)
  for (const turn of [0, Math.PI]) {
    const side = new THREE.Group();
    side.rotation.y = turn;
    wheel.add(side);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      add(side, fin, hubMat, 0.0758, Math.cos(a) * 0.0275, Math.sin(a) * 0.0275, a);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      add(side, bolt, steel, 0.0815, Math.cos(a) * 0.0105, Math.sin(a) * 0.0105);
    }
    add(side, washer, steel, 0.0811, 0, 0);
    add(side, nut, plastic, 0.0828, 0, 0);
    // vent pockets in the dish: a dark slot nearly flush, a frame standing round it
    for (let i = 0; i < 9; i++) {
      const a = ((i + 0.5) / 9) * Math.PI * 2;
      const g = new THREE.Group();
      g.position.set(0.0694, Math.cos(a) * 0.056, Math.sin(a) * 0.056);
      g.rotation.x = a;
      side.add(g);
      add(g, slot, plastic, 0, 0, 0);
      add(g, frameLong, hubMat, 0.0009, 0, 0.0049);
      add(g, frameLong, hubMat, 0.0009, 0, -0.0049);
      add(g, frameShort, hubMat, 0.0009, 0.0101, 0);
      add(g, frameShort, hubMat, 0.0009, -0.0101, 0);
    }
  }
}

/** What the hero frame has beyond the riding board's: button rings, charge port ring, pinline. */
function heroFrameDetails(tilt, { steel, plastic, guardMat }) {
  const ring = new THREE.TorusGeometry(0.0075, 0.0011, 8, 28);
  ring.rotateY(Math.PI / 2); // facing +x
  for (const sx of [-1, 1]) {
    const put = (geo, mat, out, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(sx * (RAIL_X1 + out), y, z);
      if (sx < 0) m.rotation.y = Math.PI; // facing -x
      tilt.add(m);
    };
    // a metal ring round each of the two sensor holes
    put(ring, steel, 0.0008, 0.010, -0.0135);
    put(ring, steel, 0.0008, 0.010, 0.0135);
    // the charge port: one round socket in a metal ring (no pull tab, no cover)
    put(ring, steel, 0.0008, 0.010, -0.118);
  }
  // the pinline as a rounded bead instead of a box
  const bead = new THREE.CapsuleGeometry(0.0011, PAD_OUT - PAD_IN - 0.072, 3, 8);
  bead.rotateX(Math.PI / 2); // along z
  const zc = (PAD_IN + PAD_OUT) / 2 + 0.01;
  for (const sz of [-1, 1]) {
    for (const sx of [-1, 1]) {
      const l = new THREE.Mesh(bead, guardMat);
      l.position.set(sx * (PAD_HW + 0.0004), RAIL_TOP + kickY(zc) + 0.0052, sz * zc);
      l.rotation.x = -sz * KICK;
      tilt.add(l);
    }
  }
}

/** A hero light bar in a bumper's end (nose for sz > 0): a bezel, twelve LED cells, a clear lens. */
function heroLightBar(tilt, sz, ledMat, plastic, lensMat) {
  const g = new THREE.Group();
  g.rotation.y = sz > 0 ? 0 : Math.PI; // the tail's is the nose's turned round
  tilt.add(g);
  const bez = new THREE.Mesh(new THREE.BoxGeometry(0.158, 0.0155, 0.004), plastic);
  bez.position.set(0, 0.021, 0.4045);
  g.add(bez);
  const cell = new THREE.BoxGeometry(0.0108, 0.0085, 0.002);
  for (let i = 0; i < 12; i++) {
    const c = new THREE.Mesh(cell, ledMat);
    c.position.set(-0.0687 + i * 0.01249, 0.021, 0.4063);
    g.add(c);
  }
  const lens = new THREE.Mesh(new THREE.BoxGeometry(0.152, 0.0112, 0.0012), lensMat);
  lens.position.set(0, 0.021, 0.4077);
  g.add(lens);
}

/** Colour a board's rail guards for a character (the colours are in boardstyle.js). */
export function setGuardColor(board, name) {
  board.userData.guardMat.color.setHex(GUARD_COLORS[name] ?? GUARD_FALLBACK);
}
/** Colour a board's rail guards and bumpers (0xRRGGBB each): the player's style from the Workshop. */
export function setBoardColors(board, rail, bumper) {
  board.userData.guardMat.color.setHex(rail);
  board.userData.bumperMat.color.setHex(bumper);
}

/**
 * @param opts.led how bright the light bars are, times (default: the time of day's; the Workshop's bench board passes 1)
 * @param opts.detail 'ride' (default: the player's and the friends' boards) or 'hero' (the Workshop's
 *   bench board only: the same outline, heights, materials and colour hooks, about seven times the triangles)
 */
export function makeBoard(opts = {}) {
  const ledK = opts.led ?? TIME.led;
  const hero = opts.detail === 'hero';
  const board = new THREE.Group();
  board.name = 'board';
  // `tilt` carries pitch/roll about the axle; the wheel spins inside it.
  const tilt = new THREE.Group();
  tilt.position.y = WHEEL_R;
  board.add(tilt);

  const rubberTex = noiseCanvas(64, 7, 150, 230);
  rubberTex.repeat.set(2, 2);
  const rubber = new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.93, metalness: 0, bumpMap: rubberTex, bumpScale: 0.4 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.42, metalness: 0.75, side: THREE.DoubleSide });
  // the rail guards (the owner: "have the different riders have different coloured rail guards"): a coloured
  // rubber guard per rider; anything else in the rail colour (the pinline on the pads) shares this material
  const guardMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.55, metalness: 0.05 });
  const plastic = new THREE.MeshStandardMaterial({ color: 0x0e0f11, roughness: 0.5, metalness: 0.2 });
  // the nose and tail bumpers: their own material so the Workshop can colour them (one more draw call)
  const bumperMat = new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.7, metalness: 0.05 });
  // grip tape: dark, with a fine grit (the same seeded noise as colour and bump)
  const gripTex = noiseCanvas(128, 11, 175, 235, 0.04);
  gripTex.repeat.set(2.5, 2.5);
  const grip = new THREE.MeshStandardMaterial({ color: 0x2a2a2c, roughness: 1, map: gripTex, bumpMap: gripTex, bumpScale: 0.9 });
  // fasteners on the hero board: brushed steel, so screws read as screws and not as holes
  const steel = hero ? new THREE.MeshStandardMaterial({ color: 0x9a9da2, roughness: 0.32, metalness: 0.85 }) : null;
  if (hero) {
    // close up: rubber grain on the tyre and bumpers, a raised diamond pattern under the grit
    rubber.vertexColors = true; // the tyre's colour and dust are in its vertices
    rubber.color.setHex(0xffffff);
    rubberTex.repeat.set(36, 3);
    const bumperTex = noiseCanvas(128, 5, 140, 220);
    bumperTex.repeat.set(24, 24);
    bumperMat.bumpMap = bumperTex;
    bumperMat.bumpScale = 0.5;
    grip.bumpMap = null;
    grip.normalMap = gripNormalTex();
    grip.normalMap.repeat.set(1.6, 1.6);
    grip.normalScale.set(1.6, 1.6);
    hubMat.color.setHex(0x3a3d43); // a shade lighter: the rim's lip, fins and vent frames read on a dark tyre
  }

  // --- wheel -----------------------------------------------------------------
  const wheel = new THREE.Group();
  if (hero) {
    wheel.add(new THREE.Mesh(heroCarcass(), rubber));
    wheel.add(new THREE.Mesh(heroLugs(), rubber));
    wheel.add(new THREE.Mesh(heroRimGeo(), hubMat));
    heroWheelDetails(wheel, { hubMat, plastic, steel });
  } else {
    wheel.add(new THREE.Mesh(tyreCarcass(), rubber));
    wheel.add(new THREE.Mesh(tyreLugs(), rubber));
    wheel.add(new THREE.Mesh(rimGeo(), hubMat));
    // a ring of vents in the rim's dish each side, so the spin reads
    const vent = flat(new THREE.BoxGeometry(0.003, 0.017, 0.008));
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const a = ((i + 0.5) / 9) * Math.PI * 2;
        const v = new THREE.Mesh(vent, rubber);
        v.position.set(sx * 0.069, Math.cos(a) * 0.056, Math.sin(a) * 0.056);
        v.rotation.x = a;
        wheel.add(v);
      }
    }
  }
  tilt.add(wheel);

  // --- frame -----------------------------------------------------------------
  // the rail: a dark spar (the frame itself, its lower edge shows) with the coloured guard over it
  // (the hero board: the same profiles with rounder bevels and smoother curves, so the same outline)
  const rail = railShape(0.009);
  const spar = railShape();
  const [rbs, rcs, sbs, scs] = hero ? [5, 16, 3, 12] : [2, 4, 1, 3];
  const housingGeo = sideExtrude(housingShape(), -0.11, 0.11, 0.002, hero ? 3 : 1, hero ? 12 : 4);
  const bumper = hero ? bumperGeo(16, 5) : bumperGeo();
  const pad = padGeo(hero);
  const knob = hero ? button(0.0062, 0.005, 24) : flat(button(0.0062, 0.005));
  const port = hero ? button(0.0085, 0.004, 24) : flat(button(0.0085, 0.004, 12));
  const portCap = flat(button(0.0055, 0.006));
  const pin = new THREE.BoxGeometry(0.0015, 0.0025, PAD_OUT - PAD_IN - 0.07);
  for (const sx of [-1, 1]) {
    // (built on each side rather than mirrored: a mirror would turn the faces inside out when merged)
    tilt.add(new THREE.Mesh(sx > 0 ? sideExtrude(rail, RAIL_X0, RAIL_X1, 0.0025, rbs, rcs) : sideExtrude(rail, -RAIL_X1, -RAIL_X0, 0.0025, rbs, rcs), guardMat));
    const s0 = RAIL_X0 + 0.0015;
    const s1 = RAIL_X1 - 0.0012;
    tilt.add(new THREE.Mesh(sx > 0 ? sideExtrude(spar, s0, s1, 0.002, sbs, scs) : sideExtrude(spar, -s1, -s0, 0.002, sbs, scs), plastic));
    // sensor buttons by the axle (toward the nose), the charge port toward the tail, the axle's cover
    // (the hero board puts a cover over the port and a domed cover on the axle: heroFrameDetails)
    const bits = [
      [knob, -0.0135, 0.010, 0.0015],
      [knob, 0.0135, 0.010, 0.0015],
      [port, -0.118, 0.010, 0.001],
    ];
    if (!hero) bits.push([portCap, -0.118, 0.010, 0.002]);
    for (const [g, z, y, out] of bits) {
      const b = new THREE.Mesh(g, plastic);
      b.position.set(sx * (RAIL_X1 + out), y, z);
      if (sx < 0) b.rotation.y = Math.PI; // facing -x
      tilt.add(b);
    }
  }
  const lensMat = hero ? new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false }) : null;
  for (const sz of [-1, 1]) {
    const rot = sz > 0 ? 0 : Math.PI; // the tail is the nose turned round
    const p = new THREE.Mesh(pad, grip);
    p.rotation.y = rot;
    tilt.add(p);
    // the housing under each footpad is part of the bumper colour (the owner: 'include the underneath part as well')
    const h = new THREE.Mesh(housingGeo, bumperMat);
    h.rotation.y = rot;
    tilt.add(h);
    // bumper: the rubbery tip a board rests on when nobody stands on it
    const b = new THREE.Mesh(bumper, bumperMat);
    b.rotation.y = rot;
    tilt.add(b);
    // a pinline in the rail colour along each side of the pad (the hero's: heroFrameDetails)
    if (!hero) {
      for (const sx of [-1, 1]) {
        const l = new THREE.Mesh(pin, guardMat);
        const zc = (PAD_IN + PAD_OUT) / 2 + 0.01;
        l.position.set(sx * (PAD_HW + 0.0004), RAIL_TOP + kickY(zc) + 0.0052, sz * zc);
        l.rotation.x = -sz * KICK;
        tilt.add(l);
      }
    }
    // light bar in the bumper's end
    const ledMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: sz > 0 ? 0xfff4d8 : 0xff1505, emissiveIntensity: (sz > 0 ? 3.0 : 2.2) * ledK });
    if (hero) heroLightBar(tilt, sz, ledMat, plastic, lensMat);
    else {
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.011, 0.004), ledMat);
      led.position.set(0, 0.021, sz * 0.4055);
      tilt.add(led);
    }
  }
  if (hero) heroFrameDetails(tilt, { steel, plastic, guardMat });

  if (KIT === 'pixar') {
    // The Pixar style (docs/features/style-pixar.md): a toy of a board. Matte, clean colours with no grit or
    // grain, a bright hub, and a fatter tyre and deck (wider only: the wheel's radius and the pads' height are
    // the physics'). The rail and bumper colours stay the rider's and the Workshop's.
    for (const m of [rubber, grip, bumperMat, plastic, hubMat, guardMat]) {
      m.map = m.bumpMap = m.normalMap = null;
      m.metalness = 0;
      m.roughness = 0.85;
    }
    if (!hero) rubber.color.setHex(0x2b2d3a);
    grip.color.setHex(0x3a3d4c);
    plastic.color.setHex(0x2c2f3c);
    hubMat.color.setHex(0xf2a60c);
    tilt.scale.x = 1.22;
  }
  // one mesh per material for the spinning wheel and for the rest of the deck
  mergeStatic(wheel, [], { colors: hero });
  mergeStatic(tilt, [wheel]);
  if (hero) for (const m of tilt.children) if (m.material === lensMat) m.castShadow = false;
  board.userData = { tilt, wheel, guardMat, bumperMat };
  // the low-poly style: the board folded from fewer, flat facets (the colour hooks are materials: they still work)
  // (only its chunky parts, the tyre and hub: a rail folded on a grid swallows the 2.5 mm guard plate that lies on it)
  if (PAPER_STYLE) papercraft(board, { cell: hero ? 0.014 : 0.022, tone: false, thinCells: 8 }); // (the bench board: finer folds)
  return board;
}

/**
 * Place the board from the sim: position, heading, pitch / roll about the axle, wheel spin.
 * @param rest rad the board is tipped onto its tail about the axle on top of the sim's own pitch: a rider stepping off
 *   at a stop (rider/stepoff.js `w` times the board's resting angle, workshop.js restAngle). 0 riding.
 */
export function poseBoard(board, sim, rest = 0) {
  const { tilt, wheel } = board.userData;
  board.position.set(sim.x, sim.y, sim.z);
  board.rotation.y = sim.yaw;
  // the tyre's round profile lets the deck roll a little less than the rider leans
  // ... and the board sits on the surface: on a berm's wall it is banked with it (sim.bank, +
  // where the ground rises toward board +X, which rolls the deck the way a lean toward -X does)
  const bank = sim.bank || 0;
  tilt.rotation.set(-sim.pitch - rest, 0, bank - (sim.lean + (sim.wobbleRoll || 0) + bank) * 0.62, 'ZXY'); // (wobbleRoll: a knock's wobble, physics.js "Consequence")
  tilt.updateMatrix();
  wheel.rotation.x = sim.wheelAngle;
}

/**
 * The beam's look in the WebGL renderer (timeofday.js BEAM), put in three's spot loop just before the material takes the light, after
 * env.js installShaderPatches (its twin on WebGPU: gpu/lights.js). `decay < 1` is the headlight: the Workshop's lamp has 2.
 * A surface with neither `owRim` nor `owGround` (env.js, a low sun's) is foliage, which takes a light from the side too.
 */
export const beamGLSL = (beam) => /* glsl */ `if ( directLight.visible && spotLight.decay < 1.0 ) {
			directLight.color *= getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, dot( directLight.direction, spotLight.direction ) );
			float owDist = distance( spotLight.position, geometryPosition );
			directLight.color *= smoothstep( ${beam.near[0].toFixed(2)}, ${beam.near[1].toFixed(2)}, owDist );
			float owAway = smoothstep( ${beam.far[0].toFixed(2)}, ${beam.far[1].toFixed(2)}, owDist );
			float owFace = dot( geometryNormal, directLight.direction );
			owFace = saturate( mix( owFace * 0.75 + 0.25, owFace, max( owRim, owGround ) ) );
			vec3 owIn = directLight.color * owFace;
			float owK = max( owIn.r, max( owIn.g, owIn.b ) ) / mix( ${beam.most[0].toFixed(2)}, ${beam.most[1].toFixed(2)}, owAway );
			owK = inversesqrt( 1.0 + owK * owK );
			vec3 owOut = diffuseColor.rgb * owIn * ( owK * RECIPROCAL_PI / mix( mix( ${beam.cap[0].toFixed(3)}, ${beam.cap[1].toFixed(3)}, owAway ), ${beam.ground.toFixed(3)}, owGround ) );
			float owTop = max( owOut.r, max( owOut.g, owOut.b ) );
			directLight.color *= owK * inversesqrt( 1.0 + owTop * owTop );
		}
		`;

/** Put it in the chunk (`chunks`: THREE.ShaderChunk). Says whether it went in. */
export function installBeam(chunks, beam) {
  const src = chunks.lights_fragment_begin;
  const at = src.indexOf('getSpotLightInfo( spotLight,');
  const call = at < 0 ? -1 : src.indexOf('if ( directLight.visible ) RE_Direct(', at);
  if (call < 0) {
    console.warn('headlight beam patch did not apply (three.js chunk changed?)');
    return false;
  }
  chunks.lights_fragment_begin = src.slice(0, call) + beamGLSL(beam) + src.slice(call);
  return true;
}

/**
 * The player's headlight at a sunset (docs/features/headlight.md): one SpotLight, no shadows, in the
 * deck's frame (`tilt`), so it pitches, rolls, flies and falls with the board. Only main.js makes it, and
 * only when timeofday.js headlightWanted says so at boot (a light is baked into every program).
 * @param spec TIME.headlight: colour, intensity (cd), distance, angle (deg), penumbra, decay, up, ahead, aim (m)
 */
export function addHeadlight(board, spec) {
  const { tilt } = board.userData;
  const light = new THREE.SpotLight(new THREE.Color(...spec.color), 0, spec.distance, (spec.angle * Math.PI) / 180, spec.penumbra, spec.decay);
  light.name = 'headlight';
  light.isOwBeam = true; // (gpu/lights.js: this spot light, not the Workshop's)
  light.castShadow = false;
  tilt.add(light, light.target);
  const h = { light, spec, sign: 0 };
  aimHeadlight(h, 1, 0);
  return h;
}

/**
 * Point the headlight the way the board travels (`sign`: sim.travelSign, -1 riding switch, as a real
 * board's lights swap ends) and set its brightness (`level` 0 to 1, timeofday.js headlightLevel).
 */
export function aimHeadlight(h, sign, level) {
  const { light, spec } = h;
  const s = sign < 0 ? -1 : 1;
  if (s !== h.sign) {
    h.sign = s;
    light.position.set(0, spec.up, s * spec.ahead);
    light.target.position.set(0, -WHEEL_R, s * (spec.ahead + spec.aim)); // on the ground `aim` m ahead
    light.updateMatrix();
    light.target.updateMatrix();
  }
  light.intensity = spec.intensity * level;
}
