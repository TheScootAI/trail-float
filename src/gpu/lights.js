// The sun and the sky fill for every lit material, ported or converted (docs/features/webgpu-port.md): what
// installShaderPatches (src/world/env.js) does to three's light chunks. Registered on the light classes, so three uses
// them wherever the scene has a DirectionalLight or a HemisphereLight.
//
// A material can say more about itself by plain properties, most of them nodes, read here (all optional):
//   owNoCanopy  0..1: no canopy dapple past the real shadows (a vista's open valley)
//   owOpen      0..1: how open the ground is (the dapple at a low sun)
//   owGround    0..1: ground, which takes more of a grazing sun (sunset)
//   owOneTap    true: one shadow-map tap instead of five (leaves and grass: nobody can tell)
//   owRim       0..1: how much back-light edge it gets at a low sun (default 1)
import { DirectionalLight, HemisphereLight, SpotLight, Vector3 } from 'three';
import { DirectionalLightNode, HemisphereLightNode, IrradianceNode, SpotLightNode, MeshLambertNodeMaterial, MeshPhongNodeMaterial } from 'three/webgpu';
import { Fn, If, float, vec3, mix, texture, uniform, renderGroup, positionWorld, positionViewDirection, cameraPosition, normalView, normalWorld, diffuseColor, pmremTexture, materialEnvIntensity } from 'three/tsl';
import { live, owCanopyShade } from './atmosphere.js';
import { shared, sunDir } from '../world/env.js';
import { TIME, BEAM } from '../timeofday.js';

export const fade = { from: uniform(1).setGroup(renderGroup), to: uniform(2).setGroup(renderGroup) }; // m from the camera: real shadows hand over to the dapple (env.js shadowPlan)
let box = null; // ... or where the shadow box ends, whichever comes first (env.js SHADOW_EDGE): { half, edge }, or null (?shadefar=0)
// the box's two sides as the sun sees them: level, across the sun; and square to that and to the sun (as three aims the shadow camera)
const ACROSS = new Vector3(0, 1, 0).cross(sunDir).normalize();
const ALONG = new Vector3().crossVectors(sunDir, ACROSS);

const oneTap = Fn(({ depthTexture, shadowCoord }) => texture(depthTexture, shadowCoord.xy).compare(shadowCoord.z));

class SunLightNode extends DirectionalLightNode {
  static get type() {
    return 'OwSunLightNode';
  }
  setupDirect(builder) {
    const data = super.setupDirect(builder);
    const { material, object } = builder;
    let light = this.baseColorNode || this.colorNode;
    // (the Workshop's lights are not the ride's: only a light that casts, on something that receives, is shaded)
    if (this.light.castShadow && object.receiveShadow && this.shadowNode && this.light.isOwSun) {
      const real = material.owOneTap ? this.shadowNode.context({ shadowFilter: oneTap }) : this.shadowNode;
      const shade = Fn(() => {
        const past = positionWorld.distance(cameraPosition).smoothstep(fade.from, fade.to).toVar();
        if (box) {
          const off = positionWorld.sub(live(shared.uShadeBox)).toVar();
          past.assign(past.max(off.dot(vec3(...ACROSS)).abs().max(off.dot(vec3(...ALONG)).abs()).div(box.half).smoothstep(...box.edge)));
        }
        const s = float(1).toVar();
        If(past.lessThan(1), () => {
          s.assign(real);
        });
        If(past.greaterThan(0), () => {
          let far = owCanopyShade(positionWorld, material.owOpen);
          if (material.owNoCanopy) far = mix(far, 1, material.owNoCanopy);
          s.assign(mix(s, far, past));
        });
        return s;
      })();
      light = light.mul(shade).toVar();
    } else light = data.lightColor;
    if (this.light.isOwSun) {
      const dir = data.lightDirection;
      if (TIME.groundLift > 0 && material.owGround) {
        const nl = normalView.dot(dir).toVar();
        light = light.mul(nl.smoothstep(0, 0.08).mul(nl.mul(-5).exp()).mul(TIME.groundLift).mul(material.owGround).add(1)).toVar();
      }
      // (unlit materials run this too on this renderer; classic gives the edge to lit ones only)
      if (TIME.rim > 0 && material.owRim !== 0 && !material.isMeshBasicMaterial && !material.isMeshBasicNodeMaterial) {
        const edge = normalView.dot(positionViewDirection).saturate().oneMinus();
        const toSun = positionViewDirection.negate().dot(dir).mul(0.6).add(0.4).saturate();
        const rim = edge.pow(3).mul(toSun.mul(toSun)).mul(TIME.rim / Math.PI).mul(material.owRim ?? 1);
        builder.context.reflectedLight.directDiffuse.addAssign(light.mul(diffuseColor.rgb.mul(0.6).add(0.4)).mul(rim));
      }
    }
    return { ...data, lightColor: light };
  }
}

