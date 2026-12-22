// Ragdoll for wipe-outs: every joint of the rider is a point mass integrated with
// Verlet, held together by distance constraints (Jakobsen-style).
//   * sticks keep bone lengths and brace the torso so it holds its shape,
//   * range constraints act as joint limits (elbows and knees can't fold flat or
//     over-extend, limbs stay out of the torso, the neck only bends so far),
//   * every particle collides with the terrain (with Coulomb-like friction; on a bridge, its deck)
//     and with tree trunks, rocks and logs, and a long bridge's rails.
// Rest lengths are captured from the pose the rider was in when thrown, so the hand-off
// from the animated pose is seamless.

import { deckHeight, groundHeight, railCollide, rutHeight } from '../world/land.js';

export const JOINTS = ['pelvis', 'chest', 'neck', 'head', 'shL', 'shR', 'elL', 'elR', 'haL', 'haR', 'hipL', 'hipR', 'kneeL', 'kneeR', 'ankL', 'ankR', 'toeL', 'toeR'];
const IDX = Object.fromEntries(JOINTS.map((n, i) => [n, i]));
const N = JOINTS.length;

// collision radius (m) and relative mass per joint
const RADIUS = { pelvis: 0.13, chest: 0.15, neck: 0.07, head: 0.115, shL: 0.075, shR: 0.075, elL: 0.05, elR: 0.05, haL: 0.05, haR: 0.05, hipL: 0.1, hipR: 0.1, kneeL: 0.065, kneeR: 0.065, ankL: 0.055, ankR: 0.055, toeL: 0.045, toeR: 0.045 };
const MASS = { pelvis: 9, chest: 12, neck: 2, head: 5, shL: 3, shR: 3, elL: 1.6, elR: 1.6, haL: 0.8, haR: 0.8, hipL: 6, hipR: 6, kneeL: 3.5, kneeR: 3.5, ankL: 1.5, ankR: 1.5, toeL: 0.6, toeR: 0.6 };

// [a, b, stiffness]: length taken from the starting pose
const STICKS = [
  // spine
  ['pelvis', 'chest', 1], ['chest', 'neck', 1], ['neck', 'head', 1], ['pelvis', 'neck', 0.5],
  // shoulder girdle
  ['neck', 'shL', 1], ['neck', 'shR', 1], ['chest', 'shL', 1], ['chest', 'shR', 1], ['shL', 'shR', 1], ['pelvis', 'shL', 0.5], ['pelvis', 'shR', 0.5],
  // pelvis
  ['pelvis', 'hipL', 1], ['pelvis', 'hipR', 1], ['hipL', 'hipR', 1], ['chest', 'hipL', 0.7], ['chest', 'hipR', 0.7],
  // torso twist bracing
  ['shL', 'hipL', 0.35], ['shR', 'hipR', 0.35], ['shL', 'hipR', 0.25], ['shR', 'hipL', 0.25],
  // limbs
  ['shL', 'elL', 1], ['elL', 'haL', 1], ['shR', 'elR', 1], ['elR', 'haR', 1],
  ['hipL', 'kneeL', 1], ['kneeL', 'ankL', 1], ['hipR', 'kneeR', 1], ['kneeR', 'ankR', 1],
  // feet: toe braced to the knee keeps the ankle near a right angle
  ['ankL', 'toeL', 1], ['ankR', 'toeR', 1], ['kneeL', 'toeL', 0.3], ['kneeR', 'toeR', 0.3],
  // neck tone
  ['head', 'shL', 0.12], ['head', 'shR', 0.12],
];

// [a, b, min, max, stiffness]: joint limits and crude self-collision
const INF = 1e9;
const RANGES = [
  ['shL', 'haL', 0.2, 0.575, 1], ['shR', 'haR', 0.2, 0.575, 1], // elbows
  ['hipL', 'ankL', 0.4, 0.905, 1], ['hipR', 'ankR', 0.4, 0.905, 1], // knees
  ['head', 'chest', 0.3, INF, 1], ['head', 'pelvis', 0.52, INF, 1], // neck + spine can't jack-knife
  ['kneeL', 'kneeR', 0.15, 1.0, 0.8], ['ankL', 'ankR', 0.13, 1.25, 0.8],
  ['kneeL', 'chest', 0.3, INF, 0.8], ['kneeR', 'chest', 0.3, INF, 0.8], // thighs stay out of the ribs
  ['kneeL', 'hipR', 0.16, INF, 0.6], ['kneeR', 'hipL', 0.16, INF, 0.6],
  ['haL', 'chest', 0.2, INF, 0.7], ['haR', 'chest', 0.2, INF, 0.7], ['haL', 'pelvis', 0.2, INF, 0.7], ['haR', 'pelvis', 0.2, INF, 0.7],
  ['elL', 'chest', 0.17, INF, 0.7], ['elR', 'chest', 0.17, INF, 0.7], ['haL', 'head', 0.16, INF, 0.6], ['haR', 'head', 0.16, INF, 0.6],
  ['ankL', 'pelvis', 0.3, INF, 0.6], ['ankR', 'pelvis', 0.3, INF, 0.6],
];

