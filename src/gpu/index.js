// The WebGPU renderer and everything that hangs off it (docs/features/webgpu-port.md). Imported by main.js only.
//   ?backend=webgpu    (default) three's WebGPURenderer, on WebGPU; three falls back to WebGL 2 where there is none
//   ?backend=fallback  the same renderer and materials, on its WebGL 2 backend
//   ?backend=classic   the WebGL renderer and the GLSL materials the game had before (the picture to match)
import { WebGPURenderer, PMREMGenerator } from 'three/webgpu';
import { kit } from './kit.js';
import { installFog } from './atmosphere.js';
import { installLights } from './lights.js';
import { hidden } from './standin.js';
import { skyMaterial } from './sky.js';
import { ringMaterial } from './ring.js';
import * as terrain from './terrain.js';
import * as trees from './trees.js';
import * as impostors from './impostors.js';
import * as cover from './cover.js';
import * as water from './water.js';
import * as trip from './trip.js';
import * as herds from './herds.js';
import * as landmarks from './landmarks.js';
import * as particles from './particles.js';
import * as rider from './rider.js';
import * as post from './post.js';
import { shadowPlan } from '../world/env.js';
import { installDevice, lostPlan } from '../memwins.js';

const LOST = 'tf-gpu-lost'; // sessionStorage: the last lost device, { at, n } (memwins.js lostPlan)
const lastLost = () => {
  try {
    return JSON.parse(sessionStorage.getItem(LOST));
  } catch {
    return null;
  }
};

/** The ported pieces, by the name the world modules ask for (`if (kit.on) return kit.<name>(...)`). */
const ported = {
  ...terrain, ...trees, ...impostors, ...cover, ...water, ...trip, ...herds, ...landmarks, ...particles, ...rider, ...post,
  PMREMGenerator,
  skyMaterial,
  ringMaterial,
  hidden,
  /** Once the Environment is built: its fog and its sun belong to every material. */
  scene(scene, env) {
    installFog(scene);
    env.sun.isOwSun = true;
  },
};

/**
 * The WebGPU renderer, ready to draw, with the kit switched on; null for the classic one. `onLost(plan)`: its device is gone and
 * nothing is drawn any more; plan 'again' or 'fallback': the page is loaded again when it returns, 'stop': it is not.
 */
export async function openGpu(canvas, params, quality, onLost = () => {}) {
  const before = lastLost();
  const want = params.get('backend') || (before && before.next && lostPlan(before, Date.now()).n > 1 ? before.next : null); // (lost twice in a minute: WebGL 2 this time)
  if (want === 'classic') return null;
  // (antialias off, as the classic renderer: post.js draws the ride into its own multisampled target; on the canvas it would cost memory)
  const renderer = new WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, forceWebGL: want === 'fallback' });
  await renderer.init();
  Object.assign(kit, ported, { on: true });
  kit.backend = renderer.backend.isWebGPUBackend ? 'webgpu' : 'fallback';
  installLights(shadowPlan(quality));

  // what the game asks of a WebGLRenderer and this one spells otherwise
  renderer.capabilities = { getMaxAnisotropy: () => renderer.getMaxAnisotropy() };
  installDevice(renderer);
  // a lost device (or context, on the fallback): three stops drawing, the page starts again (never in a loop: memwins.js lostPlan)
  const stop = renderer.onDeviceLost;
  renderer.onDeviceLost = (info) => {
    stop.call(renderer, info);
    const { n, do: plan } = lostPlan(lastLost(), Date.now());
    let kept = false;
    try {
      sessionStorage.setItem(LOST, JSON.stringify({ at: Date.now(), n, next: plan === 'fallback' ? 'fallback' : null }));
      kept = true;
    } catch {
      /* no storage to count in: stay down rather than loop */
    }
    const go = kept ? plan : 'stop';
    onLost(go);
    if (go !== 'stop') location.reload();
  };
  return renderer;
}
