// Post-processing: multisampled HDR scene -> sun shafts -> gentle bloom -> grade
// (vignette, split tone) + tone mapping + sRGB.
//
// Only the scene itself is rendered into the multisampled target, and it is the only full-size
// buffer written besides the screen: the sun shafts and the bloom work at half resolution and
// less, and the grade (drawn to the screen) adds the scene, the shafts and the bloom together.
// The phone's limit is pixels shaded per frame (fill rate), so every full-screen pass counts:
// docs/features/graphics-pass.md has what this used to cost (an EffectComposer chain with a
// full-size mix pass and the bloom blended back over a full-size buffer) and what it costs now.

import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { sunDir, NOISE_GLSL, glcs, shared, FAN_BAND, FAN_SHAPE_GLSL, FAN_GLSL, FAN_COLOR, makeNoiseTexture } from './world/env.js';
import { TIME, INK, STYLE, ART, JOURNEY, JOURNEY_USES, WATERCOLOR } from './timeofday.js';
import { BLUR_CLEAR, BLUR_REACH } from './speedblur.js';

const QUAD_VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// The shafts' buffer is this many times smaller than the scene each way.
const RAYS_DIV = 2;

// Crepuscular rays: bright sky seen through the canopy is smeared away from the sun's
// screen position, so shafts of light appear between the trunks when riding sunward.
// At a sunset the whole low sky is bright enough to feed the shafts, which washed the picture
// out; there only the sky within TIME.raySun (screen heights) of the sun is a source, so the
// shafts stream from the sun between the trunks and nothing else glows. Nothing by day.
const RAY_SUN = TIME.raySun > 0 ? ` * (1.0 - smoothstep(0.0, ${TIME.raySun.toFixed(2)}, length((uv - uSun) * vec2(uAspect, 1.0))))` : '';

// The grade's split tone. By day the gentle one the game has always had; a sunset's (TIME.grade)
// is stronger: blue-teal shade, gold highlights, more colour, and darks pushed down a little.
const SPLIT_TONE = TIME.grade
  ? /* glsl */ `c = mix(c * ${glcs(TIME.grade[0])}, c * ${glcs(TIME.grade[1])}, smoothstep(0.02, 0.55, l));
      c = mix(vec3(l), c, ${TIME.grade[2].toFixed(2)});
      c *= mix(${(1 - TIME.grade[3]).toFixed(2)}, ${(1 + TIME.grade[3]).toFixed(2)}, smoothstep(0.0, 0.45, l));`
  : /* glsl */ `c = mix(c * vec3(0.96, 1.0, 1.05), c * vec3(1.04, 1.0, 0.95), smoothstep(0.05, 0.9, l));
      c = mix(vec3(l), c, 1.07);`;

const RAYS_FRAG = /* glsl */ `
  uniform sampler2D tScene;
  uniform vec2 uSun;
  uniform float uAspect;
  varying vec2 vUv;
  ${NOISE_GLSL}
  void main() {
    vec2 delta = uSun - vUv;
    float dist = length(delta * vec2(uAspect, 1.0));
    delta *= min(1.0, 0.85 / max(dist, 1e-3)) / float(RAY_SAMPLES);
    vec2 uv = vUv + delta * owHash(gl_FragCoord.xy);
    vec3 acc = vec3(0.0);
    float w = 1.0;
    for (int i = 0; i < RAY_SAMPLES; i++) {
      vec3 s = texture2D(tScene, clamp(uv, 0.001, 0.999)).rgb;
      float l = dot(s, vec3(0.2126, 0.7152, 0.0722));
      // only very bright pixels (sun glow / lit sky) feed the shafts
      acc += s * smoothstep(${TIME.rayLum[0].toFixed(2)}, ${TIME.rayLum[1].toFixed(1)}, l) * w * step(0.0, uv.y) * step(uv.y, 1.0) * step(0.0, uv.x) * step(uv.x, 1.0)${RAY_SUN};
      w *= 0.955;
      uv += delta;
    }
    gl_FragColor = vec4(acc / float(RAY_SAMPLES) * ${glcs(TIME.rayTint)}${TIME.rayFade ? ' * (1.0 - smoothstep(0.4, 0.85, dist))' : ''}, 1.0);
  }`;

// --- Golden hour: the sun fans (env.js), per pixel from the scene's depth. A sheet's light is added to
// a pixel in proportion to how far through the sheet's depth band (FAN_BAND either side of its distance)
// the thing seen there stands: a branch the camera rides past fades out of the glow over metres instead
// of in one frame (the sheets as depth-tested planes were the branches "popping out of the sunbeams").
// The same sheets as env.js's meshes (one copy of their shape and light), so at a band of nothing this is
// the mesh's picture. Added in the grade and in the bloom's bright pass (what the mesh in the scene fed);
// the shafts read the scene only, so they no longer see the sheets (4% of their light at z 700).
const fanGlsl = (n) => /* glsl */ `
  uniform sampler2D tDepth;
  uniform mat4 uProjInv;
  uniform mat4 uCamWorld;
  uniform vec3 uCam;
  uniform vec4 uFan[${n}]; // distance, seed, gain, base (env.js fanState)
  uniform float uFanTime;
  uniform float uFanBand;
  ${NOISE_GLSL}
  ${FAN_SHAPE_GLSL}
  ${FAN_GLSL}
  vec3 owFanLight(vec2 uv) {
    vec4 v = uProjInv * vec4(uv * 2.0 - 1.0, texture2D(tDepth, uv).x * 2.0 - 1.0, 1.0);
    v.xyz /= v.w; // the scene's point in view space
    float far = length(v.xyz);
    vec3 dir = normalize(mat3(uCamWorld) * v.xyz);
    float k = dot(dir, OW_FAN_FLAT);
    float a = 0.0;
    if (k > 0.05) {
      for (int i = 0; i < ${n}; i++) {
        vec4 f = uFan[i];
        float t = f.x / k; // along the ray to the sheet
        vec3 w = uCam + dir * t;
        float qy = (w.y - uCam.y - owFanBottom(f.x)) / (owFanTop(f.x) - owFanBottom(f.x)) * 2.0 - 1.0;
        if (qy >= -1.0 && abs(dot(w - uCam, OW_FAN_SIDE)) <= owFanWidth(f.x)) a += owFan(dir, w, qy, f.y, f.z, f.w, uFanTime) * smoothstep(1.0 - uFanBand, 1.0 + uFanBand, far / t);
      }
    }
    return ${FAN_COLOR} * a;
  }`;

