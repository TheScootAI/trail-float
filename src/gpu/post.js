// The post chain in TSL (src/post.js, whose comments say why each piece is as it is; the same numbers: change both). Pass
// for pass the classic one: the scene multisampled into a half-float target, light shafts at half size, the bloom from a
// quarter down, and one full-size pass, the grade, which adds it all up, tone maps and writes the screen.
// Not three's RenderPipeline and BloomNode: those are five bloom levels from half size, and no shedding.
//
// What this renderer has otherwise, and what is done about it (docs/features/webgpu-port.md):
// - a texture's first row is the picture's top, on both its backends: `uv` runs down here, and so does the sun's place;
// - whatever is drawn to the screen goes through a full-size buffer of its own and one more pass while the renderer has a
//   tone mapping to do: toScreen() turns that off, as RenderPipeline does, and the grade does it;
// - WebGPU has 1 or 4 samples, nothing between: Medium's 2 are 4 there (three takes a 2 for none);
// - WebGPU cannot resolve depth: the fans read the first sample of the multisampled depth, by a shader made for it, so a
//   change of the sample count makes that shader again.
import { RenderTarget, DepthTexture, HalfFloatType, NoToneMapping, ColorManagement, WebGLCoordinateSystem, Vector2, Vector3, Vector4, Matrix4 } from 'three';
import { NodeMaterial, QuadMesh } from 'three/webgpu';
import { Fn, If, Loop, float, ivec2, vec2, vec3, vec4, mat3, mix, step, dot, texture, textureSize, uniform, uniformArray, uv, screenCoordinate, screenSize, renderOutput } from 'three/tsl';
import { SUN, FOG_SUN, rgb, live, owHash, owNoise } from './atmosphere.js';
import { sunDir, shared, FAN_BAND } from '../world/env.js';
import { TIME, BLOOM_FROM } from '../timeofday.js';
import { LOOK2 } from '../styles.js';
import { skyRow } from '../util.js';
import { BLUR_CLEAR, BLUR_REACH } from '../speedblur.js';

const RAYS_DIV = 2; // the shafts' buffer is this many times smaller than the scene each way
const LUMA = vec3(0.2126, 0.7152, 0.0722);

/** A texture read without gradients: every buffer here has one level, and WGSL has no other read inside a branch. */
const at = (t, p) => t.sample(p).level(0);
/** This pixel as the classic shaders number it, from the bottom: the grain falls on the same pixels. */
const pixel = () => vec2(screenCoordinate.x, screenSize.y.sub(screenCoordinate.y));

function pass(name, node) {
  const m = new NodeMaterial();
  m.name = 'ow-post-' + name;
  m.fragmentNode = node;
  m.depthTest = m.depthWrite = m.fog = false;
  return m;
}
const target = () => new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });

// --- light shafts (RAYS_FRAG) --------------------------------------------------------------------------------------------
function raysNode(tScene, uSun, uAspect, uSky, samples) {
  return Fn(() => {
    const round = vec2(uAspect, 1);
    const delta = uSun.sub(uv()).toVar();
    const dist = delta.mul(round).length().toVar();
    delta.mulAssign(float(0.85).div(dist.max(1e-3)).min(1).div(samples));
    const p = uv().add(delta.mul(TIME.raySmooth ? dot(pixel().floor().mod(2), vec2(0.5, 0.25)) : owHash(pixel()))).toVar();
    const acc = vec3(0).toVar();
    const w = float(1).toVar();
    Loop(samples, () => {
      const s = at(tScene, p.clamp(0.001, 0.999)).rgb.toVar();
      // only very bright pixels (sun glow / lit sky) feed the shafts
      let k = dot(s, LUMA).smoothstep(TIME.rayLum[0], TIME.rayLum[1]).mul(w).mul(step(0, p.y)).mul(step(p.y, 1)).mul(step(0, p.x)).mul(step(p.x, 1));
      if (TIME.raySun > 0) k = k.mul(p.sub(uSun).mul(round).length().smoothstep(0, TIME.raySun).oneMinus());
      if (LOOK2) k = k.mul(dot(vec3(p, 1), uSky).smoothstep(-0.02, 0.02)); // (the sky's light only: post.js RAY_SKY)
      acc.addAssign(s.mul(k));
      w.mulAssign(0.955);
      p.addAssign(delta);
    });
    let c = acc.div(samples).mul(rgb(TIME.rayTint));
    if (TIME.rayFade) c = c.mul(dist.smoothstep(0.4, 0.85).oneMinus());
    return vec4(c, 1);
  })();
}
/** What the grade adds of them: at a sunset four taps half a pixel of theirs off on the diagonals, which weigh the march's four offsets alike. */
function readRays(tRays, p) {
  if (!TIME.raySmooth) return at(tRays, p).rgb;
  const o = vec2(0.5).div(vec2(textureSize(tRays, 0))).toVar();
  const x = vec2(o.x, o.y.negate());
  return at(tRays, p.add(o)).rgb.add(at(tRays, p.sub(o)).rgb).add(at(tRays, p.add(x)).rgb).add(at(tRays, p.sub(x)).rgb).mul(0.25);
}

