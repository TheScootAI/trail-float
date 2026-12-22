// Masts and turbines seen from kilometres off (src/world/landmarks.js patchFarFog, LIGHT_VERT). NOT PORTED: they stand in the
// ordinary haze, their warning lights hidden. docs/features/webgpu-port.md, package "sprites".
import { hidden, hiddenPoints } from './standin.js';

/** The steel and the wires: they outlast the haze high up. `far` the density of the thin haze there. */
export const farFog = (mat, far) => mat;
/** `density`: how fast a light dims with distance. landmarks.js writes uScale (px a metre at 1 m) and uMinPx. */
export const landmarkLightMaterial = (density) => Object.assign(hidden('ow-landmark-light'), { uniforms: { uScale: { value: 400 }, uMinPx: { value: 3 } } });
/** `geo`: position, aBlink (period, phase, share lit), aSize. */
export const sprites = (geo, mat) => hiddenPoints(geo);
