// Animals and people posed by a bone texture (src/world/wildlife.js, src/world/traffic.js skinned()). NOT PORTED: hidden (without
// their bones every part would lie in a heap). docs/features/webgpu-port.md, package "herds".
import { hidden } from './standin.js';

/** `bones` { value: DataTexture }, `glow` the unlit share of the own colour, `palette` the texel the clothes' colours start at. */
export const herdMaterial = (bones, { depth, glow, palette }) => hidden('ow-herd');