// --- the sun fans of a sunset (fanGlsl, and env.js FAN_GLSL, FAN_SHAPE_GLSL) ---------------------------------------------
const side = new Vector3(0, 1, 0).cross(sunDir).normalize();
const up = new Vector3().crossVectors(sunDir, side).normalize();
const flat = new Vector3(sunDir.x, 0, sunDir.z).normalize();
const vec = (v) => vec3(v.x, v.y, v.z);

/** One sheet's light where the view direction `dir` meets it at height `y` (`qy`: -1 at its bottom, 1 at its top). */
function fanSheet(dir, y, qy, f, time) {
  const seed = f.y;
  const cs = dot(dir, SUN).toVar();
  const r = cs.mul(cs).oneMinus().max(0).sqrt().toVar();
  const ring = vec2(dot(dir, vec(side)), dot(dir, vec(up))).div(r.max(1e-4)).toVar();
  const t = time.mul(0.035);
  const n = owNoise(ring.mul(2.6).add(vec2(seed.add(t), seed.sub(t)))).mul(0.6).add(owNoise(ring.mul(7).add(vec2(seed.negate(), seed.add(t.mul(1.6))))).mul(0.4));
  const fall = cs.max(0).pow(2.5).mul(r.smoothstep(0.03, 0.2)).mul(cs.smoothstep(0.56, 0.8));
  return n.smoothstep(0.42, 0.75).add(0.12).mul(fall).mul(f.z).mul(y.smoothstep(f.w.add(0.3), f.w.add(3.5))).mul(qy.smoothstep(0.75, 1).oneMinus());
}
/** `u` the fans' uniforms; `clipZ` a depth as this backend's clip space has it. */
function fanLight(u, clipZ) {
  return Fn(([p]) => {
    // (by texel: r188 sizes a multisampled texture in a variable it never sets when `sample` is called in a function)
    const size = vec2(textureSize(u.tDepth)).toVar();
    const depth = u.tDepth.load(ivec2(p.mul(size).floor().clamp(vec2(0), size.sub(1)))).x;
    const v = u.projInv.mul(vec4(p.x.mul(2).sub(1), p.y.mul(2).oneMinus(), clipZ(depth), 1)).toVar();
    const seen = v.xyz.div(v.w).toVar(); // the scene's point in view space
    const far = seen.length().toVar();
    const dir = mat3(u.camWorld).mul(seen).normalize().toVar();
    const k = dot(dir, vec(flat)).toVar();
    const a = float(0).toVar();
    If(k.greaterThan(0.05), () => {
      Loop(u.sheets.length, ({ i }) => {
        const f = u.fan.element(i).toVar(); // distance, seed, gain, base (env.js fanState)
        const t = f.x.div(k).toVar(); // along the ray to the sheet
        const way = dir.mul(t).toVar();
        const qy = way.y.add(6).div(f.x.mul(0.75).add(11)).mul(2).sub(1).toVar(); // (from 6 m below the eye to 0.75 of the distance and 5 m above it)
        If(qy.greaterThanEqual(-1).and(dot(way, vec(side)).abs().lessThanEqual(f.x.mul(1.7))), () => {
          a.addAssign(fanSheet(dir, u.cam.y.add(way.y), qy, f, live(shared.uTime)).mul(far.div(t).smoothstep(1 - FAN_BAND, 1 + FAN_BAND)));
        });
      });
    });
    return FOG_SUN.mul(a);
  }, { p: 'vec2', return: 'vec3' });
}

// --- bloom (post.js Bloom: UnrealBloomPass's kernels and weights without its finest level) -------------------------------
const BLOOM_FACTORS = [1.0, 0.8, 0.6, 0.4, 0.2];
const BLOOM_KERNELS = [6, 10, 14, 18, 22];
const BLOOM_RADIUS = 0.7;
const BLOOM_THRESHOLD = BLOOM_FROM;
const BLOOM_SKIP = 1;

