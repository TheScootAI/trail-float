// Which trees cast into the shadowed disc round the camera (util.js castsInto): the sun-direction
// caster rule in CLAUDE.md "Pop-in"; and into the part of it a camera sees (ShadeView: docs/features/pop-in.md "Shade further ahead").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { castsInto, ShadeView, makeRng } from '../src/util.js';
import { shadowPlan } from '../src/world/env.js';
import { pickQuality } from '../src/quality.js';

const tan = (deg) => Math.tan((deg * Math.PI) / 180);
// sun in the -z sky, so shadows fall toward +z (down-sun = (0, 1))
const D = [0, 1];

test('a tree up-sun casts into the disc from as far as its shadow is long', () => {
  // a 20 m tree at a 35 degree sun throws 28.6 m of shadow; the disc is 45 m round the origin
  assert.equal(castsInto(0, 0, 45, 0, -70, 20, 0, ...D, tan(35)), true); // 70 - 28.6 = 41.4 < 45
  assert.equal(castsInto(0, 0, 45, 0, -76, 20, 0, ...D, tan(35)), false); // 47.4 > 45
  // at 8.5 degrees the same tree throws 134 m
  assert.equal(castsInto(0, 0, 45, 0, -175, 20, 0, ...D, tan(8.5)), true);
  assert.equal(castsInto(0, 0, 45, 0, -185, 20, 0, ...D, tan(8.5)), false);
});

test('down-sun and beside, only the disc itself counts', () => {
  assert.equal(castsInto(0, 0, 45, 0, 44, 20, 0, ...D, tan(8.5)), true);
  assert.equal(castsInto(0, 0, 45, 0, 46, 20, 0, ...D, tan(8.5)), false); // its shadow falls away from us
  assert.equal(castsInto(0, 0, 45, 46, -30, 20, 0, ...D, tan(8.5)), false);
  assert.equal(castsInto(0, 0, 45, 46, -30, 20, 2, ...D, tan(8.5)), true); // a crown 2 m wide reaches in
});

test('a top below the ground it would shade casts nothing beyond its own footprint', () => {
  assert.equal(castsInto(0, 0, 45, 0, -50, -3, 0, ...D, tan(35)), false);
  assert.equal(castsInto(0, 0, 45, 0, -40, -3, 0, ...D, tan(35)), true);
});

const HIGH = pickQuality(new URLSearchParams('q=high'));
const PLAN = shadowPlan(HIGH);
const TURN = (6 * Math.PI) / 180; // (forest.js CULL_TURN, CULL_MOVE)
const MOVE = 1.5;
const eye = (x, y, z, yaw, pitch, roll, fov = 58, aspect = 844 / 390) => {
  const c = new THREE.PerspectiveCamera(fov, aspect, 0.1, 1600);
  c.position.set(x, y, z);
  c.rotation.set(pitch, yaw + Math.PI, roll, 'YXZ');
  c.updateMatrixWorld();
  return c;
};

test('real shadows reach further ahead than they did, over a long soft handover', () => {
  assert.ok(PLAN.fade[0] >= 70 && PLAN.fade[1] >= 100, `${PLAN.fade}`); // (it was 33.6 to 45.6 m)
  assert.ok(PLAN.fade[1] - PLAN.fade[0] >= 30);
  assert.ok(PLAN.half === HIGH.shadowRadius && PLAN.edge[1] < 1, 'gone before the shadow map ends');
});

test('ShadeView: whatever throws a shadow a camera can see is a caster, also after the turn and the step it allows for', () => {
  const rng = makeRng(7);
  const r = (a, b) => a + (b - a) * rng();
  const cot = 1 / PLAN.tanElev;
  const p = new THREE.Vector3();
  let seen = 0;
  let left = 0;
  for (let k = 0; k < 400; k++) {
    // a view, however pitched and rolled, and where it has got to before the buffers are filled again
    const [x, z, yaw, pitch, roll, fov, aspect] = [r(-50, 50), r(-50, 50), r(-3.2, 3.2), r(-0.5, 0.25), r(-0.15, 0.15), r(55, 69), r(0.6, 2.4)];
    const view = new ShadeView(PLAN).look(eye(x, 2.3, z, yaw, pitch, roll, fov, aspect), TURN, MOVE);
    const a = r(0, 6.3);
    const now = eye(x + Math.cos(a) * 1.4, 2.3, z + Math.sin(a) * 1.4, yaw + r(-1, 1) * TURN * 0.95, pitch, roll, fov, aspect);
    const f = now.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    const mid = now.position.clone().addScaledVector(f, PLAN.lead);
    for (let i = 0; i < 400; i++) {
      const tall = r(1, 25);
      const [bx, bz] = [x + r(-190, 190), z + r(-190, 190)];
      const casts = view.casts(bx, bz, tall, 0.5, tall);
      left += !casts;
      // points of its shadow, on the ground and on whatever stands in it: in the picture, near enough, inside the box?
      for (let j = 0; j <= 6; j++) {
        const h = (tall * j) / 6;
        const at = r(0, h) * cot; // m down-sun
        p.set(bx + PLAN.down[0] * at, h - at * PLAN.tanElev, bz + PLAN.down[1] * at);
        const d = p.distanceTo(now.position);
        if (d > (tall * cot < 3.6 ? PLAN.short : PLAN.fade[1])) continue;
        const across = Math.abs((p.z - mid.z) * PLAN.down[0] - (p.x - mid.x) * PLAN.down[1]);
        if (across > PLAN.half) continue;
        p.project(now);
        if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || p.z > 1) continue;
        seen++;
        assert.ok(casts, `view ${k}: a ${tall.toFixed(1)} m tree at ${bx.toFixed(1)}, ${bz.toFixed(1)}`);
      }
    }
  }
  assert.ok(seen > 5000 && left > 80000, `${seen} seen, ${left} of 160000 left out`);
});

test('ShadeView with ?shadefar=0 is the whole disc, as it was', () => {
  const old = { ...PLAN, fade: [33.6, 45.6], half: 0 };
  const view = new ShadeView(old).look(eye(0, 2, 0, 0.4, -0.1, 0), TURN, MOVE);
  for (let i = 0; i < 2000; i++) {
    const [bx, bz] = [(i % 50) * 5 - 125, Math.floor(i / 50) * 6 - 120];
    assert.equal(view.casts(bx, bz, 18, 2, 18), castsInto(0, 0, 47.1, bx, bz, 18, 2, ...PLAN.down, PLAN.tanElev));
  }
});
