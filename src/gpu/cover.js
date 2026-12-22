// The ground cover's materials (src/world/groundcover.js), in TSL. Done: the grass and flower cards. A function that returns
// null has not been ported: the game falls back to the material beside the call, which three converts without its patches.
import { DoubleSide } from 'three';
import { vec3, vec4, float, mix, int, uv, texture, attribute, varying, uniformArray } from 'three/tsl';
import { perMaterial } from './atmosphere.js';
import { LeafMaterial, place, origin, owShrink, owGroundWind, owPushLocal } from './foliage.js';
import { CLEAR_LIGHT } from '../styles.js';

/** Flat alpha-cut cards (far grass, wildflowers): tinted per instance, darker at the base. `tiles`: an atlas ({ value: [Vector4] }), aTile picks. */
export function cardMaterial(map, { alphaTest, sway, range, tiles = null }) {
  const mat = new LeafMaterial({ map, alphaTest, side: DoubleSide });
  mat.name = 'ow-card' + (tiles ? '-tiles' : '');
  mat.ow = { uRange: range };
  const up = uv().y;
  place(mat, (p0) => {
    const p = p0.mul(owShrink(perMaterial('uRange', 'float'), true)).toVar();
    const w = owGroundWind(origin, up.mul(up).mul(sway));
    p.addAssign(vec3(w.x, 0, w.y));
    p.addAssign(owPushLocal(p, up.mul(up))); // grass and flowers lie down under the board
    return p;
  });
  let at = uv();
  if (tiles) {
    const t = uniformArray(tiles.value, 'vec4').element(int(attribute('aTile', 'float').add(0.5)));
    at = varying(mix(t.xy, t.zw, uv()));
  }
  const photo = texture(map, at).onRenderUpdate(() => mat.map).toVar(); // (the flowers' atlas arrives later: addMeadowCards)
  const col = photo.rgb.mul(mix(0.5, 1, up.smoothstep(0, 0.6))).toVar();
  let out = col;
  if (tiles && CLEAR_LIGHT) {
    // a soft knee on the petals: whites come down most, dark leaves are untouched (groundcover.js PETAL_KNEE)
    const m = col.r.max(col.g).max(col.b).toVar();
    out = col.mul(m.greaterThan(0.42).select(m.sub(0.42).mul(0.33).add(0.42).div(m), float(1)));
  }
  mat.colorNode = vec4(out, photo.a);
  return mat;
}
/** The roots across the tread, in the oaks' bark; shrinks at the end of its range (not ranked). */
export const rootMaterial = (bark, range) => null;
/** A scanned prop: `plant` ferns and grass (sway, leaf light, ranked, darker at the root), else rocks, logs, stumps. Roughness is in the normal map's blue. */
export const propMaterial = ({ col, nrm }, range, plant) => null;
/** Vertex-coloured plants (toonCoverMaterial 'plant'): Clear Light's lupines. */
export const coverMaterial = (kind, range, sway) => null;