/** One level's gaussian, one way (`direction`), neighbouring taps merged into bilinear pairs as UnrealBloomPass has them. */
function blurPass(size) {
  const sigma = size / 3;
  const c = Array.from({ length: size + 1 }, (_, i) => (i < size ? (0.39894 * Math.exp((-0.5 * i * i) / (sigma * sigma))) / sigma : 0));
  const pairs = [];
  for (let i = 1; i < size; i += 2) pairs.push([(i * c[i] + (i + 1) * c[i + 1]) / (c[i] + c[i + 1]), c[i] + c[i + 1]]);
  const from = texture(null);
  const direction = uniform(new Vector2()); // one texel, this way
  const m = pass('blur' + size, Fn(() => {
    const sum = at(from, uv()).rgb.mul(c[0]).toVar();
    for (const [offset, weight] of pairs) {
      const o = direction.mul(offset).toVar();
      sum.addAssign(at(from, uv().add(o)).rgb.add(at(from, uv().sub(o)).rgb).mul(weight));
    }
    return vec4(sum, 1);
  })());
  return Object.assign(m, { from, direction });
}

class Bloom {
  /** `seen(p)`: the picture the bloom is taken from, at a point */
  constructor(strength, seen) {
    const n = 5 - BLOOM_SKIP;
    this.bright = target();
    this.h = Array.from({ length: n }, target);
    this.v = Array.from({ length: n }, target);
    this.out = target();
    this.blur = BLOOM_KERNELS.slice(BLOOM_SKIP).map(blurPass);
    const w = BLOOM_FACTORS.map((f) => 3 * strength * (f * (1 - BLOOM_RADIUS) + (1.2 - f) * BLOOM_RADIUS));
    const used = w.slice(BLOOM_SKIP);
    used[0] += w.slice(0, BLOOM_SKIP).reduce((a, b) => a + b, 0); // (a dropped level's goes to the next)
    this.texel = uniform(new Vector2()); // one scene pixel
    const tap = Fn(([p]) => {
      const c = seen(p);
      return c.mul(dot(c, LUMA).smoothstep(BLOOM_THRESHOLD, BLOOM_THRESHOLD + 0.01));
    }, { p: 'vec2', return: 'vec3' });
    const by = (x, y) => tap(uv().add(this.texel.mul(vec2(x, y))));
    this.brightMat = pass('bright', vec4(BLOOM_SKIP ? by(-1, -1).add(by(1, -1)).add(by(-1, 1)).add(by(1, 1)).mul(0.25) : tap(uv()), 1));
    this.composite = pass('bloom', vec4(this.v.map((r, i) => at(texture(r.texture), uv()).rgb.mul(used[i])).reduce((a, b) => a.add(b)), 1));
  }

  /** @param width, height: the scene's buffer */
  setSize(width, height) {
    let x = Math.round(width / 2);
    let y = Math.round(height / 2);
    this.sizes = [];
    for (let i = 0; i < 5; i++) {
      const k = i - BLOOM_SKIP;
      if (k >= 0) {
        this.h[k].setSize(x, y);
        this.v[k].setSize(x, y);
        this.sizes[k] = [1 / x, 1 / y];
        if (k === 0) {
          this.bright.setSize(x, y);
          this.out.setSize(x, y);
        }
      }
      x = Math.max(1, Math.round(x / 2));
      y = Math.max(1, Math.round(y / 2));
    }
    this.texel.value.set(1 / width, 1 / height);
  }

  /** @param draw (material, target) => draws it */
  render(draw) {
    draw(this.brightMat, this.bright);
    let input = this.bright;
    this.blur.forEach((m, i) => {
      m.from.value = input.texture;
      m.direction.value.set(this.sizes[i][0], 0);
      draw(m, this.h[i]);
      m.from.value = this.h[i].texture;
      m.direction.value.set(0, this.sizes[i][1]);
      draw(m, this.v[i]);
      input = this.v[i];
    });
    draw(this.composite, this.out);
  }
}

