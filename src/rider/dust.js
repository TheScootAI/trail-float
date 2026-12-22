// Dust kicked up by the tyre: a small pool of soft point sprites that puff out behind
// the contact patch when accelerating, carving, landing or ploughing through duff.

import { PAPER_STYLE } from '../timeofday.js';
import * as THREE from 'three';
import { kit } from '../gpu/kit.js';
import { KIT } from '../styles.js';

const MAX = 90;
// The tail dragging down a steep face (physics.js "Tail drag"): a spray of pale dust and grit flung up behind the
// trailing end, TAIL_PUFFS a second at a full scrape (more the faster), a share of them bright flecks.
const TAIL_PUFFS = 26;
const TAIL_PER_MS = 5; // more a second per m/s
const TAIL_FLECK = 0.3; // share of them that are bright grit flecks
const TAIL_AT = 0.41; // m behind the axle along the way of travel: the bumper (physics.js TAIL_TOUCH's)

function puffTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  if (KIT === 'pixar') {
    // the Pixar style: a round cartoon puff with a clean edge, not a soft haze
    grad.addColorStop(0, 'rgba(255,255,255,0.9)');
    grad.addColorStop(0.62, 'rgba(255,255,255,0.8)');
    grad.addColorStop(0.74, 'rgba(255,255,255,0.0)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
  } else {
    grad.addColorStop(0, 'rgba(255,255,255,0.9)');
    grad.addColorStop(0.4, 'rgba(255,255,255,0.35)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class Dust {
  constructor(scene) {
    this.pos = new Float32Array(MAX * 3);
    this.col = new Float32Array(MAX * 4);
    this.vel = new Float32Array(MAX * 3);
    this.life = new Float32Array(MAX);
    this.maxLife = new Float32Array(MAX).fill(1);
    this.next = 0;
    this.emit = 0;
    this.tailEmit = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4));
    const mat = new THREE.PointsMaterial({ size: KIT === 'pixar' ? 0.5 : PAPER_STYLE ? 0.16 : 0.42, map: PAPER_STYLE ? null : puffTexture(), vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true }); // (the low-poly style: small hard-edged flecks of paper, no soft puff)
    this.points = kit.on ? kit.dust(geo, mat) : new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }

  spawn(x, y, z, vx, vy, vz, tone) {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.life[i] = this.maxLife[i] = 0.5 + Math.random() * 0.6;
    this.col[i * 4] = (KIT === 'pixar' ? 0.8 : 0.5) * tone;
    this.col[i * 4 + 1] = (KIT === 'pixar' ? 0.62 : 0.42) * tone;
    this.col[i * 4 + 2] = (KIT === 'pixar' ? 0.4 : 0.3) * tone;
  }

  /** @param at where the board is drawn (drawview.js): the puffs start there; how many is the sim's */
  update(sim, dt, at = sim) {
    const speed = Math.abs(sim.v);
    if (sim.grounded && !sim.crashed && speed > 1.5) {
      const effort = Math.abs(sim.accel) * 0.5 + Math.abs(sim.latAccel) * 0.6 + (1 - sim.onTrail) * 4 + sim.landing * 30;
      this.emit += dt * Math.min(60, effort * speed * 0.6);
      const sn = Math.sin(sim.yaw);
      const cs = Math.cos(sim.yaw);
      const dir = Math.sign(sim.v);
      while (this.emit >= 1) {
        this.emit -= 1;
        const side = (Math.random() - 0.5) * 0.18;
        this.spawn(
          at.x - sn * 0.12 * dir + cs * side,
          at.y + 0.04,
          at.z - cs * 0.12 * dir - sn * side,
          -sn * dir * speed * 0.12 + (Math.random() - 0.5) * 0.6 - cs * sim.latAccel * 0.05,
          0.35 + Math.random() * 0.5,
          -cs * dir * speed * 0.12 + (Math.random() - 0.5) * 0.6 + sn * sim.latAccel * 0.05,
          0.75 + Math.random() * 0.5,
        );
      }
    }
    const sc = sim.tailScrape || 0;
    if (sc > 0 && sim.grounded && !sim.crashed && speed > 0.3) {
      this.tailEmit += dt * sc * (TAIL_PUFFS + TAIL_PER_MS * speed);
      const sw = sim.travelSign || 1;
      const sn = Math.sin(sim.yaw) * sw;
      const cs = Math.cos(sim.yaw) * sw;
      while (this.tailEmit >= 1) {
        this.tailEmit -= 1;
        const side = (Math.random() - 0.5) * 0.22;
        const fleck = Math.random() < TAIL_FLECK;
        this.spawn(
          at.x - sn * TAIL_AT + cs * side,
          at.y + 0.02,
          at.z - cs * TAIL_AT - sn * side,
          -sn * (0.6 + speed * 0.25) + (Math.random() - 0.5) * 0.9,
          (fleck ? 0.9 : 0.4) + Math.random() * 0.7,
          -cs * (0.6 + speed * 0.25) + (Math.random() - 0.5) * 0.9,
          fleck ? 2.1 + Math.random() * 0.4 : 1.15 + Math.random() * 0.35,
        );
      }
    } else this.tailEmit = 0;
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) {
        this.col[i * 4 + 3] = 0;
        continue;
      }
      this.life[i] -= dt;
      const k = Math.max(0, this.life[i] / this.maxLife[i]);
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const drag = Math.exp(-2.5 * dt);
      this.vel[i * 3] *= drag;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * drag + 0.15 * dt;
      this.vel[i * 3 + 2] *= drag;
      this.col[i * 4 + 3] = 0.34 * k * Math.min(1, (1 - k) * 6);
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}
