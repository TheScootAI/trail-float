// A rigged, textured character driven by the rider's solved joints.
//
// The rider (rider.js) and the ragdoll only know joint positions. This maps them onto a
// humanoid skeleton with Mixamo-style bone names: for each driven bone a reference frame
// is built from the surrounding joints, once in the bind pose and once in the target
// pose, and the rotation between the two is applied to the bone's bind orientation.
// Because both frames are built by the same rule, the bind pose itself can be anything
// (T-pose, A-pose). The character's own bone lengths are measured at load and handed to
// the pose solver (`dims`), so joints and bones coincide and the feet stay on the pads.

import { PAPER_STYLE } from '../timeofday.js';
import { kit } from '../gpu/kit.js';
import { CLEAR_LIGHT } from '../styles.js';
import { memwins, releaseAfterUpload, imageBytes } from '../memwins.js';
import { papercraft } from '../world/lowpoly.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Clear Light (styles.js; docs/features/clear-light.md): open sky on a rider's upward faces (helmet, shoulders,
 * the tops of the arms and thighs) and a little warm light bounced up from the sunny dirt on the faces turned
 * down, so a black jacket keeps its folds in shade instead of reading as a cut-out. It scales with the
 * material's own colour (no glowing outline, the jacket stays black) and leaves textures and roughness alone.
 */