// --- the grade (GRADE_FRAG) ----------------------------------------------------------------------------------------------
/** The speed edge blur: taps along the line to the centre, jittered per pixel, none in the clear middle; of the scene only. */
function zoomBlur(c, tScene, uSpeedBlur, uAspect) {
  const p = uv().sub(0.5);
  If(uSpeedBlur.greaterThan(0), () => {
    const q = vec2(uAspect, 1);
    const m = p.mul(q).length().div(q.length().mul(0.5)).smoothstep(BLUR_CLEAR, 1).toVar(); // (0 at the centre, 1 in a corner)
    If(m.greaterThan(0), () => {
      const j = dot(pixel(), vec2(0.06711056, 0.00583715)).fract().mul(52.9829189).fract().toVar();
      const reach = p.mul(uSpeedBlur.mul(m).mul(-BLUR_REACH)).toVar();
      const acc = vec3(c).toVar();
      const sum = float(1).toVar();
      Loop({ start: 1, end: 6, type: 'int', condition: '<=' }, ({ i }) => {
        const t = float(i).sub(j).div(6).toVar();
        const w = t.mul(-0.7).add(1).toVar();
        acc.addAssign(at(tScene, uv().add(reach.mul(t))).rgb.mul(w));
        sum.addAssign(w);
      });
      c.assign(acc.div(sum));
    });
  });
}
/** Cool shade, warm highlights: the day's gentle one, or a sunset's own (TIME.grade). */
function splitTone(c, l) {
  const G = TIME.grade;
  if (!G) return mix(vec3(l), mix(c.mul(vec3(0.96, 1, 1.05)), c.mul(vec3(1.04, 1, 0.95)), l.smoothstep(0.05, 0.9)), 1.07);
  return mix(vec3(l), mix(c.mul(rgb(G[0])), c.mul(rgb(G[1])), l.smoothstep(0.02, 0.55)), G[2]).mul(mix(float(1 - G[3]), float(1 + G[3]), l.smoothstep(0, 0.45)));
}

