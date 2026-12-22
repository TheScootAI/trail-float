// Memory wins (docs/features/memory-budget.md, "Memory wins"): CPU copies that are dead weight once the GPU
// has its own are let go after the upload (the characters' decoded ImageBitmaps, the sign atlas's canvas, the
// grown trees' geometry arrays), and a lost WebGL context is refilled from what is kept (main.js restoreGraphics).
// One switch for the lot: MEMWINS, or ?memwins=0 / ?memwins=1 for one page (not remembered), so a build can be
// compared with and without. Pure: no three.js, no DOM (tests/memwins.test.mjs). Below them, what the new renderer needs help with.

/** On unless a page says otherwise. */
export const MEMWINS = true;

/** Whether the memory wins are on for a page with these URL parameters (a URLSearchParams, or anything with get()). */
export function memwinsOn(params, fallback = MEMWINS) {
  const v = params && params.get ? params.get('memwins') : null;
  if (v == null) return fallback;
  const s = String(v).trim().toLowerCase();
  if (s === '' || s === '1' || s === 'on' || s === 'true' || s === 'yes') return true;
  if (s === '0' || s === 'off' || s === 'false' || s === 'no') return false;
  return fallback;
}

/**
 * The switch for this page (main.js sets `on` before anything is built) and what has been let go so far, in bytes
 * (bitmaps: width x height x 4; the sign canvas: its backing store; trees: the typed arrays' byteLength).
 * `restores` counts lost contexts refilled, `lost` contexts lost.
 */
export const memwins = { on: false, freed: { bitmaps: 0, signCanvas: 0, treeArrays: 0 }, closed: 0, restores: 0, lost: 0 };

/**
 * Let a shared thing go once every user of it has been uploaded. `items` are the users (textures), `keyOf(item)`
 * the thing they share (a texture's Source, whose data is the ImageBitmap; null: never let go), `release(key)`
 * frees it. Returns `uploaded(item)`, to call after each upload (three's texture.onUpdate): true when that upload
 * was the last one its key waited for and the key was released. Later calls for a released key do nothing (a
 * re-upload after a lost context arms a new tracker: track again).
 */
export function releaseAfterUpload(items, keyOf, release) {
  const waiting = new Map(); // key -> Set of items not uploaded yet
  for (const it of items) {
    const k = keyOf(it);
    if (k == null) continue;
    let s = waiting.get(k);
    if (!s) waiting.set(k, (s = new Set()));
    s.add(it);
  }
  return (it) => {
    const k = keyOf(it);
    const s = k == null ? null : waiting.get(k);
    if (!s || !s.delete(it) || s.size) return false;
    waiting.delete(k);
    release(k);
    return true;
  };
}

/** Bytes a decoded image of w x h holds (RGBA8, no mipmaps: what an ImageBitmap or a canvas backing store costs). */
export const imageBytes = (w, h) => Math.max(0, w | 0) * Math.max(0, h | 0) * 4;

// --- three's new renderer (src/gpu/; docs/features/webgpu-port.md, package "device") ---------------------------------------
// What WebGLRenderer did by itself, or could do, and WebGPURenderer (r188) does not, on either of its backends. Each takes the
// initialised renderer and changes one method of one of its private managers; tests/memwins.test.mjs holds three to the shape
// they rely on. Installed whatever ?memwins says: a ground tile was freed on its upload before there was a switch.

/**
 * attribute.onUpload(callback): never called there, so ground tiles and grown trees kept their CPU arrays. Called here once
 * the GPU buffer is made and counted (renderer.info). A callback lets the array go by setting it null; this renderer goes on
 * asking an attribute what KIND of array it has (each new pass, target or cache key), so an empty one of the same kind is
 * put in its place. The attribute's count and itemSize are its own fields and stay.
 */
export function callUploads(renderer) {
  const attributes = renderer._attributes;
  const update = attributes.update;
  attributes.update = function (attribute, type) {
    const first = !this.has(attribute);
    update.call(this, attribute, type);
    if (!first || !attribute.array) return;
    const Kind = attribute.array.constructor; // (after the upload: three may have widened it)
    attribute.onUploadCallback?.(); // (an interleaved one has none)
    if (!attribute.array) attribute.array = new Kind(0);
  };
}

/**
 * A geometry thrown away takes what three keeps for drawing it along: its "render objects" (one for each mesh, material and
 * pass, with a uniform buffer and the mesh itself) sit in a set until the mesh or the material says `dispose`, and a plain
 * Mesh has no dispose(). Every ground tile, water cell and rut strip ridden past stayed for good.
 * Not when the mesh has moved on to another geometry already: that render object lives on with it.
 */
export function dropWithGeometry(renderer) {
  const objects = renderer._objects;
  const create = objects.createRenderObject;
  objects.createRenderObject = function (...args) {
    const o = create.apply(this, args);
    const own = o.onGeometryDispose;
    const both = () => {
      own();
      if (o.object.geometry === o.geometry) o.dispose();
    };
    // (three adds, moves and removes its listener by this property: setGeometry, dispose)
    o.geometry.removeEventListener('dispose', own);
    o.onGeometryDispose = both;
    o.geometry.addEventListener('dispose', both);
    return o;
  };
}

/**
 * Shaders and pipelines stay once made. three counts who uses each and throws it away with the last (the last bridge behind
 * the rider, the last deer), so the next bridge was built all over again, in the frame it came into view. There are a few
 * dozen kinds of thing in the world and they come round for the whole ride.
 */
