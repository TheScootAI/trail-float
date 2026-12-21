// The FPS readout's numbers, from the RAW requestAnimationFrame timestamps (the owner: "The fos always says 30 when i turn it
// on in the game.  And it is not true"). Not the clamped, scaled game dt: frames per real second, the worst frame in the
// window, and whether the browser itself is pacing frames (a steady ~33 ms is a 30 Hz cap: iOS Low Power Mode, some browsers).
// Pure: no DOM, no three.js (tests/fpsmeter.test.mjs).

export const FPS_WINDOW_MS = 500;
const CAP_JITTER_MS = 4; // intervals this close to each other and to 33 ms: a 30 Hz pace
const GAP_MS = 1000; // a gap this long is a hidden tab or a stall, not a frame time: it restarts the window

export class FpsMeter {
  constructor() {
    this.reset();
  }

  reset() {
    this.last = -1; // the previous callback's timestamp
    this.start = -1; // the window's first timestamp
    this.n = 0; // intervals counted in the window
    this.worst = 0;
    this.min = Infinity;
    this.callbacks = 0;
    this.drawn = 0;
    this.text = ''; // the last finished window's head: "58 fps (worst 31 ms)"
  }

  /** One rAF callback at `t` ms (the callback's own timestamp); `drawn` false when it did not render. Returns true when `text` was just refreshed. */
  frame(t, drawn = true) {
    if (!(t >= 0)) return false;
    if (this.last < 0 || t - this.last > GAP_MS || t < this.last) {
      this.last = t;
      this.start = t;
      this.n = 0;
      this.worst = 0;
      this.min = Infinity;
      this.callbacks = 0;
      this.drawn = 0;
      return false;
    }
    const gap = t - this.last;
    this.last = t;
    this.n++;
    this.callbacks++;
    if (drawn) this.drawn++;
    if (gap > this.worst) this.worst = gap;
    if (gap < this.min) this.min = gap;
    const span = t - this.start;
    if (span < FPS_WINDOW_MS) return false;
    const fps = Math.round((this.n * 1000) / span);
    // a steady ~33 ms with no frame faster than ~29 ms and none slower than ~38: the browser paces at 30 Hz
    const capped = this.min > 29 && this.worst < 38 && Math.abs(span / this.n - 33.3) < CAP_JITTER_MS;
    let s = `${fps} fps (worst ${Math.round(this.worst)} ms)`;
    if (capped) s += ' 30 Hz pace';
    if (this.drawn !== this.callbacks) s += ` ${this.callbacks} cb/${this.drawn} drawn`;
    this.text = s;
    this.start = t;
    this.n = 0;
    this.worst = 0;
    this.min = Infinity;
    this.callbacks = 0;
    this.drawn = 0;
    return true;
  }
}

// CPU time per frame, next to the FPS (docs/features/webgpu-proto.md "How to read it"): is a slow ride the CPU or the GPU?
// main.js frame() times, with performance.now() and only while the readout is on, the JavaScript of one rAF callback in three
// parts: `world` (present()'s per-frame world updates: terrain, forest, ground cover, water ... env: culling, LOD, instance
// buffers), `game` (the rest of the update: input, the simulation tick, the HUD, sound) and `draw` (render(): three.js walking
// the scene and issuing the WebGL calls). Means over the same half second as the FPS. The frame interval is the mean rAF gap.
// The verdict (cpuVerdict): CPU near the interval, or over a 60 Hz frame's whole budget, the JavaScript is the limit; far
// below both while the fps is low, the GPU (or the browser's own work outside our callback). Pure: no DOM, no three.js
// (tests/hud.test.mjs).
export const CPU_BOUND = 0.75; // CPU ms over this share of the frame interval: the JavaScript is the limit
export const SMOOTH_FPS = 55; // at or over this the ride is smooth: no verdict
export const BUDGET_MS = 1000 / 60; // a 60 Hz frame: CPU over it can never make 60, whatever the GPU (Safari then snaps to 30)
export const MIXED = 0.6; // CPU over this share of BUDGET_MS (10 ms) but under the rest: both are heavy

/** The verdict for `cpu` ms of JavaScript a frame at `interval` ms between frames; `capped`: the browser paces at 30 Hz. */
export function cpuVerdict(cpu, interval, capped = false) {
  if (1000 / interval >= SMOOTH_FPS) return 'smooth';
  if (cpu >= BUDGET_MS || cpu >= CPU_BOUND * interval) return 'CPU-bound';
  if (capped) return '30 Hz cap'; // (iOS Low Power Mode, some browsers: the frame rate says nothing about the work)
  if (cpu >= MIXED * BUDGET_MS) return 'CPU and GPU';
  return 'GPU-bound';
}

export class CpuMeter {
  constructor() {
    this.reset();
  }

  reset() {
    this.start = -1; // the window's first rAF timestamp
    this.last = -1;
    this._clear();
    this.text = ''; // "CPU 9.1 of 41.7 ms: GPU-bound" then "world 3.2 game 2.0 draw 3.9"
  }

  _clear() {
    this.n = this.world = this.game = this.draw = 0;
    this.min = Infinity;
    this.worst = 0;
  }

  /** One rAF callback at `t` ms: `world`, `game`, `draw` its JavaScript ms. Returns true when `text` was just refreshed. */
  frame(t, world, game, draw) {
    if (!(t >= 0)) return false;
    if (this.start < 0 || t - this.last > 1000 || t < this.last) {
      // (the first frame, or after a gap: a hidden tab, a stall; as FpsMeter)
      this.start = this.last = t;
      this._clear();
      return false;
    }
    const gap = t - this.last;
    this.last = t;
    this.n++;
    this.world += world;
    this.game += game;
    this.draw += draw;
    this.min = Math.min(this.min, gap);
    this.worst = Math.max(this.worst, gap);
    const span = t - this.start;
    if (span < FPS_WINDOW_MS) return false;
    const f = (x) => (x / this.n).toFixed(1);
    const cpu = (this.world + this.game + this.draw) / this.n;
    const interval = span / this.n;
    // (the same 30 Hz pace test as FpsMeter's)
    const capped = this.min > 29 && this.worst < 38 && Math.abs(interval - 33.3) < CAP_JITTER_MS;
    // (two short lines: the readout sits beside the speed digits on a phone held sideways, 844 px wide)
    this.text = `CPU ${cpu.toFixed(1)} of ${interval.toFixed(1)} ms: ${cpuVerdict(cpu, interval, capped)}\nworld ${f(this.world)} game ${f(this.game)} draw ${f(this.draw)}`;
    this.start = t;
    this._clear();
    return true;
  }
}