export class Post {
  /** @param env the Environment: at a sunset its sun fans are drawn here, not as meshes */
  constructor(renderer, scene, camera, quality, env = null) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.webgpu = !!renderer.backend.isWebGPUBackend;
    const size = renderer.getDrawingBufferSize(new Vector2());
    this.msaa = quality.msaa;
    this.sceneRT = new RenderTarget(size.x, size.y, { type: HalfFloatType, samples: this._samples(quality.msaa), resolveDepthBuffer: false });
    // only the resolved picture is read: the samples need never leave a phone's tile memory (nor have any of the main one)
    this.sceneRT.storeMultisampledColorBuffer = this.sceneRT.storeMultisampledDepthBuffer = false;
    this.fanEnv = env && env.fanSheets && env.fanSheets.length ? env : null;
    this.fans = null;
    const tScene = texture(this.sceneRT.texture);
    const uRays = uniform(0);
    this.u = { rays: uRays, bloom: uniform(0), speed: uniform(0), speedBlur: uniform(0), aspect: uniform(size.x / Math.max(1, size.y)), sun: uniform(new Vector2()), rayAspect: uniform(1), sky: uniform(new Vector3()) };
    let fan = null;
    if (this.fanEnv) {
      this.sceneRT.depthTexture = new DepthTexture(size.x, size.y);
      this.sceneRT.resolveDepthBuffer = this.sceneRT.storeMultisampledDepthBuffer = true;
      const sheets = this.fanEnv.fanSheets.map(() => new Vector4());
      this.fans = { sheets, fan: uniformArray(sheets, 'vec4'), tDepth: texture(this.sceneRT.depthTexture), projInv: uniform(new Matrix4()), camWorld: uniform(new Matrix4()), cam: uniform(new Vector3()) };
      fan = fanLight(this.fans, renderer.coordinateSystem === WebGLCoordinateSystem ? (z) => z.mul(2).sub(1) : (z) => z);
      this.fanEnv.useFanPost();
    }
    this.raysRT = null;
    if (quality.rays) {
      this.raysRT = target();
      this.rays = pass('rays', raysNode(tScene, this.u.sun, this.u.rayAspect, this.u.sky, quality.rays));
    }
    const tRays = this.raysRT && texture(this.raysRT.texture);
    this.bloom = quality.bloom
      ? new Bloom(TIME.bloom, (p) => {
          const c = at(tScene, p).rgb.toVar();
          if (tRays) {
            If(uRays.greaterThan(0), () => {
              c.addAssign(at(tRays, p).rgb.mul(uRays));
            });
          }
          if (fan) c.addAssign(fan(p));
          return c;
        })
      : null;
    const graded = Fn(() => {
      const c = at(tScene, uv()).rgb.toVar();
      zoomBlur(c, tScene, this.u.speedBlur, this.u.aspect);
      if (fan) c.addAssign(fan(uv()));
      if (tRays) {
        If(uRays.greaterThan(0), () => {
          c.addAssign(readRays(tRays, uv()).mul(uRays));
        });
      }
      if (this.bloom) {
        If(this.u.bloom.greaterThan(0), () => {
          c.addAssign(at(texture(this.bloom.out.texture), uv()).rgb);
        });
      }
      const p = uv().sub(0.5);
      c.mulAssign(this.u.speed.mul(0.18).add(0.34).mul(dot(p, p).smoothstep(0.12, 0.62)).oneMinus());
      return vec4(splitTone(c, dot(c, LUMA).toVar()).max(0), 1);
    })();
    const out = renderOutput(graded, renderer.toneMapping, renderer.outputColorSpace);
    out.premultipliedAlpha = false; // (it is opaque)
    this.grade = pass('grade', out);
    // the shaders that read the depth are other shaders for a multisampled one
    if (fan) for (const m of [this.grade, this.bloom && this.bloom.brightMat]) if (m) m.customProgramCacheKey = () => m.type + m.uuid + this.sceneRT.samples;
    this.quad = new QuadMesh(null);
    this.raysOn = true;
    this.raysShare = 1; // (less at the ring world: main.js)
    this.bloomOn = true;
    this.blurOn = true;
    this._v = new Vector3();
    this._draw = (m, to) => {
      this.renderer.setRenderTarget(to);
      this.quad.material = m;
      this.quad.render(this.renderer);
    };
    this._size(size.x, size.y);
  }

  /** The samples a preset's count means here. */
  _samples(n) {
    return this.webgpu && n > 0 ? 4 : n;
  }

  _size(w, h) {
    this.sceneRT.setSize(w, h);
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
    this.u.aspect.value = w / Math.max(1, h);
    this._size(Math.floor(w * pixelRatio), Math.floor(h * pixelRatio));
  }

  /** Change the scene target's multisampling at run time (0 = none). */
  setSamples(samples) {
    samples = this._samples(samples);
    if (this.sceneRT.samples === samples) return;
    this.sceneRT.samples = samples;
    this.sceneRT.dispose(); // three makes it again with the new sample count on next use
    if (this.fans) {
      this.grade.needsUpdate = true;
      if (this.bloom) this.bloom.brightMat.needsUpdate = true;
    }
  }

  /** Give up effects to keep the frame rate (adapt.js): speed blur, shafts, bloom, anti-aliasing, in that order. 0 restores all. */
  setShed(shed) {
    this.blurOn = shed < 1;
    this.raysOn = shed < 2;
    this.bloomOn = shed < 3;
    this.setSamples(shed < 4 ? this.msaa : 0);
  }

  /** Draw to the screen as it is, with no buffer and pass of the renderer's own before it. */
  _toScreen(m) {
    const r = this.renderer;
    const { toneMapping, outputColorSpace } = r;
    r.toneMapping = NoToneMapping;
    r.outputColorSpace = ColorManagement.workingColorSpace;
    this._draw(m, null);
    r.toneMapping = toneMapping;
    r.outputColorSpace = outputColorSpace;
  }

  /** @param speedFactor 0..1, tightens the vignette at speed   @param speedBlur 0..1, the edge blur (speedblur.js) */
  render(dt, speedFactor, speedBlur = 0) {
    const u = this.u;
    const cam = this.camera;
    // a frame of three's own for every picture: it poses the skinned riders, draws the shadow map and takes a light's colour
    // once a frame, and by itself counts display frames, so a second picture in one (the tools' t.run, t.view) kept the first's
    this.renderer.updateFrame();
    this.renderer.setRenderTarget(this.sceneRT);
    this.renderer.render(this.scene, cam);
    if (this.fans) {
      const f = this.fans;
      this.fanEnv.fanState(cam).forEach((s, i) => f.sheets[i].set(s.dist, s.seed, s.gain, s.base));
      f.projInv.value.copy(cam.projectionMatrixInverse);
      f.camWorld.value.copy(cam.matrixWorld);
      f.cam.value.setFromMatrixPosition(cam.matrixWorld);
    }
    let rays = 0;
    if (this.rays && this.raysOn) {
      const facing = cam.getWorldDirection(this._v).dot(sunDir);
      rays = facing > 0.05 ? Math.min(1, (facing - 0.05) * 2.2) * TIME.rays * this.raysShare : 0;
      if (rays > 0) {
        this._v.copy(cam.position).addScaledVector(sunDir, 1000).project(cam); // the sun on screen
        u.sun.value.set(this._v.x * 0.5 + 0.5, 0.5 - this._v.y * 0.5);
        u.rayAspect.value = cam.aspect;
        skyRow(cam, u.sky.value, true);
      }
      if (rays > 0 || !this._raysMade) this._draw(this.rays, this.raysRT); // (once at the start whichever way we look: no pipeline is made mid-ride)
      this._raysMade = true;
    }
    u.rays.value = rays;
    u.bloom.value = 0;
    if (this.bloom && this.bloomOn) {
      this.bloom.render(this._draw);
      u.bloom.value = 1;
    }
    u.speed.value = speedFactor;
    u.speedBlur.value = this.blurOn ? speedBlur : 0;
    this._toScreen(this.grade);
  }
}