// --- Ink and wash (?style=ink, this branch's default; docs/features/art-styles.md). The whole look is drawn
// here, in the grade (no pass of its own), from the scene's colour and depth: no shafts and no bloom are
// built (what they cost pays for the depth and the taps below). Left out of the default style's text.
//  - lines: the second difference of 1 / depth one pixel either side, relative to the pixel's own (0 on any
//    plane, however steep: ground seen at a grazing angle gives no line), at silhouettes and creases; their
//    weight fades out with distance (INK_LINE_FADE m); three depth taps a pixel (see owInk)
//  - washes: the colour tone-mapped, its value lifted and gathered into INK_BANDS soft bands, its colour
//    muted (INK_SAT), multiplied onto paper; the highlights are the paper itself
//  - hatching: diagonal pen strokes fixed to the page in the middle tones, crossed in the darks
//  - distance: everything fades into the paper (INK_FADE m), the sky is paper with a little of its colour
//  - the paper: a fibre and blotch noise fixed to the screen, which also granulates the washes
const INK_PAPER = TIME.sunElevation < 20 ? [0.98, 0.91, 0.8] : [0.97, 0.95, 0.88]; // (display values; warmer at a sunset)
const INK_COLOR = [0.13, 0.12, 0.14];
const INK_LINE = [0.15, 0.5]; // relative second difference of 1/depth: no line .. full line
const INK_LINE_FADE = [30, 100]; // (further out, every hole through a crown is a line: a crown's LOD change re-scribbled it)
const INK_BANDS = 0.75; // 0 smooth tone .. 1 three hard bands
const INK_SAT = 0.45;
const INK_HATCH = [0.4, 0.2]; // the value under which the first, and the crossing, strokes come in
const INK_HATCH_GAP = 4.5; // phone pixels between strokes
const INK_FADE = [40, 300, 0.85]; // m where the fade into paper starts, where it is full, and how full
const f2 = (n) => n.toFixed(2);
const INK_GLSL = /* glsl */ `
  uniform float uCamNear;
  uniform float uCamFar;
  uniform float uInkPx;
  uniform vec2 uTexel;
  ${NOISE_GLSL}
  float owInvZ(vec2 uv) { return (uCamFar - (uCamFar - uCamNear) * texture2D(tDepth, uv).x) / (uCamNear * uCamFar); }
  float owStroke(float t, float gap, float w) {
    float d = abs(fract(t / gap) - 0.5) * gap; // screen pixels from the stroke's middle
    return 1.0 - smoothstep(0.5 * w, 0.5 * w + 0.9, d);
  }
  vec3 owInk(vec3 c) {
    vec3 m = c;
  #ifdef TONE_MAPPING
    m = toneMapping(c);
  #endif
    vec3 g = pow(clamp(m, 0.0, 1.0), vec3(1.0 / 2.2)); // display values
    float L = dot(g, vec3(0.299, 0.587, 0.114));
    vec2 fc = gl_FragCoord.xy / uInkPx; // the page, in phone pixels
    float fib = owNoise(fc * vec2(1.3, 0.45)) * 0.45 + owNoise(fc * 0.21) * 0.35 + owNoise(fc * 0.031) * 0.2;
    vec3 paper = ${glcs(INK_PAPER)} * (0.955 + 0.07 * fib);
    // depth: distance, and lines where it bends
    // (three taps, not five: the 2 x 2 quad's derivative is one neighbour's difference already, so only the
    // neighbour on the far side is read: left of the quad's left column, right of its right one; likewise in y)
    float z0 = owInvZ(vUv);
    vec2 sd = mod(floor(gl_FragCoord.xy), 2.0) * 2.0 - 1.0; // -1 on a quad's first column / row, +1 on its second
    float ex = abs(owInvZ(vUv + vec2(sd.x * uTexel.x, 0.0)) - z0 - sd.x * dFdx(z0));
    float ey = abs(owInvZ(vUv + vec2(0.0, sd.y * uTexel.y)) - z0 - sd.y * dFdy(z0));
    float dist = 1.0 / max(z0, 1e-6);
    float line = smoothstep(${f2(INK_LINE[0])}, ${f2(INK_LINE[1])}, max(ex, ey) / max(z0, 1e-6)) * (1.0 - smoothstep(${INK_LINE_FADE[0].toFixed(1)}, ${INK_LINE_FADE[1].toFixed(1)}, dist));
    // the wash: value lifted and banded, colour muted, granulated by the paper
    float v = pow(clamp((L - 0.03) / 0.72, 0.0, 1.0), 0.7);
    float q = v * 3.0;
    v = mix(v, (floor(q) + smoothstep(0.3, 0.7, fract(q))) / 3.0, ${f2(INK_BANDS)});
    vec3 hue = mix(vec3(1.0), g / max(L, 0.03), ${f2(INK_SAT)});
    vec3 T = clamp(hue * mix(0.42, 1.0, v), 0.0, 1.0);
    T = mix(T, vec3(1.0), smoothstep(0.66, 0.9, v)); // highlights: the paper
    T = 1.0 - (1.0 - T) * (0.82 + 0.36 * fib);
    float far = smoothstep(${INK_FADE[0].toFixed(1)}, ${INK_FADE[1].toFixed(1)}, dist) * ${f2(INK_FADE[2])};
    // hatching, fixed to the page, a little wobbly
    vec2 hp = gl_FragCoord.xy + (vec2(owNoise(fc * 0.07), owNoise(fc * 0.07 + 17.0)) - 0.5) * 3.0 * uInkPx;
    float gap = ${f2(INK_HATCH_GAP)} * uInkPx;
    float w = 0.65 * uInkPx;
    float hatch = owStroke(hp.x + hp.y, gap, w) * (1.0 - smoothstep(${f2(INK_HATCH[0] - 0.14)}, ${f2(INK_HATCH[0])}, v));
    hatch = max(hatch, owStroke(hp.x - hp.y, gap * 1.15, w) * (1.0 - smoothstep(${f2(INK_HATCH[1] - 0.12)}, ${f2(INK_HATCH[1])}, v)));
    hatch *= (0.55 + 0.45 * fib) * (1.0 - far);
    vec3 col = paper * T;
    col = mix(col, ${glcs(INK_COLOR)}, hatch * 0.5);
    col = mix(col, paper * mix(vec3(1.0), T, 0.2), far);
    col = mix(col, ${glcs(INK_COLOR)}, line * 0.88);
    return col;
  }`;

