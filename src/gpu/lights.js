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
import { DirectionalLight, HemisphereLight } from 'three';
import { DirectionalLightNode, HemisphereLightNode } from 'three/webgpu';
import { Fn, If, float, mix, texture, uniform, renderGroup, positionWorld, positionViewDirection, cameraPosition, normalView, normalWorld, diffuseColor } from 'three/tsl';
import { owCanopyShade } from './atmosphere.js';
import { TIME } from '../timeofday.js';

const fade = { from: uniform(1).setGroup(renderGroup), to: uniform(2).setGroup(renderGroup) }; // m from the camera: real shadows hand over to the dapple (env.js shadowPlan)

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
      if (TIME.rim > 0 && material.owRim !== 0) {
        const edge = normalView.dot(positionViewDirection).saturate().oneMinus();
        const toSun = positionViewDirection.negate().dot(dir).mul(0.6).add(0.4).saturate();
        const rim = edge.pow(3).mul(toSun.mul(toSun)).mul(TIME.rim / Math.PI).mul(material.owRim ?? 1);
        builder.context.reflectedLight.directDiffuse.addAssign(light.mul(diffuseColor.rgb.mul(0.6).add(0.4)).mul(rim));
      }
    }
    return { ...data, lightColor: light };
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

export function installLights(plan) {
  fade.from.value = plan.fade[0];
  fade.to.value = plan.fade[1];
  DirectionalLight.registerNode(SunLightNode);
  HemisphereLight.registerNode(SkyLightNode);
}