/** The board's headlight (docs/features/headlight.md "Friends keep their colour"): rider/board.js beamGLSL in TSL. A soft cone and
 * two ceilings (timeofday.js BEAM). The Workshop's lamp is left as three has it. */
class BeamLightNode extends SpotLightNode {
  static get type() {
    return 'OwBeamLightNode';
  }
  getSpotAttenuation(builder, angleCosine) {
    const cone = super.getSpotAttenuation(builder, angleCosine);
    return this.light.isOwBeam ? cone.mul(cone) : cone;
  }
  setupDirect(builder) {
    const data = super.setupDirect(builder);
    if (!this.light.isOwBeam) return data;
    const face = normalView.dot(data.lightDirection);
    const facing = (builder.material.owRim === 0 && !builder.material.owGround ? face.mul(0.75).add(0.25) : face).saturate(); // (foliage takes light from the side too)
    const dist = this.getLightVector(builder).length().toVar();
    const near = dist.smoothstep(BEAM.near[0], BEAM.near[1]);
    const away = dist.smoothstep(BEAM.far[0], BEAM.far[1]).toVar();
    const light = data.lightColor.mul(near).toVar();
    const into = light.mul(facing).toVar();
    const top = (c) => c.r.max(c.g).max(c.b);
    const ease = (x) => x.mul(x).add(1).inverseSqrt();
    const k = ease(top(into).div(mix(...BEAM.most, away)).toVar()).toVar();
    const cap = builder.material.owGround ? float(BEAM.ground) : mix(...BEAM.cap, away);
    const out = diffuseColor.rgb.mul(into).mul(k.div(cap.mul(Math.PI))).toVar();
    return { ...data, lightColor: light.mul(k).mul(ease(top(out).toVar())).toVar() };
  }
}

/** Fill light from above and below, as diffuse only: r188's own node also reflects it as a gloss (docs/threejs.md). */
class SkyLightNode extends HemisphereLightNode {
  static get type() {
    return 'OwSkyLightNode';
  }
  setup(builder) {
    const up = normalWorld.dot(this.lightDirectionNode).mul(0.5).add(0.5);
    builder.context.irradiance.addAssign(mix(this.groundColorNode, this.colorNode, up));
  }
}

/** The scene's environment on Lambert and Phong materials, as diffuse light: WebGLRenderer gives it to them (r188), three's
 * node versions do not, and leaves, grass and steel came out a third too dark in the shade. (Beside a light map of the
 * material's own, of which the game has none; env.js bakes one environment, so its node is kept by the texture.) */
const skies = new WeakMap();
function lambertSky(builder) {
  const map = builder.environmentNode && builder.environmentNode.value;
  if (!map || builder.material.envMap) return null;
  if (!skies.has(map)) skies.set(map, pmremTexture(map).context({ getUV: () => normalWorld, getTextureLevel: () => float(1) }).mul(Math.PI));
  return new IrradianceNode(skies.get(map).mul(materialEnvIntensity));
}

export function installLights(plan) {
  for (const M of [MeshLambertNodeMaterial, MeshPhongNodeMaterial]) M.prototype.setupLightMap = lambertSky;
  fade.from.value = plan.fade[0];
  fade.to.value = plan.fade[1];
  box = plan.half ? { half: plan.half, edge: plan.edge } : null;
  DirectionalLight.registerNode(SunLightNode);
  HemisphereLight.registerNode(SkyLightNode);
  if (BEAM) SpotLight.registerNode(BeamLightNode);
}
