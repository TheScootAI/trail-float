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

const RELOADED = 'tf-gpu-lost'; // sessionStorage: when the page last loaded again for a lost device

/** The ported pieces, by the name the world modules ask for (`if (kit.on) return kit.<name>(...)`). */
const ported = {
  ...terrain, ...trees, ...impostors, ...cover, ...water, ...trip, ...herds, ...landmarks, ...particles, ...rider, ...post,
  PMREMGenerator,
  skyMaterial,
  hidden,
  /** Once the Environment is built: its fog and its sun belong to every material. */
  scene(scene, env) {
    installFog(scene);
    env.sun.isOwSun = true;
  },
};

/** The WebGPU renderer, ready to draw, with the kit switched on; null for the classic one. */
export async function openGpu(canvas, params, quality) {
  const want = params.get('backend');
  if (want === 'classic') return null;
  // (antialias off, as the classic renderer: post.js draws the ride into its own multisampled target; on the canvas it would cost memory)
  const renderer = new WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, forceWebGL: want === 'fallback' });
  await renderer.init();
  Object.assign(kit, ported, { on: true });
  kit.backend = renderer.backend.isWebGPUBackend ? 'webgpu' : 'fallback';
  installLights(shadowPlan(quality));

  // what the game asks of a WebGLRenderer and this one spells otherwise
  renderer.capabilities = { getMaxAnisotropy: () => renderer.getMaxAnisotropy() };
  // a lost device (or context, on the fallback): start the page again, but never in a loop
  renderer.onDeviceLost = (info) => {
    console.error('graphics device lost:', info.message || info.reason || info);
    try {
      const last = +sessionStorage.getItem(RELOADED) || 0;
      if (Date.now() - last < 60000) return;
      sessionStorage.setItem(RELOADED, String(Date.now()));
    } catch {
      return; // (no storage to count in: stay down rather than loop)
    }
    location.reload();
  };
  return renderer;
}