// --- Bloom: three's UnrealBloomPass (threshold 0.92, five gaussian levels from half size down, the same
// blur kernels and weights), done here so that its result is added in the grade rather than blended back
// over a full-size buffer. BLOOM_SKIP drops the finest levels (see docs/features/graphics-pass.md).
const BLOOM_FACTORS = [1.0, 0.8, 0.6, 0.4, 0.2]; // UnrealBloomPass's
const BLOOM_KERNELS = [6, 10, 14, 18, 22]; // ditto (r187: linear-sampled pairs)
const BLOOM_RADIUS = 0.7;
const BLOOM_THRESHOLD = 0.92;
// 1: the finest level (half the scene each way) is dropped and its weight given to the next. Its bright
// pass, blur and composite at half size were about 5 full screens of texture reads a frame for 15% of
// the bloom's light; at a quarter it is the same picture (tools/imgdiff.mjs: within the shots' own noise,
// also at the phone's 1266 x 585). 0 puts it back.
const BLOOM_SKIP = 1;

// The bright pass: what is over the threshold, read from the scene plus the shafts (what the old chain's
// bloom read). At half size one bilinear tap is the mean of the 2 x 2 scene pixels under it; at a quarter,
// four such taps, each thresholded before they are averaged (so a small bright point keeps its glow).
const BRIGHT_FRAG = /* glsl */ `
  uniform sampler2D tScene;
  uniform sampler2D tRays;
  uniform float uRays;
  uniform vec2 uTexel; // one scene pixel
  varying vec2 vUv;
#ifdef FANS
  FAN_FUNCS
#endif
  vec3 tap(vec2 uv) {
    vec3 c = texture2D(tScene, uv).rgb;
    if (uRays > 0.0) c += texture2D(tRays, uv).rgb * uRays;
#ifdef FANS
    c += owFanLight(uv);
#endif
    return c * smoothstep(${BLOOM_THRESHOLD.toFixed(2)}, ${(BLOOM_THRESHOLD + 0.01).toFixed(2)}, dot(c, vec3(0.2126, 0.7152, 0.0722)));
  }
  void main() {
#if BRIGHT_TAPS == 4
    gl_FragColor = vec4(0.25 * (tap(vUv + uTexel * vec2(-1.0, -1.0)) + tap(vUv + uTexel * vec2(1.0, -1.0)) + tap(vUv + uTexel * vec2(-1.0, 1.0)) + tap(vUv + uTexel * vec2(1.0, 1.0))), 1.0);
#else
    gl_FragColor = vec4(tap(vUv), 1.0);
#endif
  }`;

const COMPOSITE_FRAG = /* glsl */ `
  uniform sampler2D t0;
  uniform sampler2D t1;
  uniform sampler2D t2;
  uniform sampler2D t3;
  uniform sampler2D t4;
  uniform float uW[5];
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(t0, vUv).rgb * uW[0] + texture2D(t1, vUv).rgb * uW[1] + texture2D(t2, vUv).rgb * uW[2] + texture2D(t3, vUv).rgb * uW[3];
#if LEVELS == 5
    c += texture2D(t4, vUv).rgb * uW[4];
#endif
    gl_FragColor = vec4(c, 1.0);
  }`;

