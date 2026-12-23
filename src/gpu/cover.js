// The ground cover's materials (src/world/groundcover.js), in TSL: grass and flower cards, scanned props, roots, lupines. A
// function that returns null: the game uses the material beside the call, which three converts without its patches.
import { DoubleSide, NormalRGPacking } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { Fn, sin, vertexIndex, vec2, vec3, vec4, float, dot, fwidth, mix, int, uv, texture, attribute, varying, uniformArray, normalMap, materialReference, positionGeometry, positionWorld, normalWorld, normalWorldGeometry, normalViewGeometry, cameraPosition, If } from 'three/tsl';
import { perMaterial, ownMap, owNoise } from './atmosphere.js';
import { LeafMaterial, place, origin, owShrink, owGroundWind, owPushLocal } from './foliage.js';
import { CLEAR_LIGHT, LOOK2 } from '../styles.js';
import { PLANT_CUT, CARD2, BURNT, ROOT_BARK, PETAL_GROW, CARD_ANISO } from '../world/groundcover.js';
import { TIME } from '../timeofday.js';

/** LOOK2: how open (x) and how burnt (y) it is where an instance stands, by its cell (groundcover.js SITE_VERTEX). */
const site = attribute('aSite', 'vec2');

/** What a cut-out's alpha is raised by in the smaller mips so thin parts stay (groundcover.js mipAlpha): `at` the photo's uv, `size` its texels across. */
const mipGrow = (at, size, grow, aniso) => {
  const a = at.dFdx().mul(size).toVar();
  const b = at.dFdy().mul(size).toVar();
  const p = dot(a, a).toVar();
  const q = dot(b, b).toVar();
  const mip = p.min(q).max(p.max(q).div(aniso * aniso)).max(1).log2().mul(0.5).toVar();
  return float(grow).mul(mip).mul(mip).add(1);
};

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
  let bare = photo.rgb;
  const cover = tiles && PETAL_GROW ? photo.a.mul(mipGrow(at, 1024, PETAL_GROW, CARD_ANISO)).toVar() : photo.a; // (the atlas is 1024 texels each way)
  let alpha = cover;
  let fade = null;
  if (LOOK2) {
    mat.owNoCanopy = site.x;
    fade = varying(origin.xz.distance(cameraPosition.xz).smoothstep(...CARD2.fade)).toVar();
    // (groundcover.js CARD2: a ragged foot, and the Valley plants' leaves as green as the grass)
    const u = varying(uv().x.add(float(vertexIndex.div(4)).mul(0.37)));
    alpha = up.lessThan(sin(u.mul(43)).mul(0.3).add(sin(u.mul(101).add(1)).mul(0.3)).add(0.55).mul(CARD2.foot).mul(fade.mul(CARD2.footFar).add(1))).select(float(0), cover);
    if (tiles) {
      const m = photo.r.max(photo.b).toVar();
      const leaf = photo.g.div(m.add(0.001)).smoothstep(0.86, 1).mul(m.max(photo.g).smoothstep(0.16, 0.3).oneMinus());
      bare = mix(mix(photo.rgb, vec3(...CARD2.leaf).mul(photo.g.min(0.1).add(0.032)), leaf), vec3(...CARD2.far[1]), leaf.mul(fade).mul(CARD2.blend));
    } else bare = mix(photo.rgb, vec3(...CARD2.far[0]), fade.mul(CARD2.blend));
  }
  const col = bare.mul(LOOK2 ? mix(mix(CARD2.root[tiles ? 1 : 0], 0.95, fade), 1, up.smoothstep(0, CARD2.full)) : mix(0.5, 1, up.smoothstep(0, 0.6))).toVar();
  let out = col;
  if (tiles && CLEAR_LIGHT) {
    // a soft knee on the petals: whites come down most, dark leaves are untouched (groundcover.js PETAL_KNEE)
    const m = col.r.max(col.g).max(col.b).toVar();
    out = col.mul(m.greaterThan(0.42).select(m.sub(0.42).mul(0.33).add(0.42).div(m), float(1)));
  }
  mat.colorNode = vec4(out, alpha);
  return mat;
}

// --- props, roots, lupines ---------------------------------------------------------------------------------------------------
const reach = perMaterial('uRange', 'float');
const shrunk = (ranked) => (p) => p.mul(owShrink(reach, ranked));
const unshrunk = (p) => p; // the shadow pass: WebGLRenderer's plain depth material never shrank a rock (and the camera there is the sun's)
/** How far up a plant this vertex is, 0 at the soil .. 1 from a third of a metre: how free it is in the wind and under the board. */
const free = positionGeometry.y.mul(3).clamp(0, 1);
const plantShape = (sway) => (p0) => {
  const p = shrunk(true)(p0).toVar();
  const w = owGroundWind(origin, free.mul(free).mul(sway));
  p.addAssign(vec3(w.x, 0, w.y));
  p.addAssign(owPushLocal(p, free));
  return p;
};
/** A scan's normals: x and y in red and green (z rebuilt), its roughness in the blue. */
const packedNormal = () => {
  const n = normalMap(ownMap('normalMap'));
  n.unpackNormalMode = NormalRGPacking;
  return n;
};
/** The shadow map is looked up a bias along the surface's own normal, as WebGLRenderer does; three's node goes along the normal map's. */
export const smoothBias = () => positionWorld.add(normalWorldGeometry.sub(normalWorld).mul(TIME.shadowNormalBias));