const SUBSTEP = 1 / 180;
const ITERATIONS = 8;
const GRAVITY = 9.81;
const FRICTION = 24; // m/s^2 of deceleration for a particle dragging on the ground
const _hit = { nx: 0, nz: 0, depth: 0 };

export class Ragdoll {
  constructor() {
    this.p = new Float64Array(N * 3); // positions
    this.q = new Float64Array(N * 3); // previous positions (they carry the velocity: friction and bounces move them)
    this.o = new Float64Array(N * 3); // where each joint was before the last substep: for drawing between the two (drawn)
    this.r = new Float32Array(N);
    this.w = new Float32Array(N); // inverse mass
    JOINTS.forEach((n, i) => {
      this.r[i] = RADIUS[n];
      this.w[i] = 1 / MASS[n];
    });
    // constraints as flat arrays: a, b, min, max, stiffness
    this.cons = [];
    this.acc = 0;
    this.energy = 0;
    this.time = 0;
  }

  /**
   * @param getJoint (name, out{x,y,z}) -> world position of each joint
   * @param getVelocity (name, out{x,y,z}) -> initial world velocity of each joint
   */
  start(getJoint, getVelocity) {
    const t = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < N; i++) {
      getJoint(JOINTS[i], t);
      this.p[i * 3] = t.x;
      this.p[i * 3 + 1] = t.y;
      this.p[i * 3 + 2] = t.z;
      getVelocity(JOINTS[i], t);
      this.q[i * 3] = this.p[i * 3] - t.x * SUBSTEP;
      this.q[i * 3 + 1] = this.p[i * 3 + 1] - t.y * SUBSTEP;
      this.q[i * 3 + 2] = this.p[i * 3 + 2] - t.z * SUBSTEP;
    }
    this.o.set(this.p);
    this.cons.length = 0;
    for (const [a, b, k] of STICKS) {
      const d = this._dist(IDX[a], IDX[b]);
      this.cons.push(IDX[a], IDX[b], d, d, k);
    }
    for (const [a, b, min, max, k] of RANGES) {
      // never start in violation: widen the limit to the current pose if needed
      const d = this._dist(IDX[a], IDX[b]);
      this.cons.push(IDX[a], IDX[b], Math.min(min, d), Math.max(max, d), k);
    }
    this.acc = 0;
    this.time = 0;
  }

  _dist(i, j) {
    const p = this.p;
    return Math.hypot(p[i * 3] - p[j * 3], p[i * 3 + 1] - p[j * 3 + 1], p[i * 3 + 2] - p[j * 3 + 2]);
  }

  /** @param colliders objects with collide(x, z, radius, out) (trees, rocks) */
  step(dt, colliders) {
    this.acc += Math.min(dt, 0.05);
    while (this.acc >= SUBSTEP) {
      this.o.set(this.p);
      this._substep(colliders);
      this.acc -= SUBSTEP;
      this.time += SUBSTEP;
    }
  }

  _substep(colliders) {
    const p = this.p;
    const q = this.q;
    const h = SUBSTEP;
    // integrate
    for (let i = 0; i < N * 3; i += 3) {
      const vx = (p[i] - q[i]) * 0.9992;
      const vy = (p[i + 1] - q[i + 1]) * 0.9992;
      const vz = (p[i + 2] - q[i + 2]) * 0.9992;
      q[i] = p[i];
      q[i + 1] = p[i + 1];
      q[i + 2] = p[i + 2];
      p[i] += vx;
      p[i + 1] += vy - GRAVITY * h * h;
      p[i + 2] += vz;
    }
    // constraints
    const c = this.cons;
    const w = this.w;
    for (let it = 0; it < ITERATIONS; it++) {
      for (let k = 0; k < c.length; k += 5) {
        const a = c[k] * 3;
        const b = c[k + 1] * 3;
        const dx = p[b] - p[a];
        const dy = p[b + 1] - p[a + 1];
        const dz = p[b + 2] - p[a + 2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const target = d < c[k + 2] ? c[k + 2] : d > c[k + 3] ? c[k + 3] : d;
        if (target === d) continue;
        const wa = w[c[k]];
        const wb = w[c[k + 1]];
        const f = ((d - target) / d) * c[k + 4] / (wa + wb);
        p[a] += dx * f * wa;
        p[a + 1] += dy * f * wa;
        p[a + 2] += dz * f * wa;
        p[b] -= dx * f * wb;
        p[b + 1] -= dy * f * wb;
        p[b + 2] -= dz * f * wb;
      }
      if (it === ITERATIONS - 1 || it === 3) this._collide(colliders, it === ITERATIONS - 1);
    }
  }

  _collide(colliders, withFriction) {
    const p = this.p;
    const q = this.q;
    const h = SUBSTEP;
    let energy = 0;
    for (let i = 0; i < N; i++) {
      const k = i * 3;
      const rad = this.r[i];
      // trunks, boulders, logs
      if (colliders) {
        for (const col of colliders) {
          // (a sign's panel, too, at this joint's own height: land.js signPanelHit, from where it was a step before)
          const hit = col.collide(p[k], p[k + 2], rad, _hit) || (col.panel ? col.panel(p[k], p[k + 2], rad, p[k + 1] - rad, p[k + 1] + rad, _hit, q[k], q[k + 2]) : null);
          if (!hit) continue;
          p[k] += hit.nx * hit.depth;
          p[k + 2] += hit.nz * hit.depth;
          if (withFriction) {
            // kill the velocity into the obstacle, keep a little bounce
            const vn = (p[k] - q[k]) * hit.nx + (p[k + 2] - q[k + 2]) * hit.nz;
            if (vn < 0) {
              q[k] += hit.nx * vn * 1.15;
              q[k + 2] += hit.nz * vn * 1.15;
            }
          }
        }
      }
      // a long bridge's rails (land.js railCollide): every body's own, so a fall on the deck stays on it
      const rail = railCollide(p[k], p[k + 2], rad, _hit);
      if (rail) {
        p[k] += rail.nx * rail.depth;
        p[k + 2] += rail.nz * rail.depth;
        if (withFriction) {
          const vn = (p[k] - q[k]) * rail.nx + (p[k + 2] - q[k + 2]) * rail.nz;
          if (vn < 0) {
            q[k] += rail.nx * vn * 1.15;
            q[k + 2] += rail.nz * vn * 1.15;
          }
        }
      }
      // ground (on a bridge, its deck: the ground under the planks is the river bed)
      const floor = Math.max(groundHeight(p[k], p[k + 2]) + rutHeight(p[k], p[k + 2]), deckHeight(p[k], p[k + 2])) + rad; // (a long steep's ruts are in the riding surface, not the ground)
      if (p[k + 1] < floor) {
        p[k + 1] = floor;
        if (withFriction) {
          if (q[k + 1] > floor) q[k + 1] = floor + (q[k + 1] - floor) * 0.12; // nearly inelastic
          else q[k + 1] = floor;
          const vx = p[k] - q[k];
          const vz = p[k + 2] - q[k + 2];
          const sp = Math.hypot(vx, vz);
          if (sp > 1e-9) {
            const keep = Math.max(0, sp - FRICTION * h * h) / sp;
            q[k] = p[k] - vx * keep;
            q[k + 2] = p[k + 2] - vz * keep;
          }
        }
      }
      if (withFriction) {
        const vx = p[k] - q[k];
        const vy = p[k + 1] - q[k + 1];
        const vz = p[k + 2] - q[k + 2];
        energy += vx * vx + vy * vy + vz * vz;
      }
    }
    if (withFriction) this.energy = energy / (h * h * N); // mean squared speed
  }

  /** Where a joint is drawn: between its last two substeps by what is left over (drawview.js does the board's). A look only. */
  drawn(name, out) {
    const k = IDX[name] * 3;
    const f = Math.min(1, this.acc / SUBSTEP);
    const { o, p } = this;
    out.x = o[k] + (p[k] - o[k]) * f;
    out.y = o[k + 1] + (p[k + 1] - o[k + 1]) * f;
    out.z = o[k + 2] + (p[k + 2] - o[k + 2]) * f;
    return out;
  }

  get(name, out) {
    const k = IDX[name] * 3;
    out.x = this.p[k];
    out.y = this.p[k + 1];
    out.z = this.p[k + 2];
    return out;
  }
}