class Bloom {
  constructor(strength, fans) {
    const rt = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    const n = 5 - BLOOM_SKIP;
    this.bright = rt();
    this.h = Array.from({ length: n }, rt);
    this.v = Array.from({ length: n }, rt);
    this.out = rt();
    const blurOf = UnrealBloomPass.prototype._getSeparableBlurMaterial;
    this.blur = BLOOM_KERNELS.slice(BLOOM_SKIP).map((k) => blurOf.call(null, k));
    // UnrealBloomPass's composite: 3 * strength * mix(f, 1.2 - f, radius) for each level; a dropped level's goes to the next
    const w = BLOOM_FACTORS.map((f) => 3 * strength * (f * (1 - BLOOM_RADIUS) + (1.2 - f) * BLOOM_RADIUS));
    const used = w.slice(BLOOM_SKIP);
    used[0] += w.slice(0, BLOOM_SKIP).reduce((a, b) => a + b, 0);
    while (used.length < 5) used.push(0);
    this.brightMat = new THREE.ShaderMaterial({
      defines: { BRIGHT_TAPS: BLOOM_SKIP ? 4 : 1, ...(fans ? { FANS: 1 } : {}) },
      uniforms: { tScene: { value: null }, tRays: { value: null }, uRays: { value: 0 }, uTexel: { value: new THREE.Vector2() }, ...(fans ? fans.uniforms : {}) },
      vertexShader: QUAD_VERT,
      fragmentShader: fans ? BRIGHT_FRAG.replace('FAN_FUNCS', fans.glsl) : BRIGHT_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    const tex = {};
    for (let i = 0; i < 5; i++) tex['t' + i] = { value: (this.v[i] || this.v[0]).texture };
    this.composite = new THREE.ShaderMaterial({
      defines: { LEVELS: n },
      uniforms: { ...tex, uW: { value: used } },
      vertexShader: QUAD_VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(null);
  }

  /** @param width, height: the scene's buffer */
  setSize(width, height) {
    // the level sizes UnrealBloomPass makes: half the scene, then halved again for each level
    let x = Math.round(width / 2);
    let y = Math.round(height / 2);
    for (let i = 0; i < 5; i++) {
      const k = i - BLOOM_SKIP;
      if (k >= 0) {
        this.h[k].setSize(x, y);
        this.v[k].setSize(x, y);
        this.blur[k].uniforms.invSize.value.set(1 / x, 1 / y);
        if (k === 0) {
          this.bright.setSize(x, y);
          this.out.setSize(x, y);
        }
      }
      x = Math.max(1, Math.round(x / 2));
      y = Math.max(1, Math.round(y / 2));
    }
    this.brightMat.uniforms.uTexel.value.set(1 / width, 1 / height);
  }

  /** @returns the bloom texture, to be added to the picture */
  render(renderer, scene, rays, raysAmount) {
    const q = this.quad;
    const u = this.brightMat.uniforms;
    u.tScene.value = scene;
    u.tRays.value = rays;
    u.uRays.value = raysAmount;
    q.material = this.brightMat;
    renderer.setRenderTarget(this.bright);
    q.render(renderer);
    let input = this.bright;
    for (let i = 0; i < this.blur.length; i++) {
      const m = this.blur[i];
      q.material = m;
      m.uniforms.colorTexture.value = input.texture;
      m.uniforms.direction.value = UnrealBloomPass.BlurDirectionX;
      renderer.setRenderTarget(this.h[i]);
      q.render(renderer);
      m.uniforms.colorTexture.value = this.h[i].texture;
      m.uniforms.direction.value = UnrealBloomPass.BlurDirectionY;
      renderer.setRenderTarget(this.v[i]);
      q.render(renderer);
      input = this.v[i];
    }
    q.material = this.composite;
    renderer.setRenderTarget(this.out);
    q.render(renderer);
    return this.out.texture;
  }
}

// --- The watercolour (timeofday.js STYLE; docs/features/art-styles.md), all of it in the grade: no pass and no buffer
// is added (the style has no light shafts and no bloom, so there are fewer). Per pixel it reads one small noise
// texture twice and the scene four more times. None of this text exists in the default style.
//   WC_UV     the paper is read (nothing more: the scene is read at its own place. A hand's wobble, the scene read a
//             little off its place by a noise fixed to the paper, made every edge swim over the screen while riding;
//             the owner: "too trippy, it makes me sick ... is just is too wavy". tools/swim.cjs counts it)
//   WC_PAINT  (linear, before tone mapping) four taps on the diagonals: colour is dragged along the calmer
//             diagonal (along an edge, never across it: brush strokes, and the LOD dither and leaf cut-outs melt),
//             and pigment pools dark where the colour changes
//   WC_PAPER  (display space, after tone mapping: before it ACES would eat it) values settle into a few washes
//             (by the pixel's own value alone, so a wash's edge moves with the picture, never over it), purple-blue
//             shade and warm lights, lifted blacks, paper tooth, the paper's own colour, and bare paper toward the corners
// Nothing here may move the picture or put a threshold on the paper: the paper only tints, faintly (grain, corners).
// Everything is sized in screen heights (uAspect), never in pixels: the phone draws at ratio 1.5 and adapt.js
// changes the ratio as it goes.
const wf = (n) => n.toFixed(4);
// The paper: one small tiling texture. rg: not read; b: cloudiness (broad); a: tooth (fine, read at TOOTH_TILES).
// It lies PAPER_TILES times across a screen height: few enough that the eye finds no repeat.
const PAPER_TILES = 1.3;
const POOL_PX = 2.5; // the pooling taps' reach at most, in pixels of the scene's buffer
const TOOTH_TILES = 2.3;
const PAPER_SPEC = [
  [[2, 1]],
  [[2, 1]],
  [[3, 0.45], [7, 0.35], [16, 0.2]],
  [[48, 0.4], [96, 0.6]],
];
// (W: the watercolour's knobs, or null: no text. `j`: the journey, where each part is weighted by uPaint and skipped at 0.)
const wcPars = (W) =>
  W
    ? /* glsl */ `
    uniform sampler2D tPaper;
    vec3 owSoft(vec3 x) { return x / (1.0 + x); }`
    : '';
const wcUv = (W, j = false) =>
  W
    ? /* glsl */ `
      vec2 owSp = vec2(vUv.x * uAspect, vUv.y); // in screen heights
      ${j ? 'vec4 owPaper = vec4(0.5);\n      if (uPaint > 0.0) owPaper = texture2D(tPaper, owSp * ' + wf(PAPER_TILES) + ');' : `vec4 owPaper = texture2D(tPaper, owSp * ${wf(PAPER_TILES)});`}`
    : '';
const wcPaint = (W, j = false) =>
  W
    ? /* glsl */ `
      ${j ? 'if (uPaint > 0.0) {\n        vec3 owC0 = c;' : '{'}
        // (the reach is a share of the screen's height, but never more than POOL_PX pixels of the scene's buffer: on an
        // iPad's 1230 px it would be 4 px out and edges would double)
        float owReach = min(${wf(W.pool[0])}, ${POOL_PX.toFixed(1)} / float(textureSize(tScene, 0).y));
        vec2 owR = vec2(owReach / uAspect, owReach);
        vec3 owA = texture2D(tScene, uv + owR).rgb;
        vec3 owB = texture2D(tScene, uv - owR).rgb;
        vec3 owC = texture2D(tScene, uv + owR * vec2(1.0, -1.0)).rgb;
        vec3 owD = texture2D(tScene, uv - owR * vec2(1.0, -1.0)).rgb;
        float owD1 = length(owSoft(owA) - owSoft(owB));
        float owD2 = length(owSoft(owC) - owSoft(owD));
        vec3 owAlong = mix(0.5 * (owC + owD), 0.5 * (owA + owB), smoothstep(-0.03, 0.03, owD2 - owD1));
        c = mix(c, owAlong, ${wf(W.smear)} * owCalm);
        float owEdge = smoothstep(0.04, 0.5, max(owD1, owD2));
        c *= 1.0 - ${wf(1 - W.pool[2])} * min(1.0, owEdge * ${wf(W.pool[1])}) * owCalm;${j ? '\n        c = mix(owC0, c, uPaint);' : ''}
      }`
    : '';
const wcPaper = (W, j = false) =>
  W
    ? /* glsl */ `
      ${j ? 'if (uPaint > 0.0) {' : '{'}
        vec3 o = gl_FragColor.rgb;
        float owTooth = texture2D(tPaper, owSp * ${wf(TOOTH_TILES)}).a;
        float owCloud = owPaper.b;
        float ol = dot(o, vec3(0.299, 0.587, 0.114));
        // values settle into washes, by the pixel's own value alone (the steps once wandered with the paper: a wash's
        // edge then slid over the picture as the camera moved); the wide soft half of each step keeps it from a contour line
        float owS = ol * ${wf(W.steps[0])};
        float owQ = (floor(owS) + smoothstep(${wf(W.steps[2])}, ${wf(1 - W.steps[2])}, fract(owS))) / ${wf(W.steps[0])};
        o *= mix(1.0, clamp(owQ / max(ol, 0.02), 0.6, 1.6), ${wf(W.steps[1])});
        ol = dot(o, vec3(0.299, 0.587, 0.114));
        o = mix(vec3(ol), o, ${wf(W.saturation)});
        // purple-blue shade, warm lights, and no pigment is black
        o = mix(o, o * ${glcs(W.lightTint)}, smoothstep(0.35, 0.85, ol));
        o = mix(o, ${glcs(W.shadowTint)}, (${wf(W.lift)} + ${wf(W.shade)} * (1.0 - smoothstep(0.0, 0.45, ol))) * (1.0 - ol));
        // paper tooth: pigment settles in the hollows, most in the darker washes
        o *= 1.0 - ${wf(W.grain[0] * 2)} * (owTooth - 0.5) * (1.0 - 0.6 * ol) - ${wf(W.grain[1] * 2)} * (owCloud - 0.5);
        o *= ${glcs(W.paper)};
        // bare paper toward the corners
        o = mix(o, ${glcs(W.paper)}, ${wf(W.edge)} * smoothstep(0.16, 0.5, dot(p, p)) * (0.4 + 1.2 * owCloud));
        gl_FragColor.rgb = ${j ? 'mix(gl_FragColor.rgb, o, uPaint)' : 'o'};
      }`
    : '';
// (the journey paints with the watercolour's own knobs)
const PAINT = JOURNEY ? WATERCOLOR : STYLE;
const UV = PAINT ? 'uv' : 'vUv'; // (where the grade reads the scene: the pixel's own place, always)
const WC_PARS = wcPars(PAINT);
// (the journey: each part is also behind a define, J_PAINT here and J_INK below. The grade is compiled four times, one
// per combination, and each frame draws the one that holds only what the section's look uses: a uniform branch
// not taken is free on most GPUs, but not on all, and not in a software rasteriser)
const jDef = (def, text) => (JOURNEY && text ? `\n#ifdef ${def}${text}\n#endif` : text);
const WC_UV = jDef('J_PAINT', wcUv(PAINT, JOURNEY));
const WC_PAINT = jDef('J_PAINT', wcPaint(PAINT, JOURNEY));
const WC_PAPER = jDef('J_PAINT', wcPaper(PAINT, JOURNEY));

const INK_MAIN = INK
  ? /* glsl */ `
      c = owInk(c);
      c *= 1.0 - (0.1 + uSpeed * 0.12) * smoothstep(0.16, 0.62, dot(p, p)); // the page's edges, a little aged
      gl_FragColor = vec4(pow(c, vec3(2.2)), 1.0);
      #include <colorspace_fragment>
      return;`
  : JOURNEY
    ? '\n      vec3 owScene = c; // (the journey: what the ink reads, before the shafts and the bloom)'
    : '';
// The journey (timeofday.js JOURNEY): the split tone's numbers are uniforms, and the ink is a share of the picture.
const J_PARS = JOURNEY
  ? /* glsl */ `
    uniform vec3 uGradeLo;
    uniform vec3 uGradeHi;
    uniform vec4 uGradeK; // split from, to; saturation; contrast
    uniform float uPaint; // 0..1 the watercolour's share
    uniform float uInk; // 0..1 the ink's share
#ifdef J_INK
#ifndef FANS
    uniform sampler2D tDepth;
#endif
    INK_FUNCS
#endif`
  : '';
const J_SPLIT_TONE = /* glsl */ `c = mix(c * uGradeLo, c * uGradeHi, smoothstep(uGradeK.x, uGradeK.y, l));
      c = mix(vec3(l), c, uGradeK.z);
      c *= mix(1.0 - uGradeK.w, 1.0 + uGradeK.w, smoothstep(0.0, 0.45, l));`;
const J_INK = JOURNEY
  ? /* glsl */ `
#ifdef J_INK
      if (uInk > 0.0) {
        vec3 owK = owInk(owScene);
        owK *= 1.0 - (0.1 + uSpeed * 0.12) * smoothstep(0.16, 0.62, dot(p, p)); // the page's edges, a little aged
        gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(pow(owK, vec3(2.2)), 1.0)).rgb, uInk);
      }
#endif`
  : '';

// Final pass, drawn to the screen: scene + shafts + bloom, the speed edge blur, vignette and split
// tone; three applies the renderer's tone mapping and output colour space through the two chunks at the end.
const GRADE_FRAG = /* glsl */ `
    uniform sampler2D tScene;
    uniform sampler2D tRays;
    uniform sampler2D tBloom;
    uniform float uRays;
    uniform float uBloom;
    uniform float uVignette;
    uniform float uSpeed;
    uniform float uSpeedBlur; // 0..1 (speedblur.js); exactly 0 skips every extra tap
    uniform float uAspect;
    varying vec2 vUv;
#ifdef FANS
    FAN_FUNCS
#endif${WC_PARS}${INK ? '\n#ifndef FANS\n    uniform sampler2D tDepth;\n#endif\n    INK_FUNCS' : ''}${J_PARS}
    void main() {
      vec2 p = vUv - 0.5;
${PAINT ? `      vec2 uv = vUv;${WC_UV}\n` : ''}      vec3 c = texture2D(tScene, ${UV}).rgb;${PAINT ? '\n      float owCalm = 1.0;' : ''}
      if (uSpeedBlur > 0.0) {
        // zoom blur: taps along the line to the centre, jittered per pixel (no banding), none in the clear middle
        // (of the scene only: the shafts and the bloom added below are soft already)
        vec2 q = p * vec2(uAspect, 1.0);
        float r = length(q) / (0.5 * length(vec2(uAspect, 1.0))); // 0 centre .. 1 corner
        float m = smoothstep(${BLUR_CLEAR.toFixed(2)}, 1.0, r);${PAINT ? '\n        owCalm = 1.0 - m * min(1.0, uSpeedBlur * 3.0); // (the watercolour: no brush work where the speed blur is, its four taps are not blurred)' : ''}
        if (m > 0.0) {
          float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          vec2 stp = -p * (${BLUR_REACH.toFixed(3)} * uSpeedBlur * m);
          vec3 acc = c;
          float wsum = 1.0;
          for (int i = 1; i <= 6; i++) {
            float t = (float(i) - j) / 6.0;
            float w = 1.0 - 0.7 * t;
            acc += texture2D(tScene, ${UV} + stp * t).rgb * w;
            wsum += w;
          }
          c = acc / wsum;
        }
      }${WC_PAINT}
#ifdef FANS
      c += owFanLight(vUv);
#endif${INK_MAIN}
      if (uRays > 0.0) c += texture2D(tRays, vUv).rgb * uRays;
      if (uBloom > 0.0) c += texture2D(tBloom, vUv).rgb${JOURNEY ? ' * uBloom' : ''};
      c *= 1.0 - (uVignette + uSpeed * 0.18) * smoothstep(0.12, 0.62, dot(p, p));
      // gentle split tone: cool shadows, warm highlights
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      ${JOURNEY ? J_SPLIT_TONE : SPLIT_TONE}
      gl_FragColor = vec4(max(c, 0.0), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>${WC_PAPER}${J_INK}
    }`;

export class Post {
  /** @param env the Environment: at a sunset its sun fans are drawn here (see fanGlsl), not as meshes */
  constructor(renderer, scene, camera, quality, env = null) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.msaa = quality.msaa;
    this.sceneRT = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: quality.msaa, resolveDepthBuffer: false });
    // the sun fans (a sunset only; by day nothing of this exists): the scene's depth, resolved, and the sheets
    this.fanEnv = env && env.fanSheets && env.fanSheets.length ? env : null;
    this.fans = null;
    if (INK || JOURNEY) {
      // the ink style draws its lines and its fade into the paper from the scene's depth (one copy, shared with the fans)
      // (the journey: the depth is resolved only in the frames that draw ink, see render())
      this.sceneRT.depthTexture = new THREE.DepthTexture(size.x, size.y);
      this.sceneRT.resolveDepthBuffer = true;
    }
    if (this.fanEnv) {
      if (!this.sceneRT.depthTexture) this.sceneRT.depthTexture = new THREE.DepthTexture(size.x, size.y);
      this.sceneRT.resolveDepthBuffer = true;
      const n = this.fanEnv.fanSheets.length;
      this.fans = {
        glsl: fanGlsl(n),
        uniforms: {
          tDepth: { value: this.sceneRT.depthTexture },
          uProjInv: { value: new THREE.Matrix4() },
          uCamWorld: { value: new THREE.Matrix4() },
          uCam: { value: new THREE.Vector3() },
          uFan: { value: Array.from({ length: n }, () => new THREE.Vector4()) },
          uFanTime: shared.uTime,
          uFanBand: { value: FAN_BAND },
        },
      };
      this.fanEnv.useFanPost();
    }
    this.raysRT = null;
    const rays = INK || (STYLE && !STYLE.rays) ? 0 : quality.rays; // (ink and the watercolour have no shafts and no bloom)
    if (rays) {
      this.raysRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
      this.rays = new FullScreenQuad(
        new THREE.ShaderMaterial({
          defines: { RAY_SAMPLES: rays },
          uniforms: { tScene: { value: this.sceneRT.texture }, uSun: { value: new THREE.Vector2() }, uAspect: { value: 1 } },
          vertexShader: QUAD_VERT,
          fragmentShader: RAYS_FRAG,
          depthTest: false,
          depthWrite: false,
        }),
      );
    }
    this.bloom = quality.bloom && !INK && !(STYLE && !STYLE.bloom) ? new Bloom(TIME.bloom, this.fans) : null;
    let gradeFrag = this.fans ? GRADE_FRAG.replace('FAN_FUNCS', this.fans.glsl) : GRADE_FRAG;
    if (INK || JOURNEY) gradeFrag = gradeFrag.replace('INK_FUNCS', this.fans ? INK_GLSL.replace(NOISE_GLSL, '') : INK_GLSL); // (the fans have the noise already)
    const inkUniforms = INK || JOURNEY
      ? { tDepth: { value: this.sceneRT.depthTexture }, uCamNear: { value: camera.near }, uCamFar: { value: camera.far }, uInkPx: shared.uInkPx, uTexel: { value: new THREE.Vector2() } }
      : {};
    this.grade = new FullScreenQuad(
      new THREE.ShaderMaterial({
        defines: { ...(this.fans ? { FANS: 1 } : {}), ...(INK ? { INK: 1 } : {}) },
        uniforms: {
          ...(this.fans ? this.fans.uniforms : {}),
          ...inkUniforms,
          tScene: { value: this.sceneRT.texture },
          tRays: { value: this.raysRT ? this.raysRT.texture : null },
          tBloom: { value: null },
          uRays: { value: 0 },
          uBloom: { value: 0 },
          uVignette: { value: STYLE ? STYLE.vignette : ART ? ART.vignette : 0.34 },
          ...(PAINT ? { tPaper: { value: makeNoiseTexture(256, PAPER_SPEC) } } : {}),
          ...(JOURNEY
            ? { uGradeLo: { value: new THREE.Vector3(1, 1, 1) }, uGradeHi: { value: new THREE.Vector3(1, 1, 1) }, uGradeK: { value: new THREE.Vector4(0, 1, 1, 0) }, uPaint: { value: 0 }, uInk: { value: 0 } }
            : {}),
          uSpeed: { value: 0 },
          uSpeedBlur: { value: 0 },
          uAspect: { value: 1 },
        },
        vertexShader: QUAD_VERT,
        fragmentShader: gradeFrag,
        depthTest: false,
        depthWrite: false,
      }),
    );
    // the journey: the same grade with and without the paint and the ink (the same uniform objects): [neither, paint, ink, both]
    this.grades = null;
    if (JOURNEY) {
      const base = this.grade.material;
      this.grades = [0, 1, 2, 3].map((i) => {
        if (i === 0) return base;
        // (not base.clone(): that copies the uniforms, and these must be the very same objects)
        return new THREE.ShaderMaterial({
          defines: { ...base.defines, ...(i & 1 ? { J_PAINT: 1 } : {}), ...(i & 2 ? { J_INK: 1 } : {}) },
          uniforms: base.uniforms,
          vertexShader: base.vertexShader,
          fragmentShader: base.fragmentShader,
          depthTest: false,
          depthWrite: false,
        });
      });
    }
    this.raysOn = true;
    this.bloomOn = true;
    this.blurOn = true;
    this._v = new THREE.Vector3();
    this.glow = 1; // the journey: the section's share of light shafts and bloom (0: neither pass is drawn)
    this._size(size.x, size.y);
    this.grade.material.uniforms.uAspect.value = size.x / Math.max(1, size.y);
  }

  _size(w, h) {
    this.sceneRT.setSize(w, h);
    if (INK || JOURNEY) {
      this.grade.material.uniforms.uTexel.value.set(1 / w, 1 / h);
      shared.uInkPx.value = Math.max(1, h / 390); // (the phone held sideways is 390 CSS px tall)
    }
    if (this.raysRT) this.raysRT.setSize(Math.max(1, Math.round(w / RAYS_DIV)), Math.max(1, Math.round(h / RAYS_DIV)));
    if (this.bloom) this.bloom.setSize(w, h);
  }

  /** The buffers, by name, for tools/gpucost.cjs. */
  get targets() {
    const t = { scene: this.sceneRT, rays: this.raysRT };
    if (this.bloom) Object.assign(t, { bloomBright: this.bloom.bright, bloomOut: this.bloom.out }, ...this.bloom.h.map((r, i) => ({ ['bloomH' + i]: r, ['bloomV' + i]: this.bloom.v[i] })));
    return t;
  }

  setSize(w, h, pixelRatio) {
    this.grade.material.uniforms.uAspect.value = w / Math.max(1, h);
    this._size(Math.floor(w * pixelRatio), Math.floor(h * pixelRatio));
  }

  /** Change the scene target's multisampling at run time (0 = none). */
  setSamples(samples) {
    if (this.sceneRT.samples === samples) return;
    this.sceneRT.samples = samples;
    this.sceneRT.dispose(); // three rebuilds the framebuffer with the new sample count on next use
  }

  /**
   * Give up effects to keep the frame rate (see adapt.js): `shed` counts how many of
   * speed edge blur, light shafts, bloom and anti-aliasing, in that order, are switched off. 0 restores all.
   */
  setShed(shed) {
    this.blurOn = shed < 1;
    this.raysOn = shed < 2;
    this.bloomOn = shed < 3;
    this.setSamples(shed < 4 ? this.msaa : 0);
  }

  /**
   * The journey: this frame's look (timeofday.js journeyLook). Uniform values only: nothing is compiled,
   * no buffer is made or dropped (the shafts' and the bloom's passes are just not drawn where a section has none).
   */
  setLook(look) {
    if (!JOURNEY) return;
    const g = this.grade.material.uniforms;
    g.uVignette.value = look.vignette;
    g.uGradeLo.value.fromArray(look.gradeLo);
    g.uGradeHi.value.fromArray(look.gradeHi);
    g.uGradeK.value.fromArray(look.gradeK);
    // Staggered, so a fade never draws both: the shafts and the bloom are gone by the time a look is half paper
    // (or half ink), and the paper and the pen only begin there. Through a fade the frame is the old look's passes,
    // then the plain grade, then the new look's: never the sum of two.
    const late = (x) => Math.max(0, Math.min(1, 2 * x - 1));
    g.uPaint.value = late(look.paint);
    g.uInk.value = late(look.ink);
    this.glow = late(look.glow);
    // the depth is copied out of the multisampled buffer only for the ink (and a sunset's fans)
    this.sceneRT.resolveDepthBuffer = !!this.fans || g.uInk.value > 0;
  }

  /** @param speedFactor 0..1, tightens the vignette at speed   @param speedBlur 0..1, the edge blur (speedblur.js) */
  render(dt, speedFactor, speedBlur = 0) {
    const renderer = this.renderer;
    const cam = this.camera;
    renderer.setRenderTarget(this.sceneRT);
    renderer.render(this.scene, cam);
    if (this.fans) {
      const u = this.fans.uniforms;
      this.fanEnv.fanState(cam).forEach((f, i) => u.uFan.value[i].set(f.dist, f.seed, f.gain, f.base));
      u.uProjInv.value.copy(cam.projectionMatrixInverse);
      u.uCamWorld.value.copy(cam.matrixWorld);
      u.uCam.value.setFromMatrixPosition(cam.matrixWorld);
    }

    // (the journey: a ride that begins in a section without glow draws the shafts' and the bloom's passes once all the
    // same, so their programs are compiled at the start and not at the first gate into a section that has them)
    const warm = JOURNEY && !this._warm;
    this._warm = true;
    let rays = 0;
    if (this.rays && ((this.raysOn && this.glow > 0) || warm)) {
      const facing = cam.getWorldDirection(this._v).dot(sunDir);
      rays = facing > 0.05 ? Math.min(1, (facing - 0.05) * 2.2) * TIME.rays * this.glow : 0;
      if (rays > 0 || warm) {
        const u = this.rays.material.uniforms;
        this._v.copy(cam.position).addScaledVector(sunDir, 1000).project(cam); // the sun on screen
        u.uSun.value.set(this._v.x * 0.5 + 0.5, this._v.y * 0.5 + 0.5);
        u.uAspect.value = cam.aspect;
        renderer.setRenderTarget(this.raysRT);
        this.rays.render(renderer);
      }
    }
    const g = this.grade.material.uniforms;
    g.uRays.value = rays;
    g.uBloom.value = 0;
    if (this.bloom && ((this.bloomOn && this.glow > 0) || warm)) {
      g.tBloom.value = this.bloom.render(renderer, this.sceneRT.texture, this.raysRT && this.raysRT.texture, rays);
      g.uBloom.value = this.glow;
    }
    g.uSpeed.value = speedFactor;
    g.uSpeedBlur.value = this.blurOn ? speedBlur : 0;
    if (INK || JOURNEY) {
      g.uCamNear.value = cam.near;
      g.uCamFar.value = cam.far;
    }
    renderer.setRenderTarget(null);
    if (this.grades) {
      // (the programs are compiled on the first frame, drawn to the screen as they will be: a render target's would be other
      // programs. Only those a section can ask for: no section is ink now, so the two with the pen are never compiled)
      if (warm) this.grades.forEach((m, i) => (i & 2 && !JOURNEY_USES.ink) || ((this.grade.material = m), this.grade.render(renderer)));
      this.grade.material = this.grades[(g.uPaint.value > 0 ? 1 : 0) + (g.uInk.value > 0 ? 2 : 0)];
    }
    this.grade.render(renderer);
  }

  /**
   * The ink style only: draw another scene (the Workshop's) through the same grade, so it is drawn in ink
   * too. No fans, no speed blur. Returns false in the default style (the caller draws to the canvas itself).
   */
  renderOther(scene, cam) {
    if (!INK) return false;
    const renderer = this.renderer;
    renderer.setRenderTarget(this.sceneRT);
    renderer.render(scene, cam);
    const g = this.grade.material.uniforms;
    const gains = this.fans ? g.uFan.value.map((f) => f.z) : null;
    if (gains) g.uFan.value.forEach((f) => (f.z = 0));
    Object.assign(g.uSpeed, { value: 0 });
    g.uSpeedBlur.value = 0;
    g.uCamNear.value = cam.near;
    g.uCamFar.value = cam.far;
    renderer.setRenderTarget(null);
    this.grade.render(renderer);
    if (gains) g.uFan.value.forEach((f, i) => (f.z = gains[i]));
    return true;
  }
}