/** The roots across the tread, in the oaks' bark; shrinks at the end of its range (not ranked). */
export function rootMaterial(bark, uRange) {
  const mat = new MeshStandardNodeMaterial({ map: bark?.map || null, normalMap: bark?.normalMap || null, roughnessMap: bark?.roughnessMap || null, roughness: 1, metalness: 0, vertexColors: true, color: bark?.map ? 0xffffff : 0x6b5a45 });
  mat.name = 'ow-root';
  mat.ow = { uRange };
  mat.receivedShadowPositionNode = smoothBias();
  if (LOOK2 && bark?.map) {
    // (groundcover.js rootGeometry2: its own colours, the bark's light and dark; soil, uv.x under 0, is plain)
    const soil = uv().x.lessThan(0);
    mat.colorNode = vec4(vec3(soil.select(float(1), dot(ownMap().rgb, vec3(0.3333)).div(ROOT_BARK).mul(0.55).add(0.45).clamp(0.4, 1.5))), 1);
    mat.normalNode = soil.select(normalViewGeometry, normalMap(ownMap('normalMap')));
  }
  return place(mat, shrunk(false), unshrunk);
}

/** The cut-out of a scanned plant (LOOK2, groundcover.js CUT_GLSL): its photo's alpha, raised in the smaller mips so thin leaves stay. */
const cutOut = () => {
  const photo = ownMap().toVar();
  const alpha = photo.a.mul(mipGrow(uv(), 1024, perMaterial('uCutGrow', 'float'), 4)).toVar(); // (every prop photo is 1024 across: tools/build_props.mjs)
  // (read when built: groundcover.js turns alphaToCoverage on after the material is made)
  return { photo, alpha: Fn((builder) => (builder.material.alphaToCoverage ? alpha.add(fwidth(alpha).mul(0.5)) : alpha))() };
};

/** A stone, log or stump in a burn (groundcover.js BURNT_GLSL): soot up its sides, ash on what faces up. */
const burnt = (photo) => Fn(() => {
  const col = vec3(photo).toVar();
  If(site.y.greaterThan(0), () => {
    const light = dot(col, vec3(0.3333)).toVar();
    const up = varying(normalWorldGeometry.y).toVar();
    const soot = owNoise(positionWorld.xz.mul(1.3).add(positionWorld.y.mul(vec2(0.9, 1.7)))).mul(0.7).add(owNoise(positionWorld.xz.mul(5.1).add(positionWorld.y.mul(3.7))).mul(0.3)).sub(up.mul(0.12)).smoothstep(0.32, 0.68);
    const bare = mix(vec3(...BURNT.stone[0]), vec3(...BURNT.stone[1]), soot).mul(light);
    col.assign(mix(col, mix(bare, vec3(...BURNT.ash).mul(light.mul(5).add(0.45)), up.smoothstep(0.5, 0.95).mul(BURNT.lie)), site.y));
  });
  return col;
})();

/**
 * A scanned prop: `plant` ferns and grass (sway, leaf light, ranked, darker at the root), else rocks, logs, stumps.
 * `cut` ({ value }): the photo has the plant's cut-out in its alpha (LOOK2), else alpha is 1.
 * The caller sets `color` afterwards (ALBEDO_LIFT): everything that differs between props is read from the drawn material.
 */
export function propMaterial({ col, nrm, cut = null }, uRange, plant) {
  const maps = { map: col, normalMap: nrm, ...(cut ? { alphaTest: PLANT_CUT } : {}) };
  const mat = plant ? new LeafMaterial({ ...maps, side: DoubleSide }) : new MeshStandardNodeMaterial({ ...maps, roughness: 1, metalness: 0 });
  mat.name = plant ? 'ow-prop-plant' + (cut ? '-cut' : '') : 'ow-prop-solid';
  mat.ow = { uRange, uCutGrow: cut };
  mat.normalNode = packedNormal(); // (a plant's too: with a normal map the GLSL's fronds do turn their normals on back faces)
  mat.receivedShadowPositionNode = smoothBias();
  const leaf = cut ? cutOut() : null;
  let photo = (leaf ? leaf.photo : ownMap()).rgb.mul(materialReference('color', 'color'));
  if (plant) {
    place(mat, plantShape(0.5));
    // Clear Light: darker where the fronds crowd at the root, so it sits in the ground
    if (CLEAR_LIGHT) photo = photo.mul(mix(0.58, 1, varying(positionGeometry.y).smoothstep(0, 0.3)));
  } else {
    place(mat, shrunk(false), unshrunk);
    mat.roughnessNode = ownMap('normalMap').b;
    if (LOOK2) photo = burnt(photo);
  }
  if (LOOK2) mat.owNoCanopy = site.x;
  mat.colorNode = vec4(photo, leaf ? leaf.alpha : 1);
  mat.customProgramCacheKey = () => mat.name;
  return mat;
}

/** Vertex-coloured plants (toonCoverMaterial 'plant'): Clear Light's lupines. Its other kinds are other styles': not ported. */
export function coverMaterial(kind, uRange, sway) {
  if (kind !== 'plant') return null;
  const mat = new LeafMaterial({ vertexColors: true, side: DoubleSide });
  mat.name = 'ow-cover-plant';
  mat.ow = { uRange };
  if (LOOK2) mat.owNoCanopy = site.x; // (a lupine in the open keeps its colour past the real shadows: groundcover.js)
  return place(mat, plantShape(sway));
}
