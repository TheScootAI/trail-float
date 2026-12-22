// The mushroom field and the trip's paper world (src/world/mushrooms.js, trees.js makePaperMaterial, groundcover.js
// paperCoverMaterial, env.js tripSky). NOT PORTED: the mushrooms are drawn without their own shader, the trip's paper kit is
// never built (main.js tripKit asks for `trip`). docs/features/webgpu-port.md, package "trip".
import { hidden, hiddenPoints } from './standin.js';

export const trip = false; // true: main.js builds the kit before a trip
export const mushroomMaterial = (range, { flat }) => null;
export const paperTreeMaterial = (uniforms, leaf, flat) => null;
export const paperCoverMaterial = (range, { plant, mode, sway }) => null;
/** `T`: the low-poly's own time of day; .uniforms.uMix.value is the share (env.js tripLook). */
export const tripSkyMaterial = (T) => Object.assign(hidden('ow-trip-sky'), { uniforms: { uMix: { value: 0 } } });
/** `geo`: position (drift x, pace, drift z), aPhase, aSrc (the cap each leaves from); `strength` { value 0..1 }. */
export const spores = (geo, strength, look) => hiddenPoints(geo);