function riderSkyLight(mat) {
  if (kit.on) return kit.riderSkyLight(mat);
  if (mat.userData.owSky) return; // (a material shared by a second copy of the character)
  mat.userData.owSky = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
  {
    float owUp = dot(normal, normalize(viewMatrix[1].xyz)); // (view space: the world's up)
    float owSkyW = smoothstep(-0.25, 0.85, owUp);
    vec3 owFill = vec3(0.36, 0.52, 0.82) * owSkyW + vec3(0.22, 0.16, 0.09) * smoothstep(0.1, -0.8, owUp);
    float owFace = 1.0 - saturate(dot(normal, geometryViewDir));
    reflectedLight.indirectDiffuse += owFill * (diffuseColor.rgb * 0.55 + 0.012);
    // a sheen of sky along the upper edges (helmet, shoulders): strongest at grazing view, only on faces that see the sky
    reflectedLight.indirectSpecular += vec3(0.36, 0.52, 0.82) * owSkyW * owSkyW * (0.012 + 0.11 * owFace * owFace * owFace);
  }`);
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => key() + '-ow-sky1';
}

const RIDER_HEIGHT = 1.76; // metres, crown to sole

const NAMES = {
  hips: 'Hips', spine: 'Spine', spine1: 'Spine1', chest: 'Spine2', neck: 'Neck', head: 'Head',
  shoulderL: 'LeftShoulder', armL: 'LeftArm', foreL: 'LeftForeArm', handL: 'LeftHand',
  shoulderR: 'RightShoulder', armR: 'RightArm', foreR: 'RightForeArm', handR: 'RightHand',
  upLegL: 'LeftUpLeg', legL: 'LeftLeg', footL: 'LeftFoot', toeL: 'LeftToeBase',
  upLegR: 'RightUpLeg', legR: 'RightLeg', footR: 'RightFoot', toeR: 'RightToeBase',
};
// parents come before children
const ORDER = ['hips', 'spine', 'spine1', 'chest', 'neck', 'head', 'shoulderL', 'armL', 'foreL', 'handL', 'shoulderR', 'armR', 'foreR', 'handR', 'upLegL', 'legL', 'footL', 'toeL', 'upLegR', 'legR', 'footR', 'toeR'];

const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();

/** Orthonormal frame as a quaternion: y exact, x as close to `xHint` as possible. */
function frame(yDir, xHint, out) {
  _y.copy(yDir).normalize();
  _x.copy(xHint).addScaledVector(_y, -xHint.dot(_y));
  if (_x.lengthSq() < 1e-8) _x.set(1, 0, 0).addScaledVector(_y, -_y.x);
  _x.normalize();
  _z.crossVectors(_x, _y);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

/**
 * The frames that define a pose, from joint positions. Used on the bind pose and on
 * every target pose, so the two always agree on what "no rotation" means.
 * @param P joints: pelvis, chest, neck, head, hip/knee/ank/sh/el/ha + L|R
 * @param head { y, z }: up and forward of the head   @param feet [qL, qR] foot orientations
 * @param F output map of quaternions
 */
function poseFrames(P, head, feet, F) {
  const left = _a.subVectors(P.hipL, P.hipR);
  frame(_b.subVectors(P.chest, P.pelvis), left, F.hips);
  const hipsLeft = new THREE.Vector3(1, 0, 0).applyQuaternion(F.hips);
  frame(_b.subVectors(P.neck, P.chest), _a.subVectors(P.shL, P.shR), F.chest);
  const chestFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(F.chest);
  // head: y up the skull, z forward => x = y x z
  frame(head.y, _a.crossVectors(head.y, head.z), F.head);
  for (const s of ['L', 'R']) {
    // legs hinge about the body's left-right axis; the cross product takes over as the knee bends
    const t = new THREE.Vector3().subVectors(P['knee' + s], P['hip' + s]);
    const sh = new THREE.Vector3().subVectors(P['ank' + s], P['knee' + s]);
    const hinge = new THREE.Vector3().crossVectors(t, sh).multiplyScalar(1 / (t.length() * sh.length() || 1)).addScaledVector(hipsLeft, 0.15);
    frame(t, hinge, F['upLeg' + s]);
    frame(sh, hinge, F['leg' + s]);
    // elbows hinge about (upper arm x forward) when straight
    const u = new THREE.Vector3().subVectors(P['el' + s], P['sh' + s]);
    const f = new THREE.Vector3().subVectors(P['ha' + s], P['el' + s]);
    const eh = new THREE.Vector3().crossVectors(u, f).multiplyScalar(1 / (u.length() * f.length() || 1)).addScaledVector(_a.crossVectors(u, chestFwd).normalize(), 0.15);
    frame(u, eh, F['arm' + s]);
    frame(f, eh, F['fore' + s]);
  }
  F.footL.copy(feet[0]);
  F.footR.copy(feet[1]);
}

const makeFrames = () => Object.fromEntries(['hips', 'chest', 'head', 'upLegL', 'legL', 'armL', 'foreL', 'footL', 'upLegR', 'legR', 'armR', 'foreR', 'footR'].map((k) => [k, new THREE.Quaternion()]));
// which frame's rotation each bone follows (two entries = halfway between)
const FOLLOW = {
  hips: ['hips'], spine: ['hips', 'chest', 0.33], spine1: ['hips', 'chest', 0.66], chest: ['chest'], neck: ['chest', 'head', 0.5], head: ['head'],
  shoulderL: ['chest'], armL: ['armL'], foreL: ['foreL'], handL: ['foreL'], shoulderR: ['chest'], armR: ['armR'], foreR: ['foreR'], handR: ['foreR'],
  upLegL: ['upLegL'], legL: ['legL'], footL: ['footL'], toeL: ['footL'], upLegR: ['upLegR'], legR: ['legR'], footR: ['footR'], toeR: ['footR'],
};

export class Skin {
  /** @param model the loaded glTF scene (bind pose, any scale, facing its own +Z) */
  constructor(model) {
    this.object = new THREE.Group();
    this.object.add(model);
    const byName = {};
    model.traverse((o) => {
      if (o.isBone) byName[o.name.replace(/^mixamorig:?/, '')] = o;
      if (o.isMesh) {
        o.castShadow = o.receiveShadow = true;
        if (CLEAR_LIGHT) for (const m of [].concat(o.material)) if (m.isMeshStandardMaterial) riderSkyLight(m);
        o.frustumCulled = false; // bones move far from the bind-pose bounds
      }
    });
    this.bones = {};
    for (const [key, name] of Object.entries(NAMES)) {
      if (!byName[name]) throw new Error(`rider model has no bone "${name}"`);
      this.bones[key] = byName[name];
    }
    const B = this.bones;

    // every driven bone must hang directly off another driven bone (or be the hips)
    this.parentKey = {};
    const keyOf = new Map(Object.entries(B).map(([k, b]) => [b, k]));
    for (const key of ORDER) {
      if (key === 'hips') continue;
      this.parentKey[key] = keyOf.get(B[key].parent);
      if (!this.parentKey[key]) throw new Error(`rider model: bone "${NAMES[key]}" is not parented to a supported bone`);
    }

    // scale to rider height and stand the soles on y = 0, measured on the mesh itself
    const pos = (bone, out = new THREE.Vector3()) => out.setFromMatrixPosition(bone.matrixWorld);
    this.object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    model.scale.multiplyScalar(RIDER_HEIGHT / (box.max.y - box.min.y));
    this.object.updateMatrixWorld(true);
    model.position.y -= box.setFromObject(model).min.y;
    this.object.updateMatrixWorld(true);

    // bind pose, in the space of this.object
    this.bind = {};
    for (const key of ORDER) this.bind[key] = { q: B[key].getWorldQuaternion(new THREE.Quaternion()), p: pos(B[key]) };
    const hipsParent = B.hips.parent;
    this.hipsParentQ = hipsParent.getWorldQuaternion(new THREE.Quaternion());
    this.hipsParentInv = new THREE.Matrix4().copy(hipsParent.matrixWorld).invert();

    const bp = (k) => this.bind[k].p;
    const joints = {
      pelvis: bp('hips'), chest: bp('chest'), neck: bp('neck'), head: bp('head'),
      hipL: bp('upLegL'), kneeL: bp('legL'), ankL: bp('footL'), shL: bp('armL'), elL: bp('foreL'), haL: bp('handL'),
      hipR: bp('upLegR'), kneeR: bp('legR'), ankR: bp('footR'), shR: bp('armR'), elR: bp('foreR'), haR: bp('handR'),
    };
    // the character's own left is where its left hip is; forward follows from that
    const left = new THREE.Vector3().subVectors(joints.hipL, joints.hipR).normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const fwd = new THREE.Vector3().crossVectors(left, up).normalize();
    const footQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(left, up, fwd)); // x left, y up, z toes
    this.bindFrames = makeFrames();
    poseFrames(joints, { y: up, z: fwd }, [footQ, footQ], this.bindFrames);
    this.inv = {};
    for (const [k, q] of Object.entries(this.bindFrames)) this.inv[k] = q.clone().invert();
    this.frames = makeFrames();
    this.delta = makeFrames();
    this.world = Object.fromEntries(ORDER.map((k) => [k, new THREE.Quaternion()]));

    // the character's proportions, for the pose solver
    const inHips = (v) => v.clone().sub(joints.pelvis).applyQuaternion(this.inv.hips);
    const inChest = (v) => v.clone().sub(joints.neck).applyQuaternion(this.inv.chest);
    this.dims = {
      thigh: joints.hipL.distanceTo(joints.kneeL),
      shin: joints.kneeL.distanceTo(joints.ankL),
      upper: joints.shL.distanceTo(joints.elL),
      fore: joints.elL.distanceTo(joints.haL),
      ankleH: joints.ankL.y,
      chestLen: joints.pelvis.distanceTo(joints.chest),
      neckLen: joints.pelvis.distanceTo(joints.neck),
      headLen: joints.neck.distanceTo(joints.head),
      hip: inHips(joints.hipL).toArray(), // left hip joint in the hips frame (x left, y up the spine, z forward)
      sh: inChest(joints.shL).toArray(), // left shoulder joint relative to the neck, in the chest frame
    };
  }

  /**
   * Pose the skeleton. Everything is in the space of this.object's parent.
   * @param J joint positions (rider.js)  @param head { y, z } unit vectors  @param feet [qL, qR]
   */
  apply(J, head, feet) {
    poseFrames(J, head, feet, this.frames);
    for (const k of Object.keys(this.frames)) this.delta[k].multiplyQuaternions(this.frames[k], this.inv[k]);
    const B = this.bones;
    for (const key of ORDER) {
      const [a, b, t] = FOLLOW[key];
      const d = b ? _q.slerpQuaternions(this.delta[a], this.delta[b], t) : this.delta[a];
      const world = this.world[key].multiplyQuaternions(d, this.bind[key].q);
      const parentQ = key === 'hips' ? this.hipsParentQ : this.world[this.parentKey[key]];
      B[key].quaternion.copy(parentQ).invert().multiply(world);
    }
    B.hips.position.copy(J.pelvis).applyMatrix4(this.hipsParentInv);
  }
}

/**
 * Download a rider character's file. `url` may use any extension; the file is a binary glTF.
 * @param init fetch options (riderload.js: a background fetch is low priority and can be aborted)
 */
export async function fetchSkinFile(url, init = undefined) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`rider model ${url}: ${res.status}`);
  return res.arrayBuffer();
}

/** Build a character from a downloaded file. Every call makes its own instance (a Skin drives one body). */
export async function parseSkin(buffer) {
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  // the low-poly style (world/paper.js, timeofday.js PAPER_STYLE): the character folded from a few hundred facets, each the colour its photo had there
  if (PAPER_STYLE) papercraft(gltf.scene, { cellFrac: PAPER_STYLE.cluster.rider / 1.8, tone: false });
  const skin = new Skin(gltf.scene);
  if (memwins.on) armSkin(skin, gltf.parser);
  return skin;
}

/** Every texture on a character's materials, each once. */
function skinTextures(object) {
  const texs = new Set();
  object.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) for (const v of Object.values(m)) if (v && v.isTexture) texs.add(v);
  });
  return texs;
}

const isBitmap = (img) => !!img && typeof img.close === 'function';

// Memory wins (memwins.js; docs/features/memory-budget.md, A): GLTFLoader keeps each decoded picture as an ImageBitmap
// in texture.source.data; once every texture showing it is on the GPU it is closed (about 76 MB for three riders).
// Each Source remembers its glTF texture index (`sources`), so after a lost context the same pictures are decoded
// again from the kept file bytes (rehydrateSkin) and nothing else about the character changes.
function armSkin(skin, parser) {
  const texs = [...skinTextures(skin.object)];
  const sources = new Map(); // Source -> glTF texture index
  for (const t of texs) {
    const a = parser.associations.get(t);
    if (a && a.textures != null && isBitmap(t.source.data) && !sources.has(t.source)) sources.set(t.source, a.textures);
  }
  skin.sources = sources;
  trackSkin(skin, texs);
}

function trackSkin(skin, texs) {
  const uploaded = releaseAfterUpload(
    texs,
    (t) => (skin.sources.has(t.source) && isBitmap(t.source.data) ? t.source : null),
    (src) => {
      memwins.freed.bitmaps += imageBytes(src.data.width, src.data.height);
      memwins.closed++;
      src.data.close();
      skin.closed = true;
    },
  );
  for (const t of texs) t.onUpdate = uploaded;
}

/** Whether a character has let a picture go (after a lost context it must be decoded again before it is drawn). */
export function skinClosed(skin) {
  return !!(skin && skin.closed);
}

/**
 * Decode a character's pictures again from its file (after a lost WebGL context: three re-uploads every texture from
 * its CPU copy, and a closed ImageBitmap has none). The textures, materials and bones stay the same objects; only
 * each Source's data is replaced, and closed again after its upload.
 */
export async function rehydrateSkin(skin, buffer) {
  if (!skinClosed(skin) || !skin.sources) return;
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  const adopted = new Set();
  for (const [src, index] of skin.sources) {
    const fresh = await gltf.parser.getDependency('texture', index);
    if (!fresh || !isBitmap(fresh.source.data)) continue;
    src.data = fresh.source.data;
    src.needsUpdate = true;
    adopted.add(fresh.source.data);
  }
  // the rest of the second copy goes (its geometry, materials and any picture not adopted)
  gltf.scene.traverse((o) => {
    if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose();
    if (!o.isMesh) return;
    o.geometry.dispose();
    for (const m of [].concat(o.material)) m.dispose();
  });
  for (const t of skinTextures(gltf.scene)) if (isBitmap(t.source.data) && !adopted.has(t.source.data)) t.source.data.close();
  skin.closed = false;
  const texs = [...skinTextures(skin.object)];
  for (const t of texs) t.needsUpdate = true;
  trackSkin(skin, texs);
}

/** Free a character for good: geometry, materials, textures (and their decoded images), bone textures. */
export function disposeSkin(skin) {
  if (!skin) return;
  skin.object.removeFromParent();
  const mats = new Set();
  skin.object.traverse((o) => {
    if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose();
    if (!o.isMesh) return;
    o.geometry.dispose();
    for (const m of [].concat(o.material)) mats.add(m);
  });
  const texs = new Set();
  for (const m of mats) {
    for (const v of Object.values(m)) if (v && v.isTexture) texs.add(v);
    m.dispose();
  }
  for (const t of texs) {
    t.dispose();
    if (t.image && typeof t.image.close === 'function' && t.image.width) t.image.close(); // an ImageBitmap (not closed already: memwins)
  }
}
