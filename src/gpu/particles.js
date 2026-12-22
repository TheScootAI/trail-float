// Dust off the tyre and motes in the low sun (src/rider/dust.js, src/world/env.js MOTE_VERT). NOT PORTED: hidden.
// docs/features/webgpu-port.md, package "sprites".
import { hiddenPoints } from './standin.js';

/** `geo`: position and color (rgba), both rewritten each frame through the returned object's geometry.attributes. */
export const dust = (geo, mat) => hiddenPoints(geo);
/** `geo`: aSeed; `scale` { value: px a metre at 1 m }; `box` the metres it wraps in round the eye. */
export const motes = (geo, scale, box) => hiddenPoints(geo);