export function keepShaders(renderer) {
  const nodes = renderer._nodes;
  const state = nodes._createNodeBuilderState;
  nodes._createNodeBuilderState = function (builder) {
    const s = state.call(this, builder);
    s.usedTimes++;
    return s;
  };
  const backend = renderer.backend;
  const make = backend.createRenderPipeline;
  backend.createRenderPipeline = function (o, promises) {
    const p = o.pipeline;
    p.usedTimes++;
    p.vertexProgram.usedTimes++;
    p.fragmentProgram.usedTimes++;
    return make.call(this, o, promises);
  };
}

/**
 * Nothing is left out of a picture: three does not draw a thing whose pipeline was asked for ahead (drawUnseen) and is not
 * finished, and says nothing. A mushroom field reached by Start at stood without its ground for seconds. A frame of the game
 * waits for it instead, as WebGLRenderer does; drawUnseen's own picture, which nobody sees, leaves it out.
 */
export function neverSkip(renderer) {
  const pipelines = renderer._pipelines;
  const { backend } = renderer;
  const isReady = pipelines.isReady;
  pipelines.isReady = function (o) {
    if (isReady.call(this, o)) return true;
    const p = this.get(o).pipeline;
    if (Object.hasOwn(this, 'updateForRender') || !p || backend.get(p).error) return false; // (warming, or it cannot be built: three has said why)
    if (backend.isWebGPUBackend) backend.pipelineUtils.createRenderPipeline(o, null); // (the same again, now: the one asked for takes its place when it comes)
    else backend._completeCompile(o, p); // (WebGL 2: wait for the link)
    return isReady.call(this, o);
  };
}

/** All of it: src/gpu/index.js, once the renderer is ready and before anything is drawn. */
export function installDevice(renderer) {
  callUploads(renderer);
  dropWithGeometry(renderer);
  keepShaders(renderer);
  neverSkip(renderer);
}

/**
 * Build the shaders and pipelines of things not seen yet, both passes, so that nothing is built in the frame they come into
 * view: draw `groups` (Object3Ds; one not in `scene` yet, or part of such a one, stands in it for this draw only) once into `target`, the one the game draws its scene into, whose picture
 * the next frame covers. three's compileAsync leaves the shadow pass out and skips what the camera does not see.
 * The rest of the scene stays out by a layer of its own: only the groups and the lights are on it. Counts of 0 are fine (a
 * layer of plants with none about: its pipeline is made, nothing is drawn). The node materials are turned into shaders here
 * and now (the caller's idle time); the driver's part runs beside the game: the promise is done when it is. `now`: the driver's
 * part in line too, for what the very next frame shows (behind a fade or the loading screen).
 */
export const WARM_LAYER = 30;
export function drawUnseen(renderer, scene, camera, groups, target, now = false) {
  const pipelines = renderer._pipelines;
  const jobs = [];
  const cam = camera.clone(); // (three draws a shadow map once a frame for each camera)
  cam.layers.set(WARM_LAYER);
  const lights = [];
  scene.traverse((o) => o.isLight && (lights.push([o, o.layers.mask]), o.layers.enable(WARM_LAYER)));
  const things = [];
  const top = (o) => (o.parent ? top(o.parent) : o);
  const guests = [...new Set(groups.map(top))].filter((o) => o !== scene);
  for (const g of guests) scene.add(g);
  for (const g of groups) {
    for (let p = g; p; p = p.parent) if (!p.visible) things.push([p, p.layers.mask, false, p.frustumCulled]), (p.visible = true);
    g.traverse((o) => {
      things.push([o, o.layers.mask, o.visible, o.frustumCulled]);
      o.layers.enable(WARM_LAYER);
      o.visible = true;
      o.frustumCulled = false;
    });
  }
  const was = renderer.getRenderTarget();
  if (!now) {
    pipelines.updateForRender = function (o) {
      this.getForRender(o, jobs); // (with a list to put its promises on, three asks the driver for them asynchronously)
    };
  }
  try {
    renderer.updateFrame(0);
    renderer.setRenderTarget(target || renderer._getFrameBufferTarget());
    renderer.render(scene, cam);
    renderer.updateFrame(0); // (the shadow map it left has only these in it)
  } finally {
    delete pipelines.updateForRender;
    renderer.setRenderTarget(was);
    for (const [o, mask] of lights) o.layers.mask = mask;
    for (const [o, mask, visible, culled] of things.reverse()) (o.layers.mask = mask), (o.visible = visible), (o.frustumCulled = culled);
    for (const g of guests) scene.remove(g);
  }
  return Promise.all(jobs);
}

// A lost WebGPU device (a phone short of memory, a driver that reset, a tab long in the background) cannot be given back:
// three makes its device once and every module holds the renderer. The page loads again and the ride goes on from where it was.
export const LOST_GAP = 60000; // ms: a second loss this soon after the first is not bad luck

/** What to do about a lost device: `last` { at (ms), n } of the loss before it (null: none), `now` (ms). */
export function lostPlan(last, now) {
  const n = last && now - last.at < LOST_GAP ? last.n + 1 : 1;
  // first the same again, then three's WebGL 2 backend (less asked of the driver), then stop: never a loop of reloads
  return { n, do: n === 1 ? 'again' : n === 2 ? 'fallback' : 'stop' };
}

/** The ride as a line of text for sessionStorage, and back (null: not one, or older than ten minutes). */
export const RESUME_AGE = 600000;
export function packRide(ride, now) {
  return JSON.stringify({ v: 1, at: now, ...ride });
}
export function unpackRide(text, now) {
  try {
    const r = JSON.parse(text);
    if (!r || r.v !== 1 || !Number.isFinite(r.s) || !(now - r.at < RESUME_AGE)) return null;
    return r;
  } catch {
    return null;
  }
}
