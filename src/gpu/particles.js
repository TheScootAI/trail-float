// Dust off the tyre and motes in the low sun (src/rider/dust.js, src/world/env.js MOTE_VERT, MOTE_FRAG), in TSL, and what
// every small soft sprite of the port is made of: a WebGPU point is one pixel, so each is a square of its own (quads), as
// wide in pixels as the classic's gl_PointSize (atPoint). docs/features/webgpu-port.md.
import { InstancedBufferGeometry, InstancedBufferAttribute, BufferAttribute, Mesh, AdditiveBlending, Vector2 } from 'three';
import { NodeMaterial } from 'three/webgpu';
import { Fn, vec3, vec4, uniform, renderGroup, attribute, varyingProperty, texture, dot, sin, viewportSize, modelViewMatrix, cameraProjectionMatrix, cameraViewMatrix, cameraPosition } from 'three/tsl';
import { SUN, live, owCanopyShade } from './atmosphere.js';
import { COLORS, shared } from '../world/env.js';

/**
 * A square for every point of `geo`, whose attributes are now read once a square: `position` is its middle, so the fog and
 * positionWorld are the middle's, as a point's were. The arrays are the caller's own: write into them and set needsUpdate
 * on the returned object's attributes, as on the points'. `mat` places the corners in its vertexNode, with atPoint.
 */
export function quads(geo, mat) {
  const g = new InstancedBufferGeometry();
  for (const [name, a] of Object.entries(geo.attributes)) g.setAttribute(name, new InstancedBufferAttribute(a.array, a.itemSize));
  g.setAttribute('corner', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  g.instanceCount = geo.attributes.position.count;
  g.boundingSphere = geo.boundingSphere;
  return new Mesh(g, mat);
}
/** Where on its square a pixel is: 0..1 across and up (gl_PointCoord counts down; upright here, as a texture is). */
export const onPoint = attribute('corner', 'vec2');
/** vertexNode: a square `px` pixels wide about a point given in view space, at that point's depth. */
export function atPoint(view, px) {
  const clip = cameraProjectionMatrix.mul(vec4(view, 1)).toVar();
  return vec4(clip.xy.add(onPoint.sub(0.5).mul(px).mul(2).div(viewportSize).mul(clip.w)), clip.zw);
}
/** The point itself, in view space. */
export const pointView = modelViewMatrix.mul(vec4(attribute('position', 'vec3'), 1)).xyz;

const _size = new Vector2();
/** `geo`: position and color (rgba), both rewritten each frame. `mat`: the classic PointsMaterial, for its size and its map. */
export function dust(geo, mat) {
  // (PointsMaterial's own size: metres times half the picture's height, with nothing in it for the lens)
  const size = uniform(0).setGroup(renderGroup).onRenderUpdate(({ renderer }) => mat.size * renderer.getPixelRatio() * renderer.getSize(_size).y * 0.5);
  const m = new NodeMaterial();
  m.name = 'ow-dust';
  m.transparent = true;
  m.depthWrite = false;
  m.vertexNode = Fn(() => atPoint(pointView, size.div(pointView.z.negate())))();
  const tint = attribute('color', 'vec4');
  m.fragmentNode = mat.map ? texture(mat.map, onPoint).mul(tint) : tint;
  return quads(geo, m);
}

/** `geo`: aSeed; `scale` { value: px a metre at 1 m }; `box` the metres it wraps in round the eye. */
export function motes(geo, scale, box) {
  const m = new NodeMaterial();
  m.name = 'ow-motes';
  m.transparent = true;
  m.blending = AdditiveBlending;
  m.depthWrite = false;
  m.fog = false;
  const lit = varyingProperty('float', 'owMoteLit');
  m.vertexNode = Fn(() => {
    const seed = attribute('aSeed', 'vec3');
    const time = live(shared.uTime);
    const size = vec3(...box);
    const drift = vec3(0.11, sin(time.mul(0.3).add(seed.x.mul(40))).mul(0.05).sub(0.02), 0.07).mul(time).add(sin(time.mul(seed.yzx.add(0.2)).add(seed.mul(50))).mul(0.25));
    const eye = cameraPosition.add(vec3(0, 1.5, 0)).toVar();
    const p = seed.add(drift.sub(eye).div(size)).fract().sub(0.5).mul(size).add(eye).toVar();
    const view = cameraViewMatrix.mul(vec4(p, 1)).xyz.toVar();
    const d = view.z.negate().toVar();
    const toSun = dot(p.sub(cameraPosition).normalize(), SUN).max(0).toVar();
    const seen = d.smoothstep(1.5, 3.5).mul(d.smoothstep(9, 13).oneMinus());
    const twinkle = sin(time.mul(seed.z.mul(2).add(1)).add(seed.x.mul(90))).mul(0.5).add(0.5);
    lit.assign(owCanopyShade(p).mul(toSun.mul(toSun).mul(toSun).mul(0.88).add(0.12)).mul(seen).mul(twinkle));
    const px = live(scale).mul(seed.y.add(0.6)).div(d).clamp(1.5, 6);
    return atPoint(view, lit.greaterThan(0.01).select(px, 0));
  })();
  const sun = vec3(COLORS.sun.r, COLORS.sun.g, COLORS.sun.b);
  m.fragmentNode = vec4(sun.mul(lit.mul(onPoint.sub(0.5).length().smoothstep(0.1, 0.5).oneMinus()).mul(3)), 1);
  return quads(geo, m);
}
