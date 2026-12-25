import { sideTrailAt, sceneAt, sideWarm, SCENE_SOLIDS, SCENE_CABINS } from './world/sidetrailplan.js';
import { DESTS } from './world/destplan.js';
import { Destinations } from './world/destinations.js';
import * as THREE from 'three';
import { pickQuality, renderRatio, saveQuality } from './quality.js';
import { applyControls, varialOn, STEER_KEY, normaliseSteer } from './controls.js';
import { Environment, installShaderPatches, shared } from './world/env.js';
import { RingWorld } from './world/ringworld.js';
import { RING_TILT, ringNear, ringWood } from './world/ringplan.js';
import { kit } from './gpu/kit.js';
import { openGpu } from './gpu/index.js';
import { Terrain, makeTerrainMaterial, GROUND_LAYERS } from './world/terrain.js';
import { trailAhead, trailDX, trailX, nearestTrail, placeAt, setCourse, setSection, setTutorialField, setWood, LOOKOUTS, PLACE_PERIOD, surfaceHeight, trailLength } from './world/land.js';
import { setTripDebug, tripZone, tripAt, trailTrips, tripState } from './world/tripplan.js';
import { giantGeometry } from './world/mushrooms.js';
import { pickCourse } from './course.js';
import { loadSection, layOwnerHill } from './sectionload.js';
import { TIME, TIME_NAME, ART, saveTime, headlightWanted, headlightLevel, BEAM, AUTORIDE_KEY, autoRide } from './timeofday.js';
import { STYLE_NAME, DEFAULT_STYLE, KIT, CLEAR_LIGHT, LOOK2 } from './styles.js';
// (the page says which art style it is in, for a style's own menu and HUD colours in index.html: html[data-style='...'].
// Original, the only style that can be had now, has none.)
if (STYLE_NAME !== DEFAULT_STYLE) document.documentElement.dataset.style = STYLE_NAME;
else delete document.documentElement.dataset.style;
if (LOOK2) document.documentElement.dataset.look = '2'; // (index.html: the HUD's edge against a bright sky)
// (the Pixar style's own objects, docs/features/style-pixar.md. Imported statically: a dynamic import makes a second
// chunk that asks for app.js without the entry's ?v= query, and the browser then runs the whole game twice.)
import { toonTrees } from './toon/trees.js';
import { toonProps } from './toon/props.js';
import { toonSkin } from './toon/character.js';
// (the low-poly papercraft's own objects, docs/features/style-lowpoly.md; static for the same reason)
import { lowPolyProps } from './world/lowpoly.js';
import { buildPrototypes, texturesReady, buildPaperPrototype, TREE_DEFS, regrowTreeArrays } from './world/trees.js';
import { TREE_METRICS } from './world/treemetrics.js';
import { downloads, fileName } from './downloads.js';
import { Water, farRange } from './world/water.js';
import { mirror } from './world/watermirror.js';
import { Structures } from './world/structures.js';
import { GreatLakes } from './world/greatlake.js';
import { Signs } from './world/signs.js';
import { Ruts } from './world/ruts.js';
import { Landmarks } from './world/landmarks.js';
import { Skills } from './world/skills.js';
import { Wildlife } from './world/wildlife.js';
import { Traffic } from './world/traffic.js';
import { Adaptive, makeLadder, LowFps, lowFpsText, LOWFPS_MS } from './adapt.js';
import { Forest } from './world/forest.js';
import { GroundCover, loadProps } from './world/groundcover.js';
import { valleyCardsOn } from './world/meadowcards.js';
import { aimOffset, BoardSim, laneOffset, steerToward, trailAim, trailSpeed, SW_HZ, speedScale, worldDt, SPEED_SCALE, SPEED_SCALE_KEY, JUMP_BUFFER, COYOTE, HIT_STOP, VARIAL_SAFE_V, airPace, airStretch, AIR_STRETCH, PRELOAD_HOP } from './rider/physics.js';
import { DrawView } from './rider/drawview.js';
import { makeBoard, poseBoard, setBoardColors, addHeadlight, aimHeadlight, installBeam } from './rider/board.js';
import { GUARD_COLORS, GUARD_FALLBACK, STYLE_KEY, TUNE_KEY, parseTune, serialiseTune, bumperColor, parseStyle, railColor, serialiseStyle, UNLOCK_KEY, parseUnlocks, serialiseUnlocks, ALL_UNLOCKED, isUnlocked } from './boardstyle.js';
import { Stoke, Odometer, SWITCH_MULT, SIDE_TRAIL_MULT as SIDE_MULT, distText, pointsText, readFrame, newFrame } from './stoke.js';
import { findAt, findsOn, hintFor } from './world/finds.js';
import { FindMeshes } from './world/findmeshes.js';
import { skillLocal, trailSkills } from './world/skillplan.js';
import { Workshop, restAngle } from './workshop.js';
import { musicTarget } from './menumusic.js';
import { GOOFY, offStyleOf, Rider } from './rider/rider.js';
import { disposeSkin, fetchSkinFile, parseSkin, rehydrateSkin, skinClosed } from './rider/skin.js';
import { drawUnseen, memwins, memwinsOn, packRide, unpackRide } from './memwins.js';
import { BUILT_IN, Built, Picks, prefetchAllowed, prefetchOrder } from './riderload.js';
import { Friends } from './rider/friends.js';
import { boardRest } from './rider/stepoff.js';
import { RIDER_SPACE, Taunt } from './rider/buddy.js';
import { PileUp } from './pileup.js';
import { Dust } from './rider/dust.js';
import { ChaseCamera, CAM_VIEWS, loadCamView, saveCamView, ZOOM_PAD, camLag, CAMLAG, CAMLAG_KEY } from './camera.js';
import { Input } from './input.js';
import { Rumble, fallFeel, rutScale } from './rumble.js';
import { PadUI } from './padui.js';
import { Repeat, actionFor } from './padnav.js';
import { VOLUME_KEY, startVolume, stepVolume, volumeLabel } from './volume.js';
import { controlsHelp } from './padnav.js';
import { Hud } from './hud.js';
import { Post } from './post.js';
import { speedBlurTarget, BlurFollower } from './speedblur.js';
import { Sound } from './audio.js';
import { Chatter, HEAR_DIST, rideVoices } from './chatter.js';
import { clamp, damp, smoothstep, wrapAngle } from './util.js';
import { registerServiceWorker } from './offline.js';
import { Ambulance, FOOT_BACK, FOOT_FRONT, FOOT_HALF_W, rideOverLine, rideStats } from './ambulance.js';
import { FALL_NAME, Health, REGEN_MIN_V, damageFor } from './health.js';
import { Rescue } from './world/rescue.js';
import { RideOver } from './rideover.js';
import { SegmentTimer, finishText } from './segments.js';
import { TimesPanel } from './times.js';
import { featureAt, formatStart, nextOccurrence, parseStart, randomStart, startFor, startList, startLabel as checkpointLabel, stepKind } from './checkpoints.js';
import { STEPS, nextStep, backStep, firstStep, toggleFriend, parseFriends, friendsText, startLabel, navFor, cycle } from './menuflow.js';
import { BEATS, HELP, TUT, PLAY, playgroundAt, playgroundSpot, RIDE_MODES, TUTORIAL_RIDER, TUTORIAL_VOICE, Tutorial, controlNames, helperSpot, holdPoints, tutorialAt, tutorialCard, tutorialFieldDef, tutorialFriends, tutorialPlace, tutorialRide, tutorialVoice } from './tutorial.js';

const params = new URLSearchParams(location.search);
// Memory wins (memwins.js; docs/features/memory-budget.md): CPU copies freed after their GPU upload, and a lost WebGL
// context refilled (restoreGraphics). ?memwins=0 turns the lot off for an A/B; the build line says "memwins" when on.
memwins.on = memwinsOn(params);
// How fast the world plays against the wall clock (physics.js SPEED_SCALE, 1.5: a shown 20 mph covers the ground a shown 30
// did; ?speedscale=1 is the old pace). tick() gives the board, the friends and pile-ups
// worldDt(dt); everything a person reads or times (HUD, segment timer, toasts, voices, the reset after a fall, the
// ambulance, poses, the camera's easing) keeps dt, and so do a fall's ragdoll, a board in the air (BoardSim.pace), the
// wildlife and the people on foot and on bikes (the owner:
// "Hikers, animails, bikers, should not be faster.  Other onewheelers would be so they pass by us.": animals(),
// passersby.js `pace`). What reads the board's speed as a physical velocity on the wall
// clock is given v * SCALE (the camera, the planks' rate, the quick stop's time to a stop).
// Trying another pace (the owner: "if I want to tweek it further just to get the feel of the speed, could we just change the
// formula and try it"): ?speedscale=1.35 rides at that and is remembered on this device (so a reload, a new ride and the
// installed app keep it); ?speedscale=default forgets it. The build line says which pace is on whenever it is not SPEED_SCALE.
let savedScale = null;
try {
  if (params.has('speedscale')) {
    const asked = speedScale(params);
    if (asked !== SPEED_SCALE && parseFloat(params.get('speedscale')) === asked) localStorage.setItem(SPEED_SCALE_KEY, String(asked));
    else localStorage.removeItem(SPEED_SCALE_KEY);
  }
  savedScale = localStorage.getItem(SPEED_SCALE_KEY);
} catch (e) {
  // (no storage: the address alone decides)
}
const SCALE = speedScale(params, savedScale);
// Camera lag (camera.js CAMLAG; the owner: "Isn't a technique to have the camera to lag behind a bit?"): ?camlag=2 tries
// another amount and is remembered on this device, ?camlag=0 the old camera, ?camlag=default forgets it. Shown on the build line when not CAMLAG.
let savedLag = null;
try {
  if (params.has('camlag')) {
    const asked = camLag(params);
    if (asked !== CAMLAG && parseFloat(params.get('camlag')) === asked) localStorage.setItem(CAMLAG_KEY, String(asked));
    else localStorage.removeItem(CAMLAG_KEY);
  }
  savedLag = localStorage.getItem(CAMLAG_KEY);
} catch (e) {
  // (no storage: the address alone decides)
}
const CAM_LAG = camLag(params, savedLag);
const quality = pickQuality(params, { touch: navigator.maxTouchPoints > 0 }); // (an iPad says it is a Mac; its touch points give it away)
// The board's headlight at a sunset on High and Ultra (docs/features/headlight.md): decided here, once, because a
// light is baked into every shader program; switched on and off by its intensity only.
const HEADLIGHT = headlightWanted(TIME, quality.name, params);
// More of the ferns and grass stand right beside the tread (the owner, of the trial: "That is better"; docs/features/speed-feel.md).
// On by default; ?speedfx=0 turns it off for comparing (a page global __TF_SPEEDFX === 0 too; any other value leaves it on).
quality.vergeBias = params.get('speedfx') === '0' || globalThis.__TF_SPEEDFX === 0 ? 0 : 0.45;
// The forest thinned away from the trail (forest.js THIN_CURVES; docs/features/graphics-pass.md). ?thin=0 turns it off, ?thin=1 the first pass's curve, for comparing.
quality.thin = params.has('thin') ? +params.get('thin') : undefined;
// Crowded trees thinned and fewer branches over the trail (forest.js CROWD, OVERHANG): ?crowd=0 / ?overhang=0 turn each off (?crowd=0.55 another spacing; the default is 0.7).
quality.crowd = params.has('crowd') ? +params.get('crowd') : undefined;
quality.overhang = params.has('overhang') ? +params.get('overhang') : undefined;
// Drawing in further out and softer (quality.js FAR: plants grow over a longer stretch, small plants keep their meshes
// further, wider LOD bands; docs/features/pop-in.md "Drawing in"): ?popfar=0 the old bands, to compare.
// (?drawin=0: where the plants and bushes came into view until 2026-12-23, ?drawin=lupine:1,near:0.8 other numbers: read in quality.js, COVER_FAR)
if (params.get('popfar') === '0') quality.popfar = false;
else if (/^(\w+:[\d.]+,?)+$/.test(params.get('popfar') || '')) quality.popfar = Object.fromEntries(params.get('popfar').split(',').filter(Boolean).map((kv) => [kv.split(':')[0], +kv.split(':')[1]])); // (?popfar=smallLod1:1,bandImp:3: try other numbers)
if (/^[\d.]+,[\d.]+,[\d.]+$/.test(params.get('ohtune') || '')) quality.overhangTune = Object.fromEntries(['h', 'spread', 'edge'].map((k, i) => [k, +params.get('ohtune').split(',')[i]])); // (?ohtune=4.5,0.8,0: OVERHANG's h, spread, edge)
// Half the grass objects away from the trail (groundcover.js GRASS_THIN, the preset's grassKeep). ?grass=1 the old amount, ?grass=0.6 another share.
if (params.has('grass') && +params.get('grass') > 0) quality.grassKeep = Math.min(1, +params.get('grass'));
if (params.has('grassnear') && +params.get('grassnear') > 0) quality.grassNear = Math.min(1, +params.get('grassnear')); // ?grass=1&grassnear=1 the old amount (before 2026-12-17)
if (/^[\d.]+,[\d.]+$/.test(params.get('grassthin') || '')) quality.grassThin = params.get('grassthin').split(',').map(Number); // (?grassthin=2.2,7: the ramp, m from the dirt)
if (/^[\d.]+,[\d.]+$/.test(params.get('grassgrow') || '')) quality.grassGrow = params.get('grassgrow').split(',').map(Number); // (?grassgrow=0.4,0.15: how the kept ones grow)
const course = pickCourse(params); // always the endless trail (the owner removed the pick; course.js)
setCourse(course); // before anything samples the world
// The mushroom trip (world/tripplan.js, docs/features/mushroom-trip.md), for testing: ?trip=1 lays its field just ahead
// of the start (?z=, else the trailhead) in place of the world's own, ?trip=0 none at all; ?tripscale=<n> how many
// times its smallest size the mushrooms grow by the gate (TRIP_GROW 2: 8 to 40 cm; 30 previews HUGE, with no collider).
if (params.get('trip') === '1') setTripDebug({ at: +(params.get('z') || 0) + 40 });
else if (params.get('trip') === '0') setTripDebug('off');
if (+params.get('tripscale') > 0) quality.tripScale = +params.get('tripscale');
// A trail editor section to ride (?section=draft, or ?section=<url of its .json>; sectionload.js, docs/features/editor.md):
// laid over the world here, before anything samples it. Without ?section= nothing here runs and the world is the world.
const section = params.has('section') && course !== 'sidewinder' ? await loadSection(params.get('section')) : null;
// Learn to ride (?tutorial=1: the title screen's Learn to ride row reloads with it; tutorial.js, docs/features/tutorial.md): the
// lesson's own field (no trail, no trees, two rocks and a log: land.js setTutorialField) laid here, far off to the side of the trail,
// before anything samples the world. Without ?tutorial=1 nothing here runs and the world is the world.
const TUTORIAL = params.get('tutorial') === '1' && course !== 'sidewinder' && !section;
if (TUTORIAL) setTutorialField(tutorialFieldDef());
// The owner's hill at z 1780..1840 (sectionload.js OWNER_HILL, docs/features/owner-hill.md): the game's own built-in section,
// on every ordinary ride; not with ?section= (one section at a time), the tutorial or the Sidewinder; ?ownerhill=0 rides without.
const ownerHill = !section && !TUTORIAL && course !== 'sidewinder' && params.get('ownerhill') !== '0' ? layOwnerHill() : null;
// the tutorial's finish card, Redwood or Skyline (leaveTutorial): this page starts a ride at once, with that ride's own rider,
// friends, time and control mode (tutorial.js tutorialRide; the time was read by timeofday.js already). Read once and gone:
// rider, friends and time are never saved as picks (the control mode was saved by leaveTutorial: the player chose it).
let AUTORIDE = null; // ({ rider, friends, time, controls }, or {} from an older page's '1')
try {
  if (!TUTORIAL && sessionStorage.getItem(AUTORIDE_KEY) != null) AUTORIDE = autoRide() || {};
  sessionStorage.removeItem(AUTORIDE_KEY);
} catch {
  /* storage may be unavailable */
}
const hud = new Hud();
const BUILD_TEXT = 'build ' + __BUILD__ + (SCALE !== SPEED_SCALE ? ' · speed x' + SCALE + ' (default x' + SPEED_SCALE + ')' : '') + (CAM_LAG !== CAMLAG ? ' · camlag ' + CAM_LAG : '') + (airStretch(params) !== AIR_STRETCH ? ' · airstretch ' + airStretch(params) : '') + (section && !section.error ? ' · ' + section.summary : '') + (memwins.on ? ' · memwins' : '');
document.getElementById('build').textContent = BUILD_TEXT;
if (section) {
  // what was laid and what was left out, each with its reason: in the console, and a line on the page (tap it away)
  const lines = section.error ? [section.error] : [section.summary, ...section.warnings];
  (section.error || !section.ok ? console.error : console.warn)('[section] ' + lines.join('\n  '));
  if (section.error || section.warnings.length) {
    const note = document.createElement('div');
    note.id = 'sectionNote';
    note.textContent = section.error || `${section.summary}: ${section.warnings.length} note${section.warnings.length > 1 ? 's' : ''} (${section.warnings[0]}${section.warnings.length > 1 ? ' …' : ''}) · tap to hide`;
    note.style.cssText = `position:fixed;left:50%;top:6px;transform:translateX(-50%);z-index:50;max-width:92vw;padding:6px 12px;border-radius:8px;font:13px/1.35 system-ui,sans-serif;color:#fff;background:${section.error || !section.ok ? 'rgba(150,30,20,.92)' : 'rgba(30,30,30,.82)'};cursor:pointer`;
    note.addEventListener('click', () => note.remove());
    document.body.appendChild(note);
    // (a plain note goes at the first tap or key anywhere; an error or a not-ridable verdict stays until it is tapped itself)
    if (!section.error && section.ok) for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => note.remove(), { once: true });
  }
}
// keeps files on the device between visits (public/sw.js); never awaited, silent if refused
const swSeen = registerServiceWorker(params);
// first visit downloads ~22 MB: show that files are arriving, so a slow connection does not look stuck
downloads.onChange = (d) => {
  hud.loadDetail(d.idle ? '' : `${d.loaded} / ${d.total} files`);
  if (d.idle) swSeen();
};
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

const FIXED_STEP = 1 / 120; // physics step (s)
const SMOOTH = params.get('smooth') !== '0'; // draw between the last two physics steps (rider/drawview.js); ?smooth=0: the last one, as before (it judders)
const MAX_DOWN_TIME = 6; // longest wait after a wipe-out before resetting (s)
const SETTLED_DELAY = 0.9; // ...shortened to this once the rider has come to rest
const FADE_MS = 380; // must outlast the #fade CSS transition (0.35 s)
const DEFAULT_RIDER = 'rootbeer';
const RIDER_KEY = 'tf-rider-pick';
const FRIENDS_KEY = 'tf-friends';
const START_KEY = 'tf-start'; // (sessionStorage only, across a reload: a checkpoint is never the default next visit)
const RESUME_KEY = 'tf-resume'; // (sessionStorage, read once) the ride a lost WebGPU device cut off (memwins.js packRide)
const RODE_KEY = 'tf-rode'; // set once a ride has started: the title screen then opens on its last step
const FRIENDS_LIFT = 0.45; // m the camera rides higher with friends along: they are seen over the rider, not hidden behind
if (KIT === 'pixar') BUILT_IN.clear(); // (the Pixar style: the mannequin is a character built like the others)
const RIDER_NAMES = { howlau: 'HowLau' }; // display names that are not the id with a capital first letter
const FRIEND_ORDER = ['howlau', 'gent', 'trooper', 'rootbeer', 'michelle', 'bolt', 'ranger', 'pixie']; // who comes along unless the player says otherwise (the owner: "friends should default to Howlau and Gent")

async function boot() {
  const canvas = document.getElementById('view');
  let gpuLost = (plan) => plan === 'stop' && hud.loadFailed('the device keeps resetting the graphics'); // (while loading; a ride's own is set once there is one)
  const gpu = await openGpu(canvas, params, quality, (plan) => gpuLost(plan)); // the WebGPU renderer (docs/features/webgpu-port.md); null with ?backend=classic: the WebGL one, below
  // Shader patches must be installed before any material compiles.
  if (!gpu) installShaderPatches(quality, { headlight: HEADLIGHT });
  if (!gpu && HEADLIGHT && BEAM) installBeam(THREE.ShaderChunk, BEAM);

  const renderer = gpu || new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.info.autoReset = false; // reset once per frame in frame()
  // A lost WebGL context (a phone or an iPad short of memory, a backgrounded tab). three's own listeners (added first, so
  // they run first) stop drawing and, on a restore, make a new context that re-uploads from the CPU copies; what was freed
  // after its upload (memwins, terrain.js) or lives only on the GPU (render targets) is refilled by restoreGraphics,
  // below. Lost while loading: the page loads again. ?memwins=0: no handler (the build as it was).
  const gl = { down: false, restoring: false, again: false, restore: null }; // down: lost, or restored and not refilled yet (no frame is drawn)
  if (memwins.on) {
    canvas.addEventListener('webglcontextlost', (e) => {
      if (gpu) return; // (src/gpu/index.js starts the page again)
      e.preventDefault();
      memwins.lost++;
      gl.down = true;
      if (gl.restore) gl.restore('lost');
    });
    canvas.addEventListener('webglcontextrestored', () => {
      if (gpu) return;
      if (!gl.restore) return location.reload(); // (lost while loading: start again)
      gl.restore('restored');
    });
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = TIME.exposure; // 1 by day (timeofday.js)

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.12, 1600);
  const env = new Environment(scene, renderer, quality);
  if (gpu) kit.scene(scene, env);

  // Downloads are ordered so the title screen appears as early as possible: tree and
  // ground textures first (the scene cannot be drawn without them), then the rider
  // character and the scanned props, which arrive while the menu is already up.
  // Rider characters (riderload.js; docs/features/rider-loading.md): each file is downloaded once and
  // its bytes kept (a failed one is forgotten, so a later pick tries again); each body (the player,
  // each friend) builds its own instances from them and keeps its last few (`built`, the rest are
  // disposed). The other characters' files are fetched in the background once the title screen is
  // up (prefetchRiders), so a switch finds them here.
  // (Some static hosts refuse to serve .glb, so builds may give the files a suffix.)
  const riderFiles = new Map(); // name -> { p: Promise<ArrayBuffer>, ctrl, low }
  let bootDone = false;
  const slowRiders = +(params.get('slowriders') || 0); // test hook: a pick's download after boot takes this many ms longer
  function riderFile(name, low = false) {
    let f = riderFiles.get(name);
    if (f) {
      if (!low) f.low = false; // a pick needs it now: never abort it
      return f;
    }
    if (!low) {
      // a pick has the line to itself: background fetches, and picks already overtaken, give way
      // (aborted, not timed out: they are fetched again later, in the background or on a pick)
      const wanted = new Set(['player', ...friendBodies()].map((b) => picks.waiting(b)));
      for (const [n, o] of riderFiles) {
        if (o.done) continue;
        if (wanted.has(n)) {
          o.low = false; // (another body is waiting for this one)
          continue;
        }
        riderFiles.delete(n); // (at once: picking it again right away starts afresh)
        o.ctrl.abort();
      }
    }
    const ctrl = new AbortController();
    const slow = bootDone ? slowRiders : 0;
    f = { ctrl, low, done: false };
    if (KIT === 'pixar') {
      // the Pixar style builds every character in code (src/toon/character.js): nothing to download, the "file" is the name
      f.done = true;
      f.p = Promise.resolve(name);
      riderFiles.set(name, f);
      return f;
    }
    f.p = fetchSkinFile(`${import.meta.env.BASE_URL}assets/rider/${name}.glb${import.meta.env.VITE_GLB_SUFFIX || ''}`, { signal: ctrl.signal, priority: low ? 'low' : 'auto' })
      .then((buf) => (slow ? new Promise((r) => setTimeout(() => r(buf), slow)) : buf))
      .finally(() => (f.done = true));
    f.p.catch(() => riderFiles.get(name) === f && riderFiles.delete(name));
    riderFiles.set(name, f);
    return f;
  }
  const builtIn = (name) => BUILT_IN.has(name);
  const picks = new Picks(); // the current pick of each body: the last pick wins, and the Ride button waits for those only
  const built = { player: new Built(3, disposeSkin), friend0: new Built(2, disposeSkin), friend1: new Built(2, disposeSkin) }; // (a third friend's on: friends.onSlot, below)
  const friendBodies = () => Object.keys(built).filter((b) => b !== 'player'); // 'friend0', 'friend1', ... one per friend slot
  const building = new Map(); // body:name -> Promise<Skin>
  /** The character `name` for `body`, built from its file; null when `ticket` was overtaken before it arrived. */
  async function skinFor(body, name, ticket) {
    if (built[body].has(name)) return built[body].get(name);
    await riderFile(name).p;
    if (!picks.current(ticket)) return null; // keep the bytes, skip the build
    const key = body + ':' + name;
    if (!building.has(key)) {
      const p = riderFile(name)
        .p.then(KIT === 'pixar' ? toonSkin : parseSkin)
        .then((s) => (built[body].put(name, s), s))
        .finally(() => building.delete(key));
      building.set(key, p);
    }
    return building.get(key);
  }
  let firstRider = params.get('rider');
  try {
    firstRider = firstRider || localStorage.getItem(RIDER_KEY);
  } catch {
    /* storage may be unavailable */
  }
  if (firstRider === 'you') firstRider = 'rootbeer'; // the owner's rider was first called "You"; honour a saved pick
  if (!document.querySelector(`#riderPick button[data-r="${firstRider}"]`)) firstRider = DEFAULT_RIDER;
  if (TUTORIAL) firstRider = TUTORIAL_RIDER; // the lesson is Pixie's, whatever was picked (never saved: only a tap on a rider saves one)
  else if (AUTORIDE?.rider && document.querySelector(`#riderPick button[data-r="${AUTORIDE.rider}"]`)) firstRider = AUTORIDE.rider; // (the tutorial's Ride the trail: Pixie still)
  // (picks are bound by their data attribute only: the arrows, the Solo chip, FPS and Full screen share their containers)
  const loader = new THREE.TextureLoader();
  const A = import.meta.env.BASE_URL + 'assets/';
  // Clear Light's far ranges: Codex's Blender relief strip (tools/ranges.py), optional; without it the sky has no far range
  // (LOOK2: real terrain instead, tools/ranges_dem.py)
  const rangesDone = CLEAR_LIGHT ? loader.loadAsync(A + (LOOK2 ? 'ranges2.webp' : 'ranges.webp')).then((tex) => {
    tex.wrapS = THREE.RepeatWrapping;
    env.sky.material.uniforms.tRanges.value = tex;
    farRange.value = tex; // (the lakes mirror them)
  }).catch(() => console.warn('far ranges unavailable')) : Promise.resolve();
  const grassCardTexture = KIT === 'lowpoly' ? null : loader.loadAsync(A + 'grass_card.webp'); // (the low-poly's grass is paper, not a card)
  const G = A + (quality.ground === 'lite' ? 'ground/lite/' : 'ground/');
  const groundTextures = KIT === 'lowpoly' ? Promise.resolve(null) /* (the low-poly's ground is drawn in the shader: nothing to download) */ : KIT === 'pixar' ? Promise.resolve(Object.fromEntries(GROUND_LAYERS.map(({ name }) => [name, { col: new THREE.DataTexture(new Uint8Array(4), 1, 1), nrm: new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1) }]))) /* (the Pixar style paints the ground: no photos) */ : Promise.all(
    GROUND_LAYERS.map(async ({ name }) => {
      const [col, nrm] = await Promise.all([loader.loadAsync(`${G}${name}_col.webp`), loader.loadAsync(`${G}${name}_nrm.webp`)]);
      return [name, { col, nrm }];
    }),
  ).then(Object.fromEntries);

  hud.progress(0.05, 'Growing the forest');
  await nextFrame();
  let protos = await buildPrototypes(async (f) => {
    hud.progress(0.05 + f * 0.5);
    await nextFrame();
  });
  if (KIT === 'pixar') protos = toonTrees(protos); // the Pixar style: the same trees, measured the same, drawn as new shapes (src/toon/trees.js)
  hud.progress(0.56, 'Downloading tree textures');
  // With a multisampled scene target, alpha-to-coverage turns the hard cut-out edge of
  // every leaf card into a properly antialiased one (three applies it to alphaTest
  // materials on MSAA render targets too, not only on the canvas).
  if (quality.msaa > 0 && KIT !== 'pixar') for (const p of protos) p.leafMat.alphaToCoverage = p.leafMat0.alphaToCoverage = true;
  if (LOOK2 && quality.msaa > 0) for (const p of protos) p.barkMat.alphaToCoverage = p.barkMat0.alphaToCoverage = true; // (the fade between levels of detail, trees.js COVER_GLSL)
  if (KIT !== 'pixar') await texturesReady(protos); // (the Pixar style draws no photo)
  const forest = new Forest(scene, renderer, protos, quality);
  forest.tripTurn = KIT !== 'lowpoly' && !ART && !TUTORIAL; // a mushroom trip turns the look to Low-poly's paper (tripKit below), unless it is Low-poly already or Cartoon / Pixar (ART: the owner, 2026-12-12, no; they keep their own look); giants in every style

  hud.progress(0.62, 'Laying the trail');
  await nextFrame();
  const terrain = new Terrain(scene, makeTerrainMaterial(await groundTextures, renderer, quality));
  // (the Sidewinder ride starts at its trailhead: the first place is the downhill itself)
  // (a section's ride starts a little before its zone, checkpoints.js LEAD; ?z= and ?start= still win)
  const homeS = TUTORIAL ? tutorialAt(TUT.START).z : course === 'sidewinder' ? placeAt(1).head : section && !section.error ? section.start : 0;
  // Start at a checkpoint (checkpoints.js, docs/features/checkpoints.md): `?start=ruts` / `ruts:2`, or a pick
  // carried over a reload for detail, time or ride (sessionStorage, read once). Never kept in localStorage,
  // so the next visit starts at the trailhead again. `?z=` (metres of trail) still wins.
  let startPick = { kind: 'start', n: 0 };
  {
    let carried = null;
    try {
      carried = sessionStorage.getItem(START_KEY);
      sessionStorage.removeItem(START_KEY);
      localStorage.removeItem(START_KEY);
    } catch {
      /* storage may be unavailable */
    }
    startPick = parseStart(params.get('start')) || parseStart(carried) || startPick;
  }
  let startS = TUTORIAL ? homeS : +(params.get('z') || homeS); // (the tutorial starts where its lesson does, whatever ?z= / ?start= say)
  // ?tripgo[=m] (dev, to look at the mushroom trip's look band): start m of z past the first trip's gate (default -100:
  // just before its entry band); as ?z= does, it wins over ?start=
  const tripGo = params.has('tripgo') && !TUTORIAL ? trailTrips(0, 1e6)[0] : null;
  if (tripGo) startS = Math.max(0, tripGo.g + (params.get('tripgo') === '' ? -100 : +params.get('tripgo') || 0));
  if (TUTORIAL) startPick = { kind: 'start', n: 0 };
  // The ride a lost WebGPU device cut off (gpuLost, below): from where it was, whatever the address says
  let resume = null;
  try {
    resume = TUTORIAL ? null : unpackRide(sessionStorage.getItem(RESUME_KEY), Date.now());
    sessionStorage.removeItem(RESUME_KEY);
  } catch {
    /* storage may be unavailable */
  }
  if (resume) startS = resume.s;
  else if (startPick.kind !== 'start' && !params.get('z') && !tripGo) {
    // (Random: this ride's spot is drawn now, the next ride's when it is reset: freshRide; `spot` is the draw)
    const st = startPick.kind === 'random' ? randomStart(Math.random, homeS) : startFor(startPick.kind, startPick.n, homeS);
    if (st) startS = st.s;
    if (st && startPick.kind === 'random') startPick = { kind: 'random', n: 0, spot: { kind: st.kind, n: st.n } };
    if (!st) startPick = { kind: 'start', n: 0 };
  }
  // The ring world (ringplan.js): only a ride that picked it has the ring, and the wood it is lost behind.
  const ringRide = () => startPick.kind === 'ring' && LOOK2 && !KIT && !ART && !TUTORIAL;
  let wood = ringRide();
  if (wood) setWood(ringWood);
  // (the tutorial's field has no trail: its board stands in the world, tutorial.js tutorialAt; startAt goes with startS)
  let startAt = TUTORIAL ? tutorialAt(TUT.START) : null;
  terrain.update(startAt ? startAt.x : trailX(startS), startS, true);

  hud.progress(0.85, 'Scattering ferns and stones');
  await nextFrame();
  // (the roots across the tread wear the oaks' bark: already downloaded, see groundcover.js rootGeometry)
  const cover = new GroundCover(scene, { grassCard: await grassCardTexture, bark: protos.find((p) => p.name === 'oakA')?.barkMat }, quality);
  cover.tripTurn = forest.tripTurn; // (and its mushrooms, rocks, stumps and logs: groundcover.js TWIN)
  const water = new Water(scene, quality, forest, cover);
  const mirrorDone = LOOK2 ? mirror.learn(renderer, forest, !!gpu).catch((err) => console.warn('water mirror:', err)) : null; // (the trees as the lakes mirror them: read back from the billboards' pictures)
  const structures = new Structures(scene);
  const greatLakes = new GreatLakes(scene, structures.material); // the great lakes' water, boats, dock and birds
  const signs = new Signs(scene); // warning signs before the sharp bends (land.js trailSigns)
  const ruts = new Ruts(scene, terrain.material); // a long steep's ruts, a fine strip over the tread (land.js "Long steeps")
  // deer, a bear, squirrels...: who is where is world/fauna.js; nothing to download, not colliders
  const wildlife = new Wildlife(scene, forest, quality);
  // hikers, bikers, kids on bikes and other onewheelers on the trail: world/passersby.js decides, not colliders
  const traffic = new Traffic(scene, forest);
  traffic.passersby.pace = SCALE; // (people on foot and bikers keep the wall clock, the other onewheelers ride the world's: passersby.js `pace`)
  if (TUTORIAL) {
    // the tutorial's shore is for the lesson: nobody comes along the trail, nobody stands by it, no animals
    traffic.passersby.enabled = false;
    traffic.passersby.postsOn = false;
    wildlife.clear(true);
  }
  // an emptied health meter: the ambulance and the end of the ride (ambulance.js; drawn by world/rescue.js, built only when needed)
  const ambulance = new Ambulance();
  const vanBox = { x: 0, z: 0, yaw: 0, w: FOOT_HALF_W, f: FOOT_FRONT, b: FOOT_BACK }; // its footprint, for the camera's arm
  // --- health (health.js, docs/features/health.md): falls cost health by speed and cause; at 0 the ambulance comes
  const health = new Health();
  if (params.get('health') === 'off') health.enabled = false; // (for comparing: falls cost nothing)
  if (TUTORIAL) health.enabled = false; // (the tutorial: falls cost nothing and no ambulance comes; a fall puts you back where the step began)
  hud.healthOff(!health.enabled);
  // --- pile-ups (pileup.js, docs/features/pileups.md): riding into anyone who is down puts you down too, anyone into anyone
  const pileup = new PileUp();
  if (params.get('pileup') === 'off') pileup.enabled = false; // (for comparing: nobody trips over anybody)
  const pileRiders = [{ id: 'player', sim: null, body: null }, { id: 0, sim: null, body: null }, { id: 1, sim: null, body: null }];
  let lastImpact = 0; // m/s of the last touchdown (onLand): a hard landing's damage goes by it
  let lowPending = false; // "Take it easy" waits until the rider is back up
  // --- segment timing (segments.js, docs/features/segments.md): the player's time through each stretch, in game time; bests in tf-segment-bests
  const segments = new SegmentTimer();
  const segNt = {};
  const trailS = () => nearestTrail(sim.x, sim.z, segNt).s;
  let segToast = null; // a finished segment's line, waiting while a subtitle shows: { text, left (s) }
  /** Riding (tick): the timer one step on; a finished segment's line toasted (retried a few seconds past a subtitle). */
  function stepSegments(dt) {
    if (ambulance.holds) return segments.voidAll(); // (the ambulance has the ride: no run counts)
    // nor on a side trail (world/sidetrailplan.js): it cuts a loop off the main trail, and a best set by the short cut could never be beaten on the trail itself
    if (sideTrailAt(sim.x, sim.z, 2) && Math.abs(nearestTrail(sim.x, sim.z, segNt).d) > 3) return segments.voidAll();
    for (const ev of segments.step(dt, trailS(), sim.distance)) {
      const text = finishText(ev);
      if (text) segToast = { text, left: 4 };
    }
    if (segToast && (hud.toast(segToast.text, 2600) || (segToast.left -= dt) <= 0)) segToast = null;
  }
  // Stoke (stoke.js; docs/features/stoke.md): the player's own points and odometer, and the finds (world/finds.js) that
  // unlock Workshop colours. Personal and local, never the friends'. Only on the endless trail, riding: not the title
  // screen's backdrop, the tutorial, a trail-editor section or the Sidewinder course (findsOn).
  const stoke = new Stoke();
  let odometer = new Odometer(null);
  try {
    odometer = new Odometer(localStorage);
  } catch {
    /* storage may be unavailable */
  }
  const stokeOn = () => state === 'riding' && !TUTORIAL && !section && findsOn() && !ambulance.holds;
  const stokeF = newFrame();
  const stokeSc = { prevS: NaN }; // (readFrame's scratch and the last frame's s)
  const stokeWorld = { nearestTrail, surfaceHeight, sideTrailAt, trailLength, skillLocal };
  let stokeToast = null; // a find's line waiting while a subtitle shows: { text, left (s) }
  let stokeSave = 0; // s of riding until the odometer is saved again
  let groundY = 0; // the board's height when last on the ground (a landing's drop)
  const takenFind = (f) => isUnlocked(f.part, f.hex, unlocks); // (a colour already found: its find lies there no more; ?unlockall=1 still shows them)
  /** Riding (tick): what the board did this frame, to the points; a find within reach picked up. */
  function stepStoke(dt) {
    const f = readFrame(sim, stokeWorld, stokeF, stokeSc, rider.fall.active);
    stoke.mult = sim.travelSign < 0 ? SWITCH_MULT : 1; // riding switch scores 1.25x (stoke.js)
    const ev = stoke.step(dt, f);
    // (the points' changes beside them, under the speed: the owner, "The points should be up under the mph so you know they are happening.")
    if (ev.kind === 'skill' || ev.kind === 'landing') hud.pointsDelta(`+${ev.points} ${ev.label}`, false, 1800);
    else if (ev.kind === 'berm') hud.pointsDelta(`+${ev.points} berm`, false, ev.done ? 1400 : 900);
    // a find within reach: unlocked and saved at once
    const got = f.crashed ? null : findAt(sim.x, sim.z, takenFind);
    if (got) {
      unlocks[got.part].push(got.hex);
      try {
        localStorage.setItem(UNLOCK_KEY, serialiseUnlocks(unlocks));
        boardStyle = parseStyle(localStorage.getItem(STYLE_KEY), openColours()); // (a saved pick of this colour, held back until now, comes back)
        applyBoardStyle();
      } catch {
        /* storage may be unavailable */
      }
      findMeshes.hide(got);
      sound.pickup();
      rumble.play('hop', 0.5);
      stokeToast = { text: `Found: ${got.name} ${got.part === 'rail' ? 'rail guards' : 'bumpers'}: unlocked in the Workshop`, left: 6 };
    }
    if (stokeToast && (hud.toast(stokeToast.text, 3000) || (stokeToast.left -= dt) <= 0)) stokeToast = null;
    if (f.side >= 0 && !stoke.wasSide) hud.toast(`Side trail ×${SIDE_MULT}`, 1600);
    // the end of a destination side trail: once a ride, ARRIVE_POINTS (stoke.js), "Found the pond +200"
    const there = f.crashed ? null : sceneAt(sim.x, sim.z);
    const pts = there ? stoke.arrived(there.id) : 0;
    if (pts) {
      const name = DESTS[there.id].name;
      const text = `Found ${name}  +${pts}`;
      if (stokeToast) hud.toast(text, 2600);
      else stokeToast = { text, left: 4 };
    }
    stoke.wasSide = f.side >= 0;
    if ((stokeSave -= dt) <= 0) {
      stokeSave = 20;
      odometer.save(stoke);
    }
  }
  /** The odometer and best points saved (pause, a new ride, the page hidden). */
  function saveStoke() {
    if (!TUTORIAL && !section) odometer.save(stoke);
  }
  /** The ride's totals for the pause screen: points, distance, side trail, lifetime, best. */
  function stokeLine() {
    const m = hud.metric;
    const side = stoke.sideM >= 10 ? ` (side trail ${distText(stoke.sideM, m)})` : '';
    return `${pointsText(stoke.points)} pts · ${distText(stoke.rideM, m)}${side} · lifetime ${distText(odometer.lifetime(stoke), m)} · best ${pointsText(odometer.bestWith(stoke))} pts`;
  }
  const rescue = new Rescue(scene, traffic);
  // The scanned props are a nicety: they start downloading only now, so they do not
  // compete with the textures above, and the ride never waits for them or fails with them.
  // (the Pixar and low-poly styles draw their own, built here and now: src/toon/props.js, src/world/lowpoly.js)
  const propsDone = (KIT === 'pixar' ? Promise.resolve().then(toonProps) : KIT === 'lowpoly' ? Promise.resolve().then(lowPolyProps) : loadProps(A + 'props/', loader))
    .then((p) => cover.addProps(p))
    .catch((err) => console.warn('scanned props unavailable:', err));
  // Clear Light's lupines (Codex's Blender clump, tools/lupine.py): optional, never waited for by the ride, none in the lesson
  const lupinesDone = CLEAR_LIGHT && !TUTORIAL
    ? fetch(A + 'props/lupine.json').then((r) => r.json()).then((m) => cover.addLupines(m))
        .catch((err) => console.warn('lupines unavailable:', err))
    : Promise.resolve();
  // The Valley meadow plants baked into flower cards (meadowcards.js; off with ?cards=old): after the
  // props, never waited for; the procedural daisies show until they are in.
  const cardsDone = (valleyCardsOn(params) && !KIT ? /* (a style that draws its own objects has no Valley cards) */ propsDone.then(() => Promise.all([loader.loadAsync(A + 'valley_cards.webp'), fetch(A + 'valley_cards.json').then((r) => r.json())])) : Promise.resolve(null))
    .then((c) => c && cover.addMeadowCards(c[0], c[1]))
    .catch((err) => console.warn('meadow cards unavailable:', err));

  // --- rider + board
  const landmarks = new Landmarks(scene, structures.material, quality, renderer); // TV towers, barns, pylons... (land.js trailLandmarks)
  const skills = new Skills(scene, structures.material); // seesaws, skinnies, log rides... in the middle of the trail (world/skillplan.js)
  const destinations = new Destinations(scene, structures.material); // what stands at the end of each destination side trail (world/destplan.js): the pond, the kids camp, the stone circle, Bigfoot's cave, the bear
  const findMeshes = new FindMeshes(scene); // the finds lying on the trail (world/finds.js): unlock Workshop colours
  findMeshes.enabled = !TUTORIAL && !section;
  addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && saveStoke()); // (a phone put away mid-ride keeps its miles)
  const sim = new BoardSim([forest, cover, structures, signs, landmarks, greatLakes, skills, LOOKOUTS, SCENE_SOLIDS, SCENE_CABINS], startS); // (LOOKOUTS: a mountain lookout's bench, rail fence, signpost and cairn, land.js lookoutPlan; SCENE_*: what stands at a side trail's destination, sidetrailplan.js)
  if (startAt) sim.reset(startS, startAt);
  sim.lowTurn = true; // under 10 mph full stick turns less sharply (physics.js lowTurn; the player only)
  const board = makeBoard();
  scene.add(board);
  // the board's resting angle on its tail (the Workshop's: workshop.js), for a rider stepping off at a stop (stepoff.js)
  const REST = restAngle(board).angle;
  const REST_NOSE = restAngle(board, 1).angle; // (... and on its nose: a quick stop riding switch rests on the trailing end, stepoff.js `end`)
  const headlight = HEADLIGHT ? addHeadlight(board, { ...TIME.headlight, ...BEAM }) : null; // (the player's board only)
  let headlightOn = 0; // its level now, 0 to 1 (eased toward headlightLevel in present)
  let headlightShed = false; // the adapt ladder left rung 0 this ride: off until a fresh ride (no pulsing as it probes back up)
  sim.clock = SCALE; // (the windows a rider times by hand keep their wall-clock length: physics.js BoardSim.clock)
  // (and a jump its own clock, BoardSim.pace: AIR_STRETCH 0, the world's, as before the feel pass: the owner, "I am getting
  // way to much air from bonks now."; ?airstretch=1 the feel pass's wall-clock flight; the friends' boards too, below)
  const AIR_PACE = airPace(SCALE, airStretch(params));
  sim.pace = AIR_PACE;
  // game feel (physics.js header "game feel"; docs/features/controls.md "Game feel: buffer, coyote, hit stop"): the player's
  // jump buffer and coyote window, and the bonk's hit stop, in wall seconds. ?buffer= ?coyote= ?hitstop= (0 to 0.5 s; 0 off)
  // try other numbers. The friends' boards keep 0 (BoardSim's default).
  const feelParam = (k, d) => {
    if (!params.has(k)) return d;
    const q = parseFloat(params.get(k));
    return Number.isFinite(q) && q >= 0 && q <= 0.5 ? q : d;
  };
  sim.jumpBuffer = feelParam('buffer', JUMP_BUFFER);
  sim.coyote = feelParam('coyote', COYOTE);
  // a preloaded release with nothing to bonk stands the rider up (physics.js PRELOAD_HOP; the owner: "If I preload and then
  // release without hitting something to bonk, I should just stand back up, not actually ollie.  The board is to heavy for
  // that."); ?preloadhop=1 brings the old ollie back, ?preloadhop=0 forces the stand-up. The friends never preload.
  sim.preloadHop = params.has('preloadhop') ? params.get('preloadhop') === '1' : PRELOAD_HOP;
  const hitStopLen = feelParam('hitstop', HIT_STOP);
  let hitStop = 0; // wall s the player's rider and board still hold their pose (tick)
  const rider = new Rider();
  rider.stepOff.reset({ off: true }); // a ride starts stood beside the board (step-off.md: "they should start in this position when the game starts")
  scene.add(rider.root);

  // Rider character: a rigged model from assets/rider/, or the built-in mannequin.
  const riderButtons = [...document.querySelectorAll('#riderPick button[data-r]')];
  let riderChoice = '';
  let friendsReady = false; // (keepRiderOut may run from setRider before the friends exist)
  // The player's board style from the Workshop (boardstyle.js): rail guards in the rider's own
  // colour unless another was picked, and the bumpers. Friends' boards keep their characters' colours.
  // Colours found on the trail (world/finds.js; docs/features/stoke.md): two starters, the rest locked until found.
  // ?unlockall=1 opens every colour for this page (not saved). A saved pick not yet found shows as the default (the
  // save itself is left alone, so it comes back once found).
  const UNLOCK_ALL = params.get('unlockall') === '1';
  let unlocks = parseUnlocks(null);
  try {
    unlocks = parseUnlocks(localStorage.getItem(UNLOCK_KEY));
  } catch {
    /* storage may be unavailable */
  }
  const openColours = () => (UNLOCK_ALL ? ALL_UNLOCKED : unlocks);
  let boardStyle = parseStyle(null);
  try {
    boardStyle = parseStyle(localStorage.getItem(STYLE_KEY), openColours());
  } catch {
    /* storage may be unavailable */
  }
  // The Workshop's board tuning (boardstyle.js): the pushback warning on or off. A sound / rumble setting only:
  // the sim, its thresholds, the HUD text and a nosedive are the same either way.
  let boardTune = parseTune(null);
  try {
    boardTune = parseTune(localStorage.getItem(TUNE_KEY));
  } catch {
    /* storage may be unavailable */
  }
  // Riders collide (pileup.js collide; the owner: "Then have a setting to make it so riders can collide with other riders to
  // make passing harder."): the Workshop's switch, saved in the tuning; ?collide=1 or 0 overrides it (testing)
  const collideOn = () => (params.has('collide') ? params.get('collide') !== '0' : boardTune.ridersCollide);
  let workshop = null; // built below, once the renderer and the rider exist
  function applyBoardStyle() {
    setBoardColors(board, railColor(boardStyle, riderChoice), bumperColor(boardStyle));
    if (workshop && workshop.isOpen) workshop.show(boardStyle, riderChoice);
  }
  // Riders on their way: the Ride button waits until every character on the ride has arrived, so
  // nobody starts with a mannequin standing in (the owner: "it is weird without them"). Only the
  // current picks count (`picks`): tapping through three riders waits for the last one alone.
  // Meanwhile the preview shows the mannequin in the character's colour, pulsing, and the chip pulses.
  const startBtn = document.getElementById('start');
  // The title screen in steps (menuflow.js): the same screen is the pause screen, where Ride resumes.
  let menuPaused = false;
  let refreshMenu = () => {}; // the steps' names and summary: set up below, once everything it reads exists
  const friendChips = () => document.querySelectorAll('#friendPick button[data-f]');
  let ridersReady = () => {}; // (set below, once the sound exists: see syncVoices)
  function syncStart() {
    if (!picks.pending) ridersReady();
    startBtn.disabled = picks.pending > 0;
    startBtn.textContent = startLabel({ pending: picks.pending, paused: menuPaused });
    const mine = picks.waiting('player');
    const theirs = friendBodies().map((b) => picks.waiting(b));
    for (const b of riderButtons) b.classList.toggle('loading', b.dataset.r === mine);
    for (const b of friendChips()) b.classList.toggle('loading', theirs.includes(b.dataset.f));
    document.getElementById('riderName').classList.toggle('loading', !!mine);
  }
  function setRider(name) {
    riderChoice = name;
    rider.goofy = GOOFY.has(name); // right foot forward for some of them
    rider.offStyle = offStyleOf(name); // how they step off at a stop (Trooper and Bolt: their own way)
    applyBoardStyle(); // a picked rail colour stays; 'Character' follows the rider
    for (const b of riderButtons) b.classList.toggle('sel', b.dataset.r === name);
    if (typeof keepRiderOut === 'function') keepRiderOut();
    refreshMenu();
    const ready = builtIn(name) ? null : built.player.get(name);
    if (ready || builtIn(name)) {
      picks.none('player', name);
      rider.setLoading(null);
      rider.setSkin(ready); // built already: no stand-in at all
      built.player.wear(ready ? name : '');
      syncStart();
      return Promise.resolve();
    }
    const ticket = picks.begin('player', name);
    rider.setSkin(null);
    built.player.wear('');
    rider.setLoading(GUARD_COLORS[name] ?? GUARD_FALLBACK);
    syncStart();
    return skinFor('player', name, ticket)
      .catch((err) => {
        if (!err || err.name !== 'AbortError') console.warn('rider character unavailable, using the mannequin:', err);
        return null; // (aborted: overtaken by a later pick)
      })
      .then((skin) => {
        if (!picks.settle(ticket)) return; // a later pick has overtaken this download
        if (skin) {
          rider.setSkin(skin, true);
          built.player.wear(name);
        } else rider.setLoading(null); // unavailable: the mannequin in its own colours
        syncStart();
      });
  }
  for (const b of riderButtons) {
    b.addEventListener('click', () => {
      setRider(b.dataset.r);
      try {
        localStorage.setItem(RIDER_KEY, b.dataset.r); // remember only what the player picked
      } catch {
        /* storage may be unavailable */
      }
      b.blur(); // so Enter / Space start the ride instead of pressing this button again
    });
  }
  // timber for the bridges and cabins: they are built plain and take their texture when it lands
  const timberDone = (KIT === 'pixar' || KIT === 'lowpoly' ? Promise.resolve() /* (the Pixar and low-poly styles: painted or paper timber, no photo) */ : structures.loadTextures(A + 'structures/', loader)).catch((err) => console.warn('timber textures unavailable:', err));
  const riderDone = setRider(firstRider); // the mannequin stands in until the character arrives
  const chase = new ChaseCamera(camera, forest);
  chase.setView(loadCamView()); // (the camera view picked last time: camera.js CAM_VIEWS; never the zoom)
  chase.speedScale = SCALE;
  chase.lag = CAM_LAG;
  chase.snap(sim);
  const lookDbg = { force: null }; // test hook (__tf.lookDbg.force = true): holds look-back without a button
  // Friends: any number of riders who come along (rider/buddy.js; it was two until 2026-12-05). Tap to add or drop one.
  // None selected is a solo ride.
  // Their characters download after the player's own.
  // (a built character comes back at once; else a promise of { skin }, or null when overtaken: friends.js set)
  // (any number of friends, 2026-12-05: a slot past the first two keeps one built character, not two: memory)
  const friendSlot = (_, i) => built['friend' + i] || (built['friend' + i] = new Built(1, disposeSkin));
  const friends = new Friends(scene, sim.colliders, (name, slot) => {
    const body = 'friend' + slot;
    const ready = name && !builtIn(name) ? built[body].get(name) : null;
    if (ready || !name || builtIn(name)) {
      picks.none(body, name);
      built[body].wear(ready ? name : '');
      return ready;
    }
    const ticket = picks.begin(body, name);
    built[body].wear('');
    return riderDone
      .then(() => skinFor(body, name, ticket))
      .catch((err) => {
        if (!err || err.name !== 'AbortError') console.warn('friend character unavailable, using the mannequin:', err);
        return null;
      })
      .then((skin) => {
        const now = picks.settle(ticket);
        if (now) built[body].wear(skin ? name : '');
        syncStart();
        return now ? { skin: skin || null } : null;
      });
  });
  friends.onSlot = friendSlot;
  friends.pace = AIR_PACE; // (and a slot added later: friends.js grow)
  for (const slot of friends.slots) slot.buddy.sim.pace = AIR_PACE; // (a friend's jump flies as the player's does: physics.js BoardSim.pace; its `clock` stays 1)
  friends.rest = REST; // (their boards are the same model as the player's)
  if (TUTORIAL) friends.field = tutorialFieldDef(); // (the tutorial's field has no trail: Michelle rides beside Pixie, buddy.js _fieldStep)
  const friendButtons = [...document.querySelectorAll('#friendPick button[data-f]')];
  const isFriend = (n) => friendButtons.some((b) => b.dataset.f === n);
  let friendNames = null;
  try {
    const saved = params.get('friends') ?? localStorage.getItem(FRIENDS_KEY);
    if (saved != null) friendNames = parseFriends(saved, isFriend); // (any number: menuflow.js MAX_FRIENDS)
  } catch {
    /* storage may be unavailable */
  }
  if (!friendNames) friendNames = FRIEND_ORDER.filter((n) => n !== firstRider && isFriend(n)).slice(0, 2);
  if (TUTORIAL) friendNames = tutorialFriends(); // Michelle, and nobody else, comes along (never saved: setFriends, not pickFriend)
  else if (Array.isArray(AUTORIDE?.friends)) friendNames = parseFriends(AUTORIDE.friends.join(','), isFriend); // (Ride the trail: Michelle and Rootbeer)
  // The rider you picked can't also be a friend (the owner, 2026-12-05: "You should not be able to select the rider you picked as a friend"):
  // their chip is greyed out and they are dropped from the group if they were in it.
  function keepRiderOut() {
    for (const b of document.querySelectorAll('#friendPick button[data-f]')) {
      const me = b.dataset.f === riderChoice;
      b.disabled = me;
      if (me) b.classList.remove('sel');
    }
    if (friendsReady && friendNames.includes(riderChoice)) {
      setFriends(friendNames.filter((n) => n !== riderChoice));
      try {
        localStorage.setItem(FRIENDS_KEY, friendNames.join(','));
      } catch {
        /* storage may be unavailable */
      }
    }
  }
  function setFriends(names) {
    names = names.filter((n) => n !== riderChoice);
    friendNames = names;
    for (const b of friendButtons) b.classList.toggle('sel', names.includes(b.dataset.f));
    document.getElementById('soloBtn').classList.toggle('sel', !names.length);
    document.body.classList.toggle('solo', !names.length); // (no touch Taunt button riding Solo: nobody to taunt)
    chase.lift = names.length ? FRIENDS_LIFT : 0;
    refreshMenu();
    const done = friends.set(names, sim);
    if (!names.length && friends.mode === 'race') {
      friends.setMode('friendly'); // (Solo: nobody to race; a friend picked later rides friendly)
      hud.race(false);
    }
    syncStart(); // (who is on their way shows on the chips at once)
    return done;
  }
  /** Tap a friend to add or drop them (one past menuflow.js MAX_FRIENDS replaces the first chosen); `null` is Solo. */
  function pickFriend(n) {
    setFriends(toggleFriend(friendNames, n));
    try {
      localStorage.setItem(FRIENDS_KEY, friendNames.join(','));
    } catch {
      /* storage may be unavailable */
    }
  }
  for (const b of friendButtons) b.addEventListener('click', () => pickFriend(b.dataset.f));
  document.getElementById('soloBtn').addEventListener('click', () => pickFriend(null));
  // "Riders collide" is chosen with the friends (the owner, 2026-12-05: "Riders collide setting option should be on the Friends tab.  When
  // selecting friends can decide if they can collide or not"); kept in the saved board tuning (boardstyle.js ridersCollide).
  const collideBtn = document.getElementById('collideBtn');
  const showCollide = () => {
    collideBtn.textContent = boardTune.ridersCollide ? 'On' : 'Off';
    collideBtn.setAttribute('aria-checked', boardTune.ridersCollide ? 'true' : 'false');
  };
  showCollide();
  collideBtn.addEventListener('click', () => {
    boardTune = { ...boardTune, ridersCollide: !boardTune.ridersCollide };
    try {
      localStorage.setItem(TUNE_KEY, serialiseTune(boardTune));
    } catch {
      /* storage may be unavailable */
    }
    showCollide();
    collideBtn.blur();
  });
  const friendsDone = setFriends(friendNames);
  friendsReady = true;
  keepRiderOut();
  const riderLabel = (n) => RIDER_NAMES[n] || n[0].toUpperCase() + n.slice(1);
  friends.onFall = (name, fsim, cause, slot) => {
    const far = Math.hypot(fsim.x - sim.x, fsim.z - sim.z);
    if (state !== 'riding' || far > 60) return;
    const into = cause === 'pileup' ? fsim.pileInto : undefined; // (pileup.js: who they rode into, 'player' or a slot)
    const victim = into === 'player' ? 'you' : into != null ? riderLabel(friends.slots[into]?.name || '') : '';
    const bump = into != null && fsim.pileBump; // (riders collide: rode into someone who was up ...)
    const struck = bump && fsim.pileStruck; // (... or was knocked down by them)
    const by = into === 'player' ? 'you' : victim;
    hud.toast(struck ? `${riderLabel(name)} knocked down by ${by}` : into != null ? `${riderLabel(name)} ${bump ? 'crashed' : 'piled'} into ${victim}` : `${riderLabel(name)} is down`, 1800); // (a spoken comment's subtitle replaces it)
    sound.crash(Math.abs(fsim.v) * clamp(1 - far / 40, 0.1, 0.6));
    chatter.event({ type: 'crash', who: slot, cause, into, bump, struck });
  };
  // The characters come before the title screen does (the owner: "the characters need to all be
  // loaded before it starts"). No time limit: a character that fails to download is a warning and
  // the mannequin, never a hang.
  hud.progress(1, 'Meeting the riders');
  await Promise.all([riderDone, friendsDone]).catch((err) => console.warn('riders:', err));
  // headless screenshots (?frames=N) stop the loop after N frames, so they need the complete scene first
  if (params.has('frames')) await Promise.all([rangesDone, propsDone, lupinesDone, cardsDone, riderDone, timberDone, friendsDone, mirrorDone]);
  bootDone = true; // (?slowriders delays only the picks made from here on)

  const dust = new Dust(scene);
  const input = new Input(canvas);
  try {
    input.steerSens = normaliseSteer(localStorage.getItem(STEER_KEY)); // (the Workshop's board sensitivity: the right stick, per device)
  } catch {
    /* storage may be unavailable */
  }
  // --- haptics (rumble.js; docs/features/controller.md): one table of effects for a gamepad's rumble
  // and, with no gamepad, a phone's vibration motor (Android; iPhone Safari gives a page none: from
  // iOS 18 toggling a <input type="checkbox" switch> gives a haptic tick, unofficial and best effort,
  // used for the pushback buzz only). Always on; `?nohaptics` turns it off for testing.
  const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let iosSwitch = null;
  function iosTick() {
    if (!iosSwitch) {
      const label = document.createElement('label');
      label.setAttribute('aria-hidden', 'true');
      label.style.cssText = 'position:fixed;left:-99px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.setAttribute('switch', '');
      box.tabIndex = -1;
      label.appendChild(box);
      document.body.appendChild(label);
      iosSwitch = label;
    }
    iosSwitch.click();
  }
  const rumble = new Rumble({
    enabled: !params.has('nohaptics'),
    vibrate(ms, kind) {
      if (navigator.vibrate) navigator.vibrate(ms);
      else if (IS_IOS && kind === 'buzz') iosTick();
    },
  });
  const padui = new PadUI(); // the focus ring and the button hints (menus by controller or arrow keys)
  // Control modes (the owner: "add a simple control mode. You just go 13 mph and all you do is turn
  // and jump. It is called Redwood (Easy) Mode. Current controls are Skyline (Advanced) mode"; now: "Let's
  // change redwood mode to not have the speed selections on the left.  It controls the same as Skyline,
  // except the max speed is 25 so there is no worry of nosedive."). Both take the sticks as they are;
  // Redwood caps the board at 25 mph and never speed-wobbles (controls.js applyControls).
  const CONTROLS_KEY = 'tf-controls';
  let controls = 'redwood'; // a new game starts in Redwood (Easy) ("Default a new game to Redwood controls"); a saved pick wins
  const controlButtons = [...document.querySelectorAll('#controlsPick button[data-c]')];
  function setControls(c, save = true) {
    controls = applyControls(sim, c);
    // (a rider left in the switch stance by a varial stands regular again where varials are off: no Trick button in Redwood)
    document.body.classList.toggle('notrick', !varialOn(controls, { tutorial: TUTORIAL })); // (index.html: the touch Trick button hides)
    if (!varialOn(controls, { tutorial: TUTORIAL })) {
      sim.stance = 1;
      sim.varialGrace = 0;
      sim.varialDue = false;
    }
    // Redwood is the left stick alone (input.oneStick; ?twostick=1 the old two sticks): speed up / down, steer left / right
    input.oneStick = controls === 'redwood' && !params.has('twostick');
    for (const b of controlButtons) b.classList.toggle('sel', b.dataset.c === controls);
    refreshMenu();
    if (!save) return;
    try {
      localStorage.setItem(CONTROLS_KEY, controls);
    } catch {
      /* storage may be unavailable */
    }
  }
  for (const b of controlButtons) {
    b.addEventListener('click', () => {
      setControls(b.dataset.c);
      b.blur();
    });
  }
  try {
    setControls(params.get('controls') ?? localStorage.getItem(CONTROLS_KEY) ?? 'redwood', false);
  } catch {
    setControls('redwood', false);
  }
  if (TUTORIAL) setControls('skyline', false); // (pushback and the nosedive exist only in Skyline; never saved)
  else if (RIDE_MODES.includes(AUTORIDE?.controls)) setControls(AUTORIDE.controls, false); // (the finish card's pick: leaveTutorial saved it too)
  input.onTouchStick = (i, t) => hud.stick(i, t);
  const sound = new Sound();
  // the master volume (volume.js; the slider is set up with the menu, below): set now, before anything can start() the sound
  const volSlider = document.getElementById('volume');
  let volumeNow = 1;
  try {
    volumeNow = startVolume(location.search, localStorage.getItem(VOLUME_KEY));
  } catch {
    volumeNow = startVolume(location.search, null);
  }
  sound.setVolume(volumeNow);
  sound.speedScale = SCALE;
  sound.calm = TUTORIAL;
  // Voices: who says what is chatter.js; the recorded lines (assets/voices/, one mp3 sprite per
  // character) download after the characters themselves, only for who is on this ride, plus the
  // strangers' (a park ranger, a Karen: tools/voices.mjs STRANGERS), who can turn up on any ride.
  const chatter = new Chatter(sound.voiceLines, 0x7f1047);
  // a catch phrase is said once per session (chatter.js CATCH): who has said theirs is kept across a reload (sessionStorage)
  try {
    for (const c of JSON.parse(sessionStorage.getItem('tf-catch') || '[]')) chatter.catchHeard.add(c);
  } catch {}
  chatter.onCatch = () => {
    try {
      sessionStorage.setItem('tf-catch', JSON.stringify([...chatter.catchHeard]));
    } catch {}
  };
  // conversations (chatter.js CONVOS): ?convo=0 none, ?convo=3 the third about 5 s into the ride; another order each visit
  chatter.setConvo(params.get('convo'), Date.now());
  chatter.reseedCatch(Date.now()); // (the catch phrase's moment differs every visit)
  // Bart Miller nods at a nosedive or the pushback (chatter.js BART): ?bart=1 every time (for trying them), ?bart=0 never
  chatter.setBart(params.get('bart'));
  // the first passer-by of each kind in a ride always speaks, when its recording is in (passersby.js FIRST_KINDS)
  traffic.passersby.voiced = (key, voice) => chatter.hasVoice(key, voice);
  function syncVoices() {
    sound.useVoices(rideVoices([riderChoice, ...friendNames]));
  }
  syncVoices();
  ridersReady = syncVoices; // a picked character's voice downloads once the character itself is in (never alongside it)
  const voicesDone = Promise.all([riderDone, friendsDone])
    .catch(() => {})
    .then(() => sound.loadVoices(A));
  // The other characters, fetched in the background so that switching finds them here (riderload.js):
  // after everything the game itself wants, one file at a time, when the page is idle, the current
  // pick's neighbours first. Bytes only: a character is built when it is picked (25 to 45 ms).
  // Not with Save-Data or on 2G; ?noprefetch turns it off. No time limit; a failure is left to a pick.
  async function prefetchRiders() {
    if (params.has('noprefetch') || !prefetchAllowed(navigator.connection)) return;
    await Promise.all([propsDone, cardsDone, voicesDone, timberDone]).catch(() => {});
    const idle = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 3000 }) : setTimeout(r, 400)));
    const failed = new Set();
    for (;;) {
      await idle();
      if (picks.pending) continue; // a pick is downloading: it has the line to itself
      const next = prefetchOrder(riderButtons.map((b) => b.dataset.r), riderChoice, new Set([...riderFiles.keys(), ...failed]))[0];
      if (!next) return;
      try {
        await riderFile(next, true).p;
      } catch (err) {
        if (err && err.name !== 'AbortError') failed.add(next); // (an aborted one gave way to a pick: it comes round again)
      }
    }
  }
  prefetchRiders();
  // Browsers hold sound back until a tap or a key press, and iOS parks it again whenever the
  // page is hidden: every gesture gives it another chance (see audio.js).
  // The first gesture anywhere (a chip on the title screen counts) builds and wakes the audio context, so a
  // ride started by a controller button (not a gesture to a browser) finds sound already running.
  for (const ev of ['pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(ev, () => (sound.ctx ? sound.unlock() : sound.start()), true);
  const post = params.has('nopost') || (gpu && !kit.Post) ? null : new (gpu ? kit.Post : Post)(renderer, scene, camera, quality, env);

  const auto = { on: params.has('auto') };
  const tailOn = params.get('tail') !== '0' && params.get('tail') !== 'off'; // the tail drag (physics.js "Tail drag")
  const dropOn = params.get('dropoff') !== '0'; // off a skills feature without a jump is a fall (physics.js DROP_FALL_H)
  const TAIL_SHAKE = 0.012; // the chase camera's judder at a full scrape
  let soundWait = 0;
  let soundHinted = false;
  // The launch screen (#launch in index.html: the title, Let's Float!, Learn to ride) is the PAGE's own: static HTML
  // and an inline script, shown before this file is even fetched, and this file is only asked for once it has been
  // passed (a tap, a key, a controller button) or skipped (`?frames` / `?play` / `?nolaunch`, or a reload the game
  // itself asked for: sessionStorage tf-launched). `window.__tfLaunch` says which (`by`). So here it is always behind
  // us: docs/features/menu.md.
  const launch = window.__tfLaunch || null;
  document.documentElement.classList.add('tf-go'); // (the page hides #launch and shows #loading by this class; a page without the inline script gets it here)
  try { // (?launch only asked for the launch page: drop it so a later reload, a quality or time pick, is not sent back to it)
    const lu = new URL(location.href);
    if (lu.searchParams.has('launch')) { lu.searchParams.delete('launch'); history.replaceState(null, '', lu.toString()); }
  } catch (e) { /* no history API */ }
  // Passed by hand: the tap was the browser's gesture for sound, made into an AudioContext there and then (audio.js
  // start() adopts it), so a ride started later by a controller button has sound. A controller press is no gesture:
  // the context then waits for the first tap, and the toast says so.
  // A tap on the page and then a controller's A: no gesture now, but the tap made the context (and maybe started the menu music): take them.
  if (launch && ((launch.by && launch.by !== 'skip') || window.__tfAudio)) sound.start();
  let state = 'menu'; // 'menu' | 'riding' | 'paused' | 'workshop' | 'over' (the Ride over screen, after the ambulance)
  let workshopPrebuild = 'waiting'; // the Workshop's idle build: 'waiting' | 'running' | 'held' (riding) | 'done'
  let respawnTimer = -1; // seconds until an automatic reset after a wipe-out
  let respawning = false; // the fade-out / reset / fade-in is in progress
  const focus = new THREE.Vector3();

  sim.onCrash = (cause, v) => {
    rider.startFall(sim, cause);
    // (a landing or a skills pass not yet paid is not; while the points count a fall costs stoke.js fallCost of them:
    // the owner, 2026-12-12, "Should a fall ever cost points? - Yes"; shown beside the points under the speed)
    const lost = stoke.fell(stokeOn());
    if (lost > 0) hud.pointsDelta(`-${pointsText(lost)} pts`, true);
    if (cause === 'rut') hud.toast('Rutted!', 1400);
    if (cause === 'pileup') hud.toast(sim.pileStruck ? `Knocked down by ${riderLabel(friends.slots[sim.pileInto]?.name || '')}` : `${sim.pileBump ? 'Collision!' : 'Pile-up!'} Into ${riderLabel(friends.slots[sim.pileInto]?.name || '')}`, 1800);
    chase.shake = 0.12;
    sound.crash(Math.abs(v));
    chatter.event({ type: 'crash', who: 'player', cause, slam: cause === 'tail' && sim.tailTurnSlam, into: cause === 'pileup' ? sim.pileInto : undefined, bump: cause === 'pileup' && sim.pileBump, struck: cause === 'pileup' && sim.pileStruck });
    cutLine();
    respawnTimer = MAX_DOWN_TIME;
    // health (health.js): this fall's damage, once per crash, the player's only, while riding and before any ambulance
    let out = false;
    let felt = false; // a 'damage' rumble was played for this fall
    if (state === 'riding' && !ambulance.holds) {
      const hit = health.fall(cause, v, { impact: cause === 'landing' ? lastImpact : 0 });
      out = hit.out;
      if (hit.low) lowPending = true;
      hud.hurt(hit.damage);
      if (sim.onDamage) sim.onDamage(hit.damage, cause, health.value); // the controller's 'damage' rumble (below)
      felt = hit.damage > 0;
    }
    if (!felt) rumble.play(...fallFeel(0, v)); // one thump per fall: by the damage when it cost health (sim.onDamage), else by the speed
    // a fall that empties the health meter (a nosedive's 60 to 78 points can be the last): the ambulance comes and the ride is over (ambulance.js). No getting up. ?health=off: nothing sends it.
    const sw = sim.travelSign;
    if (state === 'riding' && ambulance.crash(cause, v, { x: Math.sin(sim.yaw) * sw, z: Math.cos(sim.yaw) * sw }, out)) {
      respawnTimer = -1;
      hud.toast('Ambulance on the way', 2600);
    }
  };
  // a fall's damage (health.js), felt on the controller: a heavy thump fading, 18 (15 mph) about 0.75, 33 or more full
  sim.onDamage = (damage) => damage > 0 && rumble.play(...fallFeel(damage, 0));
  sim.onLand = (impact) => {
    lastImpact = impact;
    if (stokeOn()) stoke.landed(sim.airTime / SCALE, groundY - sim.y); // (pays once ridden away from: stoke.js CLEAN_HOLD)
    chase.shake = Math.max(chase.shake, Math.min(0.08, impact * 0.012));
    sound.thump(impact);
    if (impact > 1.5) rumble.play('land', clamp((impact - 1.5) / 4.5, 0.15, 1)); // 6 m/s: full
    const air = sim.airTime / SCALE; // (seconds on the wall clock: what a jump lasts whatever the pace, physics.js BoardSim.pace)
    if (air >= 0.45) hud.toast(`${air.toFixed(1)} s air`);
    chatter.event({ type: 'air', who: 'player', airTime: air }); // (a landing that crashes drops it again)
  };
  // Consequence (physics.js header; ?consequence=0 turns it off): a speed wobble's start and save, and a near miss
  if (params.get('consequence') === '0') sim.consequence = false;
  sim.onWobble = (phase) => hud.toast(phase === 'start' ? 'Wobble!' : 'Saved it', 900); // (felt: the 'wobble' channel, feel())
  sim.onNearMiss = (speed, side, dx, dz) => {
    rumble.play('nearMiss', clamp(speed / 8, 0.5, 1));
    const m = camera.matrixWorld.elements; // column 0: the camera's right
    sound.whoosh(speed, dx * m[0] + dz * m[2]);
    chatter.event({ type: 'nearMiss', who: 'player' });
  };
  // rode over a rock or root without jumping: a knock, not a crash
  sim.onBonk = (h) => {
    chase.shake = Math.max(chase.shake, Math.min(0.06, h * 0.3));
    sound.thump(1.5 + h * 14);
    rumble.play('knock', clamp((feltSpeed - Math.abs(sim.v)) / 1.5 + h * 2, 0.25, 1)); // by the speed it cost (feltSpeed: last frame's)
  };
  // bounced off a trunk or a boulder garden's boulder too slowly to fall: a knock on the controller
  sim.onBump = (vn) => rumble.play('knock', clamp(vn / 3.2, 0.3, 1)); // (CRASH_TREE 3.2 m/s and more is a fall)
  // (the release of a held jump button is the jump: physics.js "Jumping")
  let tutBonks = 0; // bonks so far, as the HUD's "Bonk" toast counts them (tutorial.js beat 4)
  sim.onPop = (up, bonk, charge) => {
    if (bonk > 0.3) tutBonks++;
    if (bonk > 0.3) hitStop = hitStopLen; // (the bonk's hit stop: tick holds the rider's and board's pose; HIT_STOP)
    if (bonk > 0.75 && charge > 0.9) rumble.play('maxBonk');
    else if (bonk > 0.3) rumble.play('bonk', 0.4 + 0.6 * bonk);
    else rumble.play('hop', 0.6 + 0.4 * charge);
    if (bonk > 0.3) {
      const tier = bonk > 0.75 && charge > 0.9 ? 'max' : bonk > 0.75 ? 'big' : 'bonk';
      const pts = stokeOn() ? stoke.bonk(tier) : 0; // (stoke.js BONK_POINTS: shown beside the points, under the speed)
      hud.toast(tier === 'max' ? 'Max bonk!' : tier === 'big' ? 'Bonk!' : 'Bonk', 700);
      if (pts) hud.pointsDelta(`+${pts} bonk`);
      chatter.event({ type: 'bonk', who: 'player' });
    }
  };
  // the tail down a steep face (physics.js "Tail drag"; docs/features/tail-drag.md): the scrape starting, a commit, a face
  // ridden out, for the voices (chatter.js STEEP_EVENTS, recorded for all nine riders). The scrape itself is heard (audio.js
  // _scrape), seen (dust.js) and felt (feel(): the 'scrape' channel) from sim.tailScrape (a face's or a quick stop's slam);
  // the HUD's "Lean forward" line from sim.faceScrape (a face's only).
  sim.onTail = (phase) => chatter.event({ type: 'steep', phase, who: 'player' });
  // a rut crossing rocked the board (physics.js "Ruts"): a jolt the camera feels, a thump, a rumble by the kick
  sim.onRut = (kick) => {
    chase.shake = Math.max(chase.shake, Math.min(0.07, kick * 0.3));
    sound.thump(1.2 + kick * 12);
    rumble.play('rut', rutScale(kick));
  };
  // in a groove over 15 mph (physics.js RUT_RIDE_V): each rock of the growing wobble, a rumble growing with it
  sim.onRutWobble = (level) => {
    if (level > 0.15) rumble.play('rut', 0.3 + 0.7 * level);
  };
  sim.onStick = () => {
    hud.toast('Stuck it!', 900); // a hard landing saved by pulling back on the speed stick (physics.js LAND_PULL)
    rumble.play('stuck');
  };
  sim.onBoost = () => {
    hud.toast('Boosted bonk!', 800); // the stick pushed forward as the button was let go
    rumble.play('boost');
  };
  // the body varial (physics.js header; docs/features/body-varial.md): the Trick button in Skyline spins the rider to the other
  // stance; the first few, moving, say what to do with the stick (only moving: standing still it does not matter)
  const VARIAL_TIPS = 3; // varials (moving) that get the toast
  let varialTips = 0;
  sim.onVarial = (phase) => {
    if (phase === 'start') rumble.play('hop', 0.5);
    if (phase !== 'start' || Math.abs(sim.v) <= VARIAL_SAFE_V || varialTips >= VARIAL_TIPS) return;
    varialTips++;
    hud.toast(sim.stance > 0 ? 'Switch! Reverse the stick' : 'Back to regular! Reverse the stick', 1600);
  };

  // --- voices: what chatter.js hears about, and playing what it decides
  const chatState = { riding: false, player: '', friends: ['', ''], dist: [Infinity, Infinity], down: [false, false], ponder: [false, false], speed: 0, crashed: false, gap: [0, 0], inRut: false };
  const said = [{ state: 'lead', chased: false, ponder: '' }, { state: 'lead', chased: false, ponder: '' }]; // per friend slot: what was last seen (a slot added later: listen)
  let lipDrop = null; // the steep drop the friends last stood (or were pulling up) at ...
  let lipCheered = null; // ... and the one the player was last cheered down
  let pushbackSaid = false;
  const bodyOf = (r, s) => (r.fall.active ? r.body : s); // where a rider is: on the board, or lying where they fell
  /** The rut song or a conversation's line was cut off (chatter.js `songCut`): the sound stops mid-line, the subtitle goes with it. */
  function cutLine() {
    if (!chatter.songCut) return;
    chatter.songCut = false;
    sound.stopSong();
    hud.unsay();
  }
  function listen(dt) {
    const pb = bodyOf(rider, sim);
    chatState.riding = state === 'riding';
    chatState.player = riderChoice;
    // (for the catch phrase: chatter.js CATCH)
    chatState.speed = Math.abs(sim.v);
    chatState.inRut = sim.inRuts; // (Rootbeer's rut song: chatter.js RUT)
    chatState.scraping = sim.faceScrape >= 0.15; // (the tail dragging on a face: no commit shout then, chatter.js STEEP)
    chatState.crashed = sim.crashed || rider.fall.active || respawning;
    const tripNow = tripState(sim.z); // (the mushroom trip's talk, by the player's place: chatter.js TRIP)
    chatState.trip = tripNow.phase;
    chatState.tripThick = tripNow.field;
    chatState.ring = ring.on && ringNear(sim.z) ? (ring.share.value > 0.9 ? 'there' : ring.share.value > 0.5 ? 'edge' : 'gone') : ''; // (the ring world's talk: chatter.js RING; half gone is out of sight in its wood, and the mushrooms come soon after)
    friends.slots.forEach((slot, i) => {
      const b = slot.buddy;
      const p = bodyOf(slot.rider, b.sim);
      chatState.friends[i] = slot.name;
      chatState.gap[i] = b.gap;
      chatState.dist[i] = slot.name ? Math.hypot(p.x - pb.x, p.z - pb.z) : Infinity;
      chatState.down[i] = b.state === 'down';
      const was = said[i] || (said[i] = { state: 'lead', chased: false, ponder: '' });
      // steep drops (buddy.js _ponder): a word as they pull up at the lip, and as they roll in alone
      const phase = slot.name && b.ponder ? b.ponder.phase + b.ponder.why : '';
      chatState.ponder[i] = phase === 'wait';
      if (phase !== was.ponder) {
        if (phase === 'wait') chatter.event({ type: 'dropWait', who: i });
        else if (phase === 'goalone') chatter.event({ type: 'dropGo', who: i });
        was.ponder = phase;
      }
      if (phase && !phase.startsWith('go')) lipDrop = b.ponder.drop;
      if (!slot.name) return (was.state = 'lead');
      // got up from their own fall and the player had not waited: left well behind
      if (b.state === 'down') was.chased = false;
      else if (b.mustChase && b.state === 'chase' && b.gap < -6 && !was.chased) {
        was.chased = true;
        chatter.event({ type: 'chase', who: i });
      }
      // pulled over a long way ahead and waiting: the comment comes as the player arrives, in earshot
      if (b.state === 'wait') {
        if (!was.poked && chatState.dist[i] < 34) {
          was.poked = true;
          chatter.event({ type: 'slowpoke', who: i });
        }
      } else was.poked = false;
      // the player rode past: lead -> follow. The state flickers at the edge, so it counts once the
      // friend is a couple of metres behind; out of 'return' (the player fell) it does not count
      if (b.state === 'follow' && was.state === 'lead') {
        if (b.gap < -2) {
          if (Math.abs(sim.v) > 3 && !b.starting) chatter.event({ type: 'passed', who: i });
          was.state = 'follow';
        }
      } else was.state = b.state;
    });
    // the player dropped in while the friends stood looking at it (the trail parameter is world z)
    if (lipDrop && lipDrop !== lipCheered && sim.z > lipDrop.s + 1 && sim.z < lipDrop.end + 30 && !sim.crashed) {
      lipCheered = lipDrop;
      chatter.event({ type: 'dropCheer' }); // (whether they are still standing up there, or went first and are waiting at the bottom)
    }
    // deep in pushback near top speed: said again only after it has eased right off
    if (!sim.crashed && sim.pushback > 0.6 && !pushbackSaid) {
      pushbackSaid = true;
      chatter.event({ type: 'pushback' });
    } else if (sim.pushback < 0.2) pushbackSaid = false;
    cutLine(); // (a friend's fall, a shout, steep-drop talk: before what interrupted is said, so its subtitle stays)
    const line = chatter.update(dt, chatState);
    while (chatter.missed.length) traffic.passersby.rearm(chatter.missed.pop()); // (a first line not heard: the next of its kind is first)
    if (line) speak(line);
    // the lines that may be said in the next moment or two: decoded now, so say() finds them ready (audio.js prepare)
    if (chatState.riding) sound.prepare(chatter.upcoming());
  }
  /** Play a line from where its speaker is, and show what was said. */
  function speak(line) {
    if (TUTORIAL) return; // (the tutorial's friends speak in its prompt strip only)
    if (line.who === 'stranger' || line.who === 'passer') return shout(line); // (a first passer-by's greeting that waited its turn too)
    const slot = line.who === 'player' ? null : friends.slots[line.who];
    const p = slot ? bodyOf(slot.rider, slot.buddy.sim) : bodyOf(rider, sim);
    const dx = p.x - camera.position.x;
    const dz = p.z - camera.position.z;
    const far = Math.hypot(dx, dz);
    const m = camera.matrixWorld.elements; // column 0: the camera's right
    const pan = far > 0.5 ? (dx * m[0] + dz * m[2]) / far : 0;
    sound.say(line, pan, clamp(1 - (far - 6) / 40, 0, 1));
    // the subtitle shows whether or not the sound could play (the browser holding it back)
    if (line.text) hud.say(`${riderLabel(line.character)}: \u201c${line.text}\u201d`, line.d * 1000 + 1400);
  }
  /** A ranger or a hiker telling the rider off (chatter.js 'shout'): their recording, or a stand-in under the subtitle. */
  function shout(line) {
    const p = line.from || camera.position;
    const dx = p.x - camera.position.x;
    const dz = p.z - camera.position.z;
    const far = Math.hypot(dx, dz);
    const m = camera.matrixWorld.elements;
    const pan = far > 0.5 ? (dx * m[0] + dz * m[2]) / far : 0;
    if (line.synth) sound.passer(line.event === 'karen' ? 'scold' : 'shout', pan, far);
    else sound.say(line, pan, clamp(1 - (far - 6) / 40, 0, 1));
    hud.say(`${line.label}: \u201c${line.text}\u201d`, line.d * 1000 + 1400);
  }

  function respawn() {
    if (respawning || ambulance.holds) return; // (the ambulance has the ride: the Ride over screen ends it)
    respawning = true;
    respawnTimer = -1;
    rumble.stop(); // (the fall is over)
    adaptive.hold(1.5);
    hud.fade(true);
    const fell = sim.crashed || rider.fall.active; // (a fall's time counts in a segment; R on the board is a reset: segments.js)
    setTimeout(() => {
      if (TUTORIAL) {
        tutReset(tut.onRespawn()); // (the tutorial: back where the step began, stood beside the board)
        help.phase = ''; // (behind the fade: step 1's hands may take hold again)
      } else {
        sim.respawn();
        if (fell) segments.respawned(trailS(), sim.distance);
        else segments.voidAll();
        rider.endFall();
        chase.snap(sim);
        friends.restart((Math.random() * 0x7fffffff) | 1); // (each friend's own wait to set off again: buddy.js START_DELAY_MAX)
      }
      hud.fade(false);
      respawnTimer = -1;
      respawning = false;
      if (TUTORIAL) tutWants(); // (a nosedive in the pushback step: the debrief card)
    }, FADE_MS);
  }

  // --- the taunt (docs/features/taunt.md; the owner: "And I want a way to taunt the friends. L1 on the controller should
  // give them a verbal taunt and then they will ride more aggressively and it will feel more like a race. Press it again
  // to verbally move back to a friendly pattern."). LB / L1 (padnav.js riding) or G: a toggle, only while riding with
  // friends along (Solo: nothing at all). Friendly again on every new ride; never saved.
  const taunt = new Taunt();
  function doTaunt() {
    if (state !== 'riding' || ambulance.holds) return;
    taunt.mode = friends.mode; // (friends.js holds the mode: Solo in the pause menu may have reset it)
    const mode = taunt.press(performance.now() / 1000, friends.active.length);
    if (!mode) return;
    friends.setMode(mode);
    hud.race(mode === 'race');
    hud.toast(mode === 'race' ? 'Game on! Friends are racing' : 'Friends are friendly again', 1800); // (a spoken taunt's subtitle replaces it)
    chatter.event({ type: 'taunt', on: mode === 'race' });
    rumble.play('taunt');
  }
  /** The step-off button (gamepad X / Square, key X; docs/features/step-off.md): a quick stop when moving, off at a stop, back on when off. */
  /** The next (dir 1) or previous (-1) camera view (C, D-pad right / left, the Cam button): riding only, never under a tutorial card. */
  function camView(dir) {
    if (state !== 'riding' || cardOpen) return;
    const v = chase.cycleView(dir);
    saveCamView(chase.view);
    hud.toast(`Camera: ${v.name}`, 1400);
  }
  /** One step closer (dir -1) or farther (1) among the four camera views, stopping at the closest and the farthest (D-pad up / down). */
  function camStep(dir) {
    if (state !== 'riding' || cardOpen) return;
    const i = Math.max(0, Math.min(CAM_VIEWS.length - 1, chase.view + dir));
    if (i === chase.view) return;
    const v = chase.setView(i);
    saveCamView(chase.view);
    hud.toast(`Camera: ${v.name}`, 1400);
  }
  function doStepOff() {
    if (state !== 'riding' || ambulance.holds || respawning) return;
    rider.stepOff.press();
  }
  /** The Trick button (B / Circle, V, the touch Trick button): a body varial, Skyline only (physics.js trick(); body-varial.md). */
  function doTrick() {
    if (state !== 'riding' || ambulance.holds || respawning || sim.crashed || rider.fall.active || rider.rise > 0) return;
    if (rider.stepOff.state !== 'on' || !varialOn(controls, { tutorial: TUTORIAL })) return;
    sim.bodyVarial = true; // (as tick() sets it while riding: a press before the first tick of a ride counts too)
    sim.trick();
  }
  function resetTaunt() {
    taunt.reset();
    friends.setMode('friendly', { fresh: true }); // (a new ride: no race left over to ease out of, buddy.js calm)
    hud.race(false);
  }

  // A lost WebGPU device (src/gpu/index.js): the page loads again; the ride is kept for it, and its last step says so
  let gpuDead = false; // (lost again and again: nothing is drawn, and the page is not loaded again by itself)
  gpuLost = (plan) => {
    if (state === 'riding') pause();
    if (plan === 'stop') gpuDead = true;
    hud.showMenu(true, gpuDead ? 'This device keeps resetting the graphics. A lower detail may help. Tap Resume to load the page again.' : 'The device reset the graphics: loading again\u2026');
    if (TUTORIAL || section || !(sim.distance > 0)) return;
    saveStoke();
    try {
      sessionStorage.setItem(RESUME_KEY, packRide({ s: trailS(), distance: sim.distance, battery: sim.battery, health: health.value, time: rideTime, points: stoke.points }, Date.now()));
      sessionStorage.setItem('tf-launched', '1'); // (not the launch page)
    } catch {
      /* storage may be unavailable: from the start, then */
    }
  };
  /** start(): the fresh ride it just began is the one that was cut off. (Its metres so far are saved already: saveStoke.) */
  function takeUpRide() {
    sim.distance = resume.distance || 0;
    sim.battery = resume.battery ?? 1;
    health.value = resume.health ?? health.value;
    rideTime = resume.time || 0;
    stoke.points = resume.points || 0;
    resume = null;
  }

  /** Start riding from the menu, or resume from pause. */
  function start() {
    if (gpuDead) return location.reload(); // (gpuLost kept the ride)
    // (not inside a respawn's or a fresh ride's fade: a Resume tap or P there would flip the state mid-teleport)
    if (respawning || state === 'riding' || state === 'workshop' || state === 'over' || picks.pending > 0) return;
    if (state === 'menu') {
      chatter.event({ type: 'start' });
      saveStoke(); // (the last ride's distance and best, then a fresh count: stoke.js)
      stoke.newRide();
      odometer.newRide();
      stokeSc.prevS = NaN;
      hud.newRide();
      traffic.passersby.newRide(); // (the first of each kind speaks again)
      resetTaunt();
      health.reset();
      lowPending = false;
      rideTime = 0;
      if (resume) takeUpRide();
      segments.reset(trailS(), sim.distance); // (a segment the board stands in is not timed this time)
      segToast = null;
      if (controls === 'redwood') hud.toast('Redwood (Easy): top speed 25 mph, no nosedive', 3200);
      try {
        localStorage.setItem(RODE_KEY, '1'); // next time the title screen opens on its last step: one tap to ride
      } catch {
        /* storage may be unavailable */
      }
    }
    state = 'riding';
    input.reset(); // no stuck stick or jump from before the menu
    document.body.classList.remove('paused');
    menuPaused = false;
    syncStart();
    document.body.classList.add('riding'); // shows the touch buttons (Jump, Look, Stop, Taunt, pause)
    document.getElementById('build').textContent = BUILD_TEXT;
    adaptive.hold(3); // the first seconds stutter while things arrive and shaders warm up
    hud.showMenu(false);
    sound.start(); // (un-mutes; inside a tap it also resumes a held-back context, from a controller it may not)
    soundWait = 0;
    soundHinted = false; // ("No sound yet": once per ride or Resume, not once per page)
    canvas.focus();
  }
  function pause() {
    if (state !== 'riding') return;
    if (TUTORIAL) return openCard('pause'); // (the tutorial's own pause card: Resume, Skip this step, Exit tutorial)
    state = 'paused';
    input.reset();
    sim.trickDue = false; // (a Trick press not yet taken is dropped, never done on Resume)
    rumble.stop();
    document.body.classList.add('paused'); // shows the FPS button (index.html)
    // where on the trail the board is, in the editor's numbers (the owner: "Can I see what those numbers are when I am riding? Maybe on the pause menu down by the build number.")
    document.getElementById('build').textContent = BUILD_TEXT + ' · z ' + Math.round(trailS()) + ' m';
    menuPaused = true;
    syncStart(); // "Resume", on every step
    goStep(STEPS.length - 1);
    document.body.classList.remove('riding');
    saveStoke();
    hud.showMenu(true, TUTORIAL || section ? 'Paused — tap Resume (or press P) to continue.' : 'Paused · ' + stokeLine()); // (this ride's points and distance, the lifetime odometer: stoke.js)
    sound.setPaused(true);
    if (workshopPrebuild === 'held') prebuildWorkshop();
    warmWorld();
  }
  document.getElementById('start').addEventListener('click', start);

  // --- the end of a ride: the ambulance has stopped and shown its lights (ambulance.js 'over')
  let rideTime = 0; // s riding this ride (from Ride on the title screen; not paused, not after the ambulance)
  const MENU_SUB = document.getElementById('menuSub').textContent;
  const rideOver = new RideOver({ again: () => freshRide(true), menu: () => freshRide(false) });
  function endRide() {
    if (state !== 'riding') return;
    state = 'over';
    input.reset();
    rumble.stop();
    rumble.play('over');
    document.body.classList.remove('riding'); // (no jump or pause button)
    hud.el.hud.classList.remove('on');
    const lastFall = FALL_NAME[ambulance.cause] || '';
    rideOver.show(
      rideStats({ distance: sim.distance, time: rideTime, top: hud.top, nose: ambulance.speed, metric: hud.metric, falls: health.falls, taken: health.taken, reason: ambulance.reason, lastFall }),
      rideOverLine(ambulance.reason, lastFall),
    );
  }
  /** Everything back to trail parameter s (the start, or a checkpoint): no ambulance, full health, distance from here. `at`: stood there in the world instead (the tutorial's field: physics.js reset). */
  function resetTo(s, at = null) {
    rumble.stop();
    ambulance.reset();
    health.reset();
    rescue.clear();
    sound.siren(0);
    startS = s;
    startAt = at;
    sim.reset(s, at);
    sim.distance = 0;
    sim.battery = 1;
    sim.crashCause = '';
    rider.endFall();
    rider.stepOff.reset({ off: true }); // a new ride starts stood beside the board (a respawn after a fall does not: respawn())
    friends.place(sim, (Math.random() * 0x7fffffff) | 1); // (a salt: each ride tosses its own stop-or-send for the drops)
    traffic.clear();
    chase.snap(sim);
    respawnTimer = -1;
    rideTime = 0;
    segments.reset(trailS(), sim.distance);
    present(0, true);
    restream = true; // (the camera only gets there with the next frame's update: that one builds the world round it whole, or there is no ground until its tiles have come one a frame)
  }
  /** Behind the fade: everything back to the start, no ambulance; then ride again (as if Ride was tapped) or the title screen. */
  function freshRide(again) {
    if (respawning) return;
    respawning = true;
    hud.fade(true);
    setTimeout(() => {
      rideOver.hide();
      // Random draws a new spot for every ride (checkpoints.js randomStart), never the last one again (no `spot`:
      // ?z= or ?tripgo set this ride's start, and they still win)
      const drawn = startPick.kind === 'random' && startPick.spot && !TUTORIAL ? randomStart(Math.random, homeS, startPick.spot) : null;
      if (drawn) {
        startPick = { kind: 'random', n: 0, spot: { kind: drawn.kind, n: drawn.n } };
        resetTo(drawn.s);
        refreshMenu();
      } else resetTo(startS, startAt);
      resetTaunt();
      newRideState();
      respawning = false;
      state = 'menu';
      menuPaused = false;
      if (again) start();
      if (state !== 'riding') {
        syncStart();
        goStep(STEPS.length - 1);
        document.body.classList.remove('riding', 'paused');
        hud.showMenu(true, MENU_SUB);
        sound.setPaused(true);
      }
      hud.fade(false);
      if (drawn) hud.toast(`Random start: ${checkpointLabel(startPick.spot)}`, 2200); // (after start(): its Redwood toast would replace this one)
    }, FADE_MS);
  }

  // --- the title screen's steps (menuflow.js; docs/features/menu.md): rider, friends, ride settings,
  // then Let's ride. Tabs and the summary jump to a step; Back and Next walk them.
  const menuEl = document.getElementById('menu');
  const RETURN_KEY = 'tf-menu-step'; // (sessionStorage, read once) the step a reload for detail, time or ride comes back to
  const tabButtons = [...document.querySelectorAll('#steps button')];
  const nav = { back: document.getElementById('backBtn'), next: document.getElementById('nextBtn') };
  let step = 0;
  {
    let returning = false;
    let back = null;
    try {
      returning = [RODE_KEY, RIDER_KEY, FRIENDS_KEY, CONTROLS_KEY].some((k) => localStorage.getItem(k) != null);
      back = sessionStorage.getItem(RETURN_KEY);
      sessionStorage.removeItem(RETURN_KEY);
    } catch {
      /* storage may be unavailable */
    }
    step = firstStep({ param: params.get('step'), back, returning });
  }
  const selText = (sel) => (document.querySelector(sel + ' button.sel') || {}).textContent || '';
  refreshMenu = () => {
    const who = riderLabel(riderChoice);
    const withWho = friendsText(friendNames, riderLabel);
    document.getElementById('riderName').textContent = who;
    document.getElementById('friendsName').textContent = withWho;
    document.getElementById('sumRider').textContent = who;
    document.getElementById('sumFriends').textContent = withWho;
    document.getElementById('sumSettings').textContent = [selText('#controlsPick'), selText('#quality') + ' detail', selText('#timePick'), startPick.kind !== 'start' ? 'from ' + checkpointLabel(startPick) + (startPick.spot ? ` (${checkpointLabel(startPick.spot)})` : '') : ''].filter(Boolean).join(' · ');
    document.getElementById('startKind').textContent = checkpointLabel(startPick);
    const timed = segments.table().filter((r) => r.course === (course === 'sidewinder' ? 'sidewinder' : 'endless')).length;
    document.getElementById('sumTimes').textContent = timed ? `${timed} best${timed === 1 ? '' : 's'}` : 'No times yet';
    const more = document.getElementById('startMore');
    more.hidden = startPick.kind === 'start';
    const moreText = startPick.kind === 'random' ? 'Another random spot' : 'The next one of these along the trail'; // (on Random, ›| draws again)
    more.title = moreText;
    more.setAttribute('aria-label', moreText);
  };
  function goStep(i) {
    step = Math.max(0, Math.min(STEPS.length - 1, i));
    menuEl.dataset.step = STEPS[step];
    tabButtons.forEach((b, k) => {
      b.classList.toggle('sel', k === step);
      if (k === step) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    });
    const show = navFor(step, menuPaused);
    // On the first step Back leads out of the menu to the launch page (where Learn to ride is).
    nav.back.hidden = !(show.back || step === 0);
    nav.back.textContent = step === 0 ? 'Start page' : 'Back';
    nav.back.title = step === 0 ? 'Back to the start page, where Learn to ride is' : '';
    nav.next.hidden = !show.next;
    startBtn.hidden = !show.ride;
    refreshMenu();
  }
  for (const b of menuEl.querySelectorAll('[data-go]')) b.addEventListener('click', () => goStep(Number(b.dataset.go)));
  nav.back.addEventListener('click', () => {
    if (step > 0) return goStep(backStep(step));
    // the launch page again (?launch shows it whatever was launched before); an address's ?style is dropped
    const u = new URL(location.href);
    u.searchParams.delete('style');
    u.searchParams.set('launch', '1');
    location.href = u.toString();
  });
  nav.next.addEventListener('click', () => goStep(nextStep(step)));
  const riderIds = riderButtons.map((b) => b.dataset.r);
  const stepRider = (dir) => riderButtons[riderIds.indexOf(cycle(riderIds, riderChoice, dir))].click();
  document.getElementById('riderPrev').addEventListener('click', () => stepRider(-1));
  document.getElementById('riderNext').addEventListener('click', () => stepRider(1));
  // so Enter / Space (input.js: start the ride) never press the last button tapped again
  menuEl.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('button');
    if (b) b.blur();
  });
  /** A change that reloads the page (detail, time, ride) comes back to the settings step. */
  const backToSettings = () => {
    try {
      sessionStorage.setItem(RETURN_KEY, 'settings');
      if (startPick.kind !== 'start') sessionStorage.setItem(START_KEY, formatStart(startPick)); // (a checkpoint survives the reload, not the visit)
    } catch {
      /* storage may be unavailable */
    }
  };
  // The Workshop: its own screen and scene (workshop.js), opened from the title screen (also when
  // paused). While it is open the ride is neither stepped nor drawn; Back (or Esc) returns.
  let workshopFrom = 'menu';
  workshop = new Workshop(renderer, {
    label: (n) => riderLabel(n),
    locked: (part, v) => !isUnlocked(part, v, openColours()), // (colours found on the trail: world/finds.js)
    hint: (part, v) => hintFor(part, v),
    onBack: () => closeWorkshop(),
    onTune(tune) {
      boardTune = tune;
      try {
        localStorage.setItem(TUNE_KEY, serialiseTune(tune));
      } catch {
        /* storage may be unavailable */
      }
    },
    onSens(id) {
      input.steerSens = id;
      try {
        localStorage.setItem(STEER_KEY, id);
      } catch {
        /* storage may be unavailable */
      }
    },
    onChange(style) {
      boardStyle = style;
      try {
        localStorage.setItem(STYLE_KEY, serialiseStyle(style));
      } catch {
        /* storage may be unavailable */
      }
      applyBoardStyle();
    },
  });
  function openWorkshop(sync = false) {
    if (state !== 'menu' && state !== 'paused') return;
    workshopFrom = state;
    state = 'workshop';
    rumble.stop();
    input.takeActions();
    workshop.setTune(boardTune);
    workshop.setSens(input.steerSens);
    workshop.open(boardStyle, riderChoice, sync);
  }
  function closeWorkshop() {
    if (state !== 'workshop') return;
    state = workshopFrom;
    workshop.close();
    input.takeActions();
  }
  // The Workshop's scene and its hero board are built a stage at a time (workshop.prebuildStep) in
  // idle callbacks while the title screen or the pause menu is up, after the game's own downloads,
  // so that opening it does not stall; never while riding (a pause picks it up again). Where there is
  // no requestIdleCallback (possibly iPhone Safari), a timer.
  function prebuildWorkshop() {
    if (workshopPrebuild === 'running' || workshopPrebuild === 'done') return;
    workshopPrebuild = 'running';
    const later = (f) => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 4000 }) : setTimeout(f, 500));
    const step = () => {
      if (workshop.rest) workshopPrebuild = 'done'; // (open() may have built it)
      else if (state !== 'menu' && state !== 'paused') workshopPrebuild = 'held';
      else if (gl.down) later(step); // (no building against a lost context: restoreGraphics first)
      else if (workshop.prebuildStep()) workshopPrebuild = 'done';
      else later(step);
    };
    later(step);
  }
  const extrasDone = Promise.all([propsDone, cardsDone, voicesDone, timberDone]).catch(() => {});
  extrasDone.then(() => prebuildWorkshop());
  // The new renderer builds a material's shader in the frame that first draws it (about twice the JavaScript WebGLRenderer
  // takes). What the title screen's view does not show is drawn once behind it, a step in each idle moment (memwins.js
  // drawUnseen): the plants that came late, a mushroom field's ground, then the first of each thing along the trail, built
  // where it stands and let go again. Never while riding: a pause picks it up again.
  const warm = { on: !!gpu && !TUTORIAL && !params.has('nowarm'), left: null, busy: false };
  // one empty triangle with a ground tile's attributes ({ name: size }) makes the same pipeline as a real tile, without building the land there
  const TRIP_TILE = { position: 3, normal: 3, aLand: 4, aBerm: 4, aTrip: 1 }; // (terrain.js buildTileGeometry)
  function emptyGround(material, attributes) {
    const geo = new THREE.BufferGeometry();
    for (const [name, n] of Object.entries(attributes)) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(3 * n), n));
    const tile = new THREE.Mesh(geo, material);
    tile.receiveShadow = true;
    return tile;
  }
  function* warmSteps() {
    const seen = (groups) => drawUnseen(renderer, scene, camera, groups, post ? post.sceneRT : null);
    yield seen([cover.group, forest.group]);
    yield seen(findMeshes.slots.map((slot) => slot.g)); // (hidden until a find is near)
    for (const [material, attributes] of [[terrain.tripMaterial, TRIP_TILE], [ruts.material, { position: 3, color: 3, aLand: 4, aBerm: 4, normal: 3 }]]) {
      if (!material) continue;
      const tile = emptyGround(material, attributes); // (the ruts': ruts.js buildStrip)
      const done = seen([tile]);
      tile.geometry.dispose();
      yield done;
    }
    // [what draws it, the place it is first met, what else it draws there]. The place is looked for a step, built and drawn a step
    // (in one go: a module lets go of what is far from the camera at its next update)
    const cam = camera.clone();
    const met = [
      [structures, 'mountain'],
      [landmarks, 'landmark'],
      [landmarks, 'landmark', 2], // (a mast: its stays are lines, its lights points)
      [landmarks, 'landmark', 3], // (a power line)
      [water, 'ford'],
      [skills, 'skill'],
      [greatLakes, 'lake', 0, [shared.uTime.value, sim]],
      [destinations, 'dest'],
    ];
    for (const [m, kind, n = 0, args = []] of met) {
      // (the skills are picked one place after another, each slow the first time: a place a step)
      if (kind === 'skill') for (let k = 0; !trailSkills(0, k * PLACE_PERIOD).length && k < 20; k++) yield;
      const s = featureAt(kind, n);
      yield;
      if (s == null) continue;
      cam.position.set(trailX(s), 0, s);
      m.update(cam, ...args);
      while (m === destinations && m.job) m.update(cam); // (it builds in steps; to the end here: the frame's own update would drop it as far off)
      const done = seen([m.group]);
      m.update(camera, ...args);
      yield done;
    }
  }
  function warmWorld() {
    if (!warm.on || warm.busy) return;
    warm.busy = true;
    warm.left ||= warmSteps();
    const later = (f) => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 1000 }) : setTimeout(f, 200));
    const step = () => {
      if (state !== 'menu' && state !== 'paused') return void (warm.busy = false); // (riding: pause() asks again)
      try {
        const t0 = performance.now();
        let r = warm.left.next();
        while (!r.done && !r.value && performance.now() - t0 < 4) r = warm.left.next(); // (nothing drawn: on to the next)
        if (r.done) warm.on = warm.busy = false;
        else Promise.resolve(r.value).then(() => later(step), failed);
      } catch (e) {
        failed(e);
      }
    };
    // (whatever is left is built when it is first seen, as without this)
    const failed = (e) => {
      warm.on = warm.busy = false;
      console.warn('warm-up stopped:', e);
    };
    later(step);
  }
  extrasDone.then(warmWorld);
  // The Times screen (times.js): the segments' best and last times, over the title screen (or the pause screen)
  const timesPanel = new TimesPanel(() => closeTimes());
  let timesOpen = false;
  /** @param what 'times', or 'controls': the same panel lists every control, the device in use first (padnav.js controlsHelp) */
  function openTimes(what = 'times') {
    if (timesOpen || respawning || (state !== 'menu' && state !== 'paused')) return;
    timesOpen = true;
    input.takeActions();
    if (what === 'controls') timesPanel.showControls(controlsHelp(input.padFamily, input.pad ? 'pad' : matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys', input.oneStick));
    else timesPanel.show(segments.table());
    if (padui.ring) padui.ensure(timesPanel.el, navPreferred('times'));
  }
  function closeTimes() {
    if (!timesOpen) return;
    if (cardOpen) {
      // B, Esc, P, Start on a tutorial card: its first button (Got it, Resume); the finish card waits for a pick
      pickCard(cardOpen === 'finish' ? 'keep' : tutorialCard(cardOpen).buttons[0].id); // (the finish card: Keep riding, back to the playground; never a mode picked by B)
      return;
    }
    timesOpen = false;
    timesPanel.hide();
    input.takeActions();
    if (padui.ring) padui.ensure(menuEl, navPreferred('menu'));
  }
  document.getElementById('timesBtn').addEventListener('click', (e) => {
    e.currentTarget.blur();
    openTimes();
  });
  for (const id of ['controlsBtn', 'controlsInfo']) { // (the Ride step's Controls row, and the info button beside the control modes)
    document.getElementById(id).addEventListener('click', (e) => {
      e.currentTarget.blur();
      openTimes('controls');
    });
  }
  // --- Learn to ride (?tutorial=1; tutorial.js decides, this draws and acts; docs/features/tutorial.md). The lesson's prompt
  // strip (#tut) while riding; its cards (the pushback explanation, the debrief, the finish, its pause) are the Times panel
  // (times.js showCard) over the stopped ride, state 'paused' with timesOpen, so B / Esc / P / Start and the focus ring work as there.
  const tut = new Tutorial();
  let cardOpen = ''; // the tutorial card showing: '' | 'pushback' | 'debrief' | 'finish' | 'pause'
  const tutAt = {};
  const tutPl = {};
  /** Everything back to `m` metres along the lesson's line, stood beside the board facing along it (resetTo). */
  // ('play': the playground's start; 'spot': the playground spot nearest where the board is: tutorial.js playgroundSpot)
  const tutReset = (m) => {
    const p = m === 'play' ? playgroundAt(PLAY.START, tutAt) : m === 'spot' ? playgroundSpot(sim.x, sim.z, tutAt) : tutorialAt(m, tutAt);
    resetTo(p.z, { x: p.x, z: p.z, yaw: p.yaw });
  };
  const coarse = matchMedia('(pointer: coarse)');
  document.body.classList.toggle('tutorial', TUTORIAL);
  const tutM = () => tutorialPlace(sim.x, sim.z, tutPl).m; // metres along the lesson's line (the field has no trail)
  const tutFriends = () => [riderLabel(tutorialFriends()[0]), riderLabel(riderChoice || TUTORIAL_RIDER)]; // [the friend who teaches, the player's rider]
  // Step 1, getting on (the owner: "Michelle just is there to hold pixies hand to get her started.  She should be to the
  // right of the board and holding both her hands to get her started."): Michelle stands at the right of Pixie's board,
  // pinned there (friends.js pin: not ridden, not pushed off), and the two hold hands (rider.js hold; tutorial.js
  // helperSpot, holdPoints). Pixie pushes off, the hands let go (HELP.LET_GO); Michelle turns her board round where she
  // stands (HELP.TURN) and, once Pixie is clear of her (RIDER_SPACE), rides on as any friend. A look only: no physics.
  // (phase '' takes hold: only at boot and behind a fade, tutJump / the tutorial's respawn; never mid-screen)
  const help = { phase: '', w: 0, t: 0, near: 0, at: { x: 0, z: 0 }, spot: { x: 0, z: 0, yaw: 0 }, yaw0: 0, pel: { x: 0, z: 0 }, piv: { x: 0, z: 0 }, pts: { L: {}, R: {} } };
  const HELP_DODGE = 3; // m/s: the fastest Michelle, still pinned, steps away from a Pixie riding at her (never through her)
  function tutHelp(dt) {
    const slot = friends.slots.find((sl) => sl.name === tutorialFriends()[0]);
    if (!slot) return;
    const her = slot.rider;
    const want = tut.beat === 'on' && !tut.down && !sim.crashed && !rider.fall.active && !respawning && state === 'riding';
    const off = rider.stepOff.state === 'off';
    const moved = Math.hypot(sim.x - help.at.x, sim.z - help.at.z);
    // take hold: at the start, and after anything that put the board back in step 1 (Do it again: behind the fade)
    if (want && off && Math.abs(sim.v) < 0.3 && help.phase === '') {
      help.phase = 'hold';
      help.at.x = sim.x;
      help.at.z = sim.z;
      help.yaw0 = sim.yaw;
      slot.pin = helperSpot(sim, help.spot);
      help.near = Math.hypot(sim.x - help.spot.x, sim.z - help.spot.z);
      help.w = 1;
    }
    if (help.phase === '' && slot.pin) slot.pin = null; // (a fade put everyone back: the buddy has her)
    if (help.phase === 'hold') {
      const holding = want && off && Math.hypot(sim.x - help.at.x, sim.z - help.at.z) < HELP.MOVED;
      help.w = clamp(help.w + (holding ? dt : -dt) / HELP.LET_GO, 0, 1);
      if (help.w === 0 && (tut.beat !== 'on' || Math.hypot(sim.x - help.at.x, sim.z - help.at.z) >= HELP.MOVED)) {
        // let go: she turns round on the spot where she stands (her hips), her board swinging round under her
        help.phase = 'turn';
        help.t = 0;
        help.pel.x = her.real.j.pelvis.x;
        help.pel.z = her.real.j.pelvis.z;
        const sn = Math.sin(help.spot.yaw);
        const cs = Math.cos(help.spot.yaw);
        help.piv.x = help.spot.x + cs * help.pel.x + sn * help.pel.z;
        help.piv.z = help.spot.z - sn * help.pel.x + cs * help.pel.z;
      }
    }
    if (help.phase === 'turn') {
      help.t += dt;
      const k = smoothstep(0, 1, help.t / HELP.TURN);
      const yaw = help.yaw0 + Math.PI * (1 - k);
      const sn = Math.sin(yaw);
      const cs = Math.cos(yaw);
      help.spot.yaw = yaw;
      help.spot.x = help.piv.x - (cs * help.pel.x + sn * help.pel.z);
      help.spot.z = help.piv.z - (-sn * help.pel.x + cs * help.pel.z);
      if (k >= 1 && Math.hypot(sim.x - help.spot.x, sim.z - help.spot.z) > RIDER_SPACE + 0.15 && !sim.crashed) {
        slot.pin = null; // (on her way: the buddy rides from where she stands)
        help.phase = 'free';
      }
    }
    // pinned, she is out of `separate`: Pixie never comes closer than she was (it ratchets up to RIDER_SPACE as Pixie
    // rides off); one who rides at her (steering right at once in step 2) finds her stepping away, at HELP_DODGE at most
    if (slot.pin && (help.phase === 'hold' || help.phase === 'turn')) {
      const dx = help.spot.x - sim.x;
      const dz = help.spot.z - sim.z;
      const d = Math.hypot(dx, dz) || 1e-6;
      help.near = Math.max(help.near, Math.min(d, RIDER_SPACE));
      const push = Math.min(help.near - d, HELP_DODGE * dt);
      if (push > 0) {
        for (const q of [help.spot, help.piv]) {
          q.x += (dx / d) * push;
          q.z += (dz / d) * push;
        }
      }
    }
    if (help.phase !== 'hold') help.w = 0;
    if (help.w > 0) {
      holdPoints(sim, help.pts);
      rider.hold.L.copy(help.pts.L);
      rider.hold.R.copy(help.pts.R);
      her.hold.L.copy(help.pts.R); // (face to face: her left hand in Pixie's right)
      her.hold.R.copy(help.pts.L);
    }
    rider.hold.w = her.hold.w = smoothstep(0, 1, help.w);
  }
  /** What the ride did this frame, for tutorial.js (read only: nothing here changes the ride). */
  const tutFeed = (inp = {}) => ({
    ...tutorialPlace(sim.x, sim.z, tutPl, sim.yaw), dist: sim.distance, v: sim.v, steer: inp.steer || 0, crashed: sim.crashed || rider.fall.active, cause: sim.crashCause,
    off: rider.stepOff.state === 'off', stops: rider.stepOff.stops, bonks: tutBonks, look: chase.lookBack, mode: friends.mode, haptic: sim.haptic,
    wob: sim.swA > 0 ? (sim.swSaved ? 2 : 1) : 0,
  });
  /** Do what the lesson asks: put the board back (behind the fade) or open a card. What comes after a reset waits for it (the next frame's call). */
  function tutWants() {
    for (let w = tut.take(); w; w = tut.take()) {
      if (w.card) openCard(w.card);
      else if (w.reset != null) return tutJump(w.reset);
    }
  }
  /** Behind the fade: the board `m` metres into the lesson, stood beside it, the friends round it (resetTo). */
  function tutJump(m) {
    if (respawning) return;
    respawning = true;
    respawnTimer = -1;
    hud.fade(true);
    setTimeout(() => {
      tutReset(m);
      help.phase = ''; // (behind the fade: step 1's hands may take hold again)
      respawning = false;
      hud.fade(false);
    }, FADE_MS);
  }
  function openCard(id) {
    if (state === 'riding') {
      state = 'paused'; // (game time stops: update's simDt)
      input.reset();
      rumble.stop();
      sound.setPaused(true);
      document.body.classList.remove('riding');
    }
    cardOpen = id;
    timesOpen = true;
    input.takeActions();
    timesPanel.showCard(tutorialCard(id, { friends: tutFriends(), metric: hud.metric, play: tut.beat === 'play' }), pickCard);
    if (padui.ring) padui.ensure(timesPanel.el, navPreferred('times'));
  }
  function resumeTutorial() {
    state = 'riding';
    input.reset();
    document.body.classList.add('riding');
    sound.start();
    canvas.focus();
  }
  /** A card's button: Got it / Resume (ride on), Skip this step, Do it again, Ride the trail, Back to the menu / Exit tutorial. */
  function pickCard(choice) {
    const id = cardOpen;
    if (!id) return;
    cardOpen = '';
    timesOpen = false;
    timesPanel.hide();
    input.takeActions();
    if (choice === 'exit' || choice === 'menu') return leaveTutorial(null);
    if (RIDE_MODES.includes(choice)) return leaveTutorial(choice); // (the finish card: Redwood or Skyline, and ride the trail)
    if (choice === 'again') {
      tutFinishSaid = tutPlaySaid = false;
      tut.restart();
      while (tut.take());
      resetTaunt();
      resumeTutorial();
      return tutJump(TUT.START);
    }
    if (choice === 'skip') {
      tut.skip(tutFeed());
      resumeTutorial();
      return tutWants();
    }
    if (choice === 'keep') {
      tut.keepPlaying(); // (the finish card's Keep riding: back to the playground where the board stands)
      return resumeTutorial();
    }
    tut.closeCard(id);
    resumeTutorial();
    if (id === 'debrief') return tutWants(); // (the playground next, behind the fade)
  }
  /**
   * Out of the tutorial: the page again without it (its rocks were laid at boot). `ride` ('redwood' | 'skyline', the finish
   * card's pick): the reload starts a ride at once in that control mode, which is also saved as the player's own.
   */
  function leaveTutorial(ride) {
    sound.stopSong(); // (a card's line, the finish card's included, ends with the button: never heard while the page goes)
    tutPending = '';
    const u = new URL(location.href);
    for (const k of ['tutorial', 'z', 'start', 'play', 'step']) u.searchParams.delete(k);
    if (ride) for (const k of ['controls', 'time']) u.searchParams.delete(k); // (that ride's own picks win: by day, the mode just picked)
    try {
      if (ride) sessionStorage.setItem(AUTORIDE_KEY, JSON.stringify(tutorialRide(ride))); // (Pixie, Michelle and Rootbeer, by day, in that mode: that one ride)
      sessionStorage.setItem('tf-launched', '1'); // (no launch page on the way back)
    } catch {
      /* storage may be unavailable */
    }
    if (ride)
      try {
        localStorage.setItem(CONTROLS_KEY, ride); // (an explicit choice: the next game starts in it too)
      } catch {
        /* storage may be unavailable */
      }
    location.href = u.toString();
  }
  /** The strip's words, for the device in use (keys, touch or this controller's buttons): set only when they change. */
  let tutShown = '';
  const tutEl = { step: document.getElementById('tutStep'), line: document.getElementById('tutLine'), text: document.getElementById('tutText'), skip: document.getElementById('tutSkip') };
  function tutPrompt() {
    const device = input.pad ? 'pad' : coarse.matches ? 'touch' : 'keys';
    const p = tut.prompt(controlNames(device, input.padFamily), tutFriends(), { dist: sim.distance, metric: hud.metric });
    const key = p.step + p.who + p.line + p.text + tut.beat;
    if (key === tutShown) return;
    tutShown = key;
    tutEl.step.textContent = p.step;
    tutEl.line.textContent = `${p.who}: “${p.line}”`;
    tutEl.text.textContent = p.text;
    // (the playground: the strip's Skip is Ready for the trail, the finish card)
    const ready = tut.beat === 'play';
    tutEl.skip.textContent = ready ? 'Ready for the trail' : 'Skip';
    tutEl.skip.title = ready ? 'Ready for the trail: Redwood or Skyline' : 'Skip this step';
    tutEl.skip.classList.toggle('ready', ready);
  }
  // The lesson's spoken lines (tutorial.js TUTORIAL_VOICE; docs/features/tutorial.md "Voices"): a beat's line once as it
  // begins (riding), a card's as it opens (said over the stopped game: audio.js overPause), an "again" line after a miss or
  // a fall, each key once a beat. One at a time: whatever moves the lesson on (the next beat, a card closed, Skip, a fall,
  // a reset's fade) cuts the line off (audio.js stopSong). A line waits while its key shows: for the sprite to load and
  // for sound to start (a tap), then up to TUT_VOICE_WAIT s for its decode, then is let go unheard (never after its key).
  const TUT_VOICE_WAIT = 4;
  const tutSaid = new Set(); // the keys said (or let go) this beat
  let tutSaidBeat = '';
  let tutVoiceKey = ''; // what the lesson shows now: a beat, 'card:<id>', 'note:<note>', or '' (a fade)
  let tutVoiceAt = 0;
  let tutPending = ''; // the key whose line waits to be said
  let tutFinishSaid = false; // the finish card's line has been said (or let go) this run: not again when the playground opens it again
  let tutPlaySaid = false; // the playground's line ("Now play!") likewise: once a run, not again after Keep riding
  const tutVoiceIds = () => [tutorialFriends()[0], riderChoice || TUTORIAL_RIDER]; // [the friend who teaches, the player's rider]
  /** The keys whose lines may be wanted next (decoded ahead: audio.js prepare). */
  const tutVoiceSoon = () => {
    const next = BEATS[BEATS.indexOf(tut.beat) + 1] || '';
    const cards = { bonk2: 'card:wobble', push: 'card:pushback', bail: 'card:debrief', debrief: 'card:finish', play: 'card:finish' }; // (the card a beat leads to)
    return [tutVoiceKey, tut.beat, cards[tut.beat], next, ...Object.keys(TUTORIAL_VOICE).filter((k) => k.startsWith('note:'))];
  };
  function tutVoice() {
    const now = performance.now() / 1000;
    if (tut.beat !== tutSaidBeat) {
      tutSaidBeat = tut.beat;
      tutSaid.clear();
    }
    const key = respawning ? '' : cardOpen ? (cardOpen === 'pause' ? tutVoiceKey : 'card:' + cardOpen) : state === 'riding' ? (tut.note ? 'note:' + tut.note : tut.beat) : tutVoiceKey;
    if (key !== tutVoiceKey) {
      sound.stopSong(); // (the line that was being said, if any: the lesson moved on)
      tutVoiceKey = key;
      tutVoiceAt = now;
      tutPending = key && !tutSaid.has(key) && !(key === 'card:finish' && tutFinishSaid) && !(key === 'play' && tutPlaySaid) ? key : ''; // (the finish card's long line once a run: Keep riding and back is quiet)
    }
    const ids = tutVoiceIds();
    const wants = [];
    for (const k of tutVoiceSoon()) {
      const v = tutorialVoice(k, ids);
      if (v) wants.push({ character: v.character, event: v.event });
    }
    sound.prepare(wants);
    if (!tutPending) return;
    if (cardOpen === 'pause') {
      tutVoiceAt = now; // (paused: a line still waiting waits for Resume, never said over the pause card)
      return;
    }
    const v = tutorialVoice(tutPending, ids);
    const rec = v && sound.voiceLines[v.character]?.[v.event]?.[0];
    const line = rec && { ...rec, character: v.character, event: v.event, tutorial: true, overPause: tutPending.startsWith('card:') };
    if (!rec || !sound.running) tutVoiceAt = now; // (the sprite still loading, or no tap yet: the line waits as long as its key shows)
    if (line && sound.isReady(line) && sound.say(line, 0, 1)) tutPending = '';
    else if (!v || now - tutVoiceAt > TUT_VOICE_WAIT) tutPending = ''; // (no line for this key: silent; or its decode never came in time)
    if (!tutPending) tutSaid.add(tutVoiceKey);
    if (!tutPending && tutVoiceKey === 'card:finish') tutFinishSaid = true;
    if (!tutPending && tutVoiceKey === 'play') tutPlaySaid = true;
  }
  document.getElementById('tutSkip').addEventListener('click', (e) => {
    e.currentTarget.blur();
    if (state !== 'riding' || respawning) return;
    tut.skip(tutFeed());
    tutWants();
  });
  // the title screen's Learn to ride row: the page again with ?tutorial=1 (the lesson's rocks are laid at boot), riding at once
  document.getElementById('learnBtn').addEventListener('click', (e) => {
    e.currentTarget.blur();
    const u = new URL(location.href);
    for (const k of ['z', 'start', 'section', 'step', 'play']) u.searchParams.delete(k);
    u.searchParams.set('tutorial', '1');
    try {
      sessionStorage.setItem('tf-launched', '1');
    } catch {
      /* storage may be unavailable */
    }
    location.href = u.toString();
  });
  document.getElementById('workshopBtn').addEventListener('click', (e) => {
    e.currentTarget.blur();
    openWorkshop();
  });
  // touch screens have no P key: the pause button (top right) opens the menu again
  document.getElementById('pauseBtn').addEventListener('click', pause);
  // Full screen. Where the browser has the fullscreen API (Android, iPad, desktop) a
  // button toggles it and asks for landscape. An iPhone has no such API: the only way to
  // lose Safari's bars there is to open the game from the home screen (see the manifest
  // and the apple-* tags in index.html), so say that instead.
  {
    const root = document.documentElement;
    const request = root.requestFullscreen || root.webkitRequestFullscreen;
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    const current = () => document.fullscreenElement || document.webkitFullscreenElement;
    const enabled = !!request && (document.fullscreenEnabled || document.webkitFullscreenEnabled);
    const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
    const fsBtn = document.getElementById('fsBtn');
    if (enabled && !standalone) {
      fsBtn.hidden = false;
      fsBtn.addEventListener('click', () => {
        fsBtn.blur();
        if (current()) return exit.call(document);
        Promise.resolve(request.call(root))
          .then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'))
          .catch(() => {}); // refused, or no orientation lock: nothing to do about it
      });
      for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => fsBtn.classList.toggle('sel', !!current()));
    } else if (!enabled && navigator.standalone === false && window.self === window.top) {
      document.getElementById('a2hs').hidden = false; // iPhone Safari itself (not a page embedded in an app), not yet on the home screen
    }
  }

  // Master volume (the owner, 2026-12-08: "Need a volume slider in settings."): the Settings step's slider, so the pause
  // screen's too. volume.js is the maths (gain v * v, 100% exactly 1), audio.js setVolume the gain after the compressor.
  // Saved as tf-volume; ?volume=<0..1> wins for this page (saved only once the slider is moved).
  function setVolume(v, save) {
    volumeNow = v;
    sound.setVolume(v);
    const pct = Math.round(v * 100);
    if (+volSlider.value !== pct) volSlider.value = String(pct);
    volSlider.style.setProperty('--v', pct + '%');
    volSlider.setAttribute('aria-valuetext', volumeLabel(v));
    document.getElementById('volOut').textContent = volumeLabel(v);
    if (save)
      try {
        localStorage.setItem(VOLUME_KEY, String(v));
      } catch {
        /* storage may be unavailable */
      }
  }
  volSlider.addEventListener('input', () => setVolume(+volSlider.value / 100, true));
  // the arrow keys go through navMove only (input.js lets repeats through to the page): never the slider's own 1% step too
  volSlider.addEventListener('keydown', (e) => {
    if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End' || e.key.startsWith('Page')) e.preventDefault();
  });
  setVolume(volumeNow, false); // (the slider and its label)

  // Frame-rate readout: F on a keyboard, or this button (the only way on a phone). It always
  // starts off (the owner asked for that); switching it on lasts until the page is reloaded.
  const fpsBtn = document.getElementById('fpsBtn');
  const showFps = (on) => {
    if (on !== hud.showFps) hud.toggleFps();
    fpsBtn.classList.toggle('sel', hud.showFps);
  };
  fpsBtn.addEventListener('click', () => {
    showFps(!hud.showFps);
    fpsBtn.blur();
  });
  try {
    localStorage.removeItem('tf-fps'); // an older build remembered the readout being on
  } catch {
    /* storage may be unavailable */
  }
  // (only the preset buttons: FPS and Full screen once shared their row, and treating them as
  // presets saved the preset "undefined" and reloaded the page on every tap)
  // The ride: the world is laid out from it at boot, so a change reloads, like a preset.
  // Start at: a checkpoint a little before a trail feature (checkpoints.js). The board is moved there at
  // once behind a fade, on the title screen or paused; paused, it is a fresh ride (health, TOP, distance).
  function pickStart(pick) {
    if (respawning || (state !== 'menu' && state !== 'paused')) return;
    const st = pick.kind === 'start' ? { s: homeS } : pick.kind === 'random' ? randomStart(Math.random, homeS, startPick.spot) : startFor(pick.kind, pick.n, homeS);
    if (st && pick.kind === 'random') {
      pick = { kind: 'random', n: 0, spot: { kind: st.kind, n: st.n } };
      hud.toast(`Random start: ${checkpointLabel(pick.spot)}`, 2200);
    }
    if (!st) {
      hud.toast(`No ${checkpointLabel({ kind: pick.kind, n: 0 }).replace(/ 1$/, '').toLowerCase()} on this ride`, 2200);
      return;
    }
    startPick = pick;
    resume = null; // (somewhere else picked: a fresh ride)
    refreshMenu();
    respawning = true;
    hud.fade(true);
    setTimeout(() => {
      if (wood !== ringRide()) {
        // its wood comes or goes: whatever was laid out by how dense the forest is, again (resetTo has it streamed in whole, behind the fade)
        wood = !wood;
        setWood(wood ? ringWood : null);
        terrain.redo();
        forest.redo();
        cover.cells.clear();
        wildlife.fauna.cells.clear();
      }
      resetTo(st.s);
      if (state === 'paused') {
        // paused, a checkpoint is a fresh ride that never passes through start()'s menu branch: what that does for a ride
        hud.newRide();
        saveStoke(); // (a fresh ride's points and distance, as start()'s menu branch: stoke.js)
        stoke.newRide();
        odometer.newRide();
        stokeSc.prevS = NaN;
        traffic.passersby.newRide();
        resetTaunt();
        lowPending = false;
        segToast = null;
        chatter.event({ type: 'start' }); // (its per-ride state; the friend's "let's go" line it queues is dropped while paused)
        newRideState();
      }
      respawning = false;
      hud.fade(false);
    }, FADE_MS);
  }
  document.getElementById('startPrev').addEventListener('click', () => pickStart({ kind: stepKind(startPick.kind, -1), n: 0 }));
  document.getElementById('startNext').addEventListener('click', () => pickStart({ kind: stepKind(startPick.kind, 1), n: 0 }));
  // The name opens the whole list (the owner: "if I click on the name it should show me a list of all the short cuts I can just scroll through and select the one I want"): ‹ › still step through the kinds.
  const startSheet = document.getElementById('startSheet');
  function closeStartList() { startSheet.hidden = true; }
  function openStartList() {
    if (respawning || (state !== 'menu' && state !== 'paused')) return;
    const body = document.getElementById('startSheetBody');
    body.textContent = '';
    const chip = (text, pick, on) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      if (on) b.classList.add('sel');
      b.addEventListener('click', () => { closeStartList(); pickStart(pick); });
      return b;
    };
    const row = (label, chips) => {
      const r = document.createElement('div');
      r.className = 'ss-row';
      const l = document.createElement('span');
      l.textContent = label;
      r.append(l, ...chips);
      body.append(r);
    };
    row('Ride', [chip('Start', { kind: 'start', n: 0 }, startPick.kind === 'start'), chip('Random', { kind: 'random', n: 0 }, startPick.kind === 'random')]);
    for (const k of startList(homeS)) {
      const chips = [];
      for (let n = 0; n < k.count; n++) chips.push(chip(String(n + 1), { kind: k.id, n }, startPick.kind === k.id && startPick.n === n));
      row(k.label, chips);
    }
    startSheet.hidden = false;
    const cur = body.querySelector('button.sel');
    if (cur) cur.scrollIntoView({ block: 'center' });
  }
  document.getElementById('startKind').addEventListener('click', openStartList);
  document.getElementById('startSheetClose').addEventListener('click', closeStartList);
  startSheet.addEventListener('click', (e) => { if (e.target === startSheet) closeStartList(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !startSheet.hidden) { closeStartList(); e.stopPropagation(); } }, true);
  document.getElementById('startMore').addEventListener('click', () => pickStart(startPick.kind === 'random' ? { kind: 'random', n: 0 } : { kind: startPick.kind, n: nextOccurrence(startPick.kind, startPick.n, homeS) }));
  // The time of day: the light is built into the shaders at boot (timeofday.js), so a change reloads.
  for (const b of document.querySelectorAll('#timePick button[data-time]')) {
    b.classList.toggle('sel', b.dataset.time === TIME_NAME);
    b.addEventListener('click', () => {
      if (b.dataset.time === TIME_NAME) return;
      backToSettings();
      const stored = saveTime(b.dataset.time);
      const u = new URL(location.href);
      if (stored && !u.searchParams.has('time')) location.reload();
      else {
        u.searchParams.set('time', b.dataset.time);
        location.href = u.toString();
      }
    });
  }
  for (const b of document.querySelectorAll('#quality button[data-q]')) {
    b.classList.toggle('sel', b.dataset.q === quality.name);
    b.addEventListener('click', () => {
      // a preset sizes buffers, render targets and shader text, so switching reloads
      backToSettings();
      const stored = saveQuality(b.dataset.q);
      const u = new URL(location.href);
      if (stored && !u.searchParams.has('q')) location.reload();
      else {
        u.searchParams.set('q', b.dataset.q);
        location.href = u.toString();
      }
    });
  }
  goStep(step); // (after every pick above has its selection: the summary reads them)

  // What the GPU can hold: a rung on the load-shedding ladder (adapt.js), remembered per
  // preset so a phone does not have to rediscover it on every visit.
  const RUNG_KEY = 'tf-rung-' + quality.name + (quality.name === 'ultra' ? '-2' : ''); // (-2: Ultra's leaner touch recipe starts afresh, not on the rung the old one sank to)
  let savedRung = 0;
  try {
    savedRung = params.has('frames') ? 0 : +localStorage.getItem(RUNG_KEY) || 0;
  } catch {
    /* storage may be unavailable */
  }
  const adaptive = new Adaptive(makeLadder(quality), savedRung);
  const LOWFPS_KEY = 'tf-lowfps'; // (sessionStorage) the preset the low frame rate note was last shown for
  let lowShown = '';
  try {
    lowShown = sessionStorage.getItem(LOWFPS_KEY) || '';
  } catch {
    /* storage may be unavailable */
  }
  const lowFps = new LowFps(quality.name, lowShown);
  function showLowFps() {
    const text = lowFpsText(quality.name);
    if (!text) return;
    hud.notice(text, LOWFPS_MS);
    try {
      sessionStorage.setItem(LOWFPS_KEY, quality.name);
    } catch {
      /* storage may be unavailable */
    }
  }
  let lowPreview = params.has('lowfps') && !!lowFpsText(quality.name) ? 4 : 0; // (a preview: ?lowfps=1 shows it after 4 s of riding, without the slow frames; not on Low, which has no lower Detail)
  const maxPixelRatio = () => renderRatio(quality, innerWidth, innerHeight, devicePixelRatio, quality.touch); // (an iPad's Ultra has a pixel budget: quality.js TOUCH)
  let pixelRatio = maxPixelRatio() * adaptive.level.scale;
  // On the title screen the picks sit over the lower middle, where the rider stands: the scene is
  // drawn a little higher there (a view offset, nothing moves), so the character shows above them.
  // Held sideways the rider and friends steps put their picks on the right and the rider on the left.
  const MENU_VIEW_LIFT = 0.16; // of the screen's height
  const MENU_VIEW_SIDE = 0.2; // of its width, sideways, on the rider and friends steps (index.html, same aspect)
  const viewLift = { x: 0, y: 0 };
  // (true: the next update builds the world round the camera whole. A boot's first always: one straight into a ride, ?play, the tutorial
  // or its Ride the trail, never changes the title's view offset, and its water, mirror and shore stones came two cells a frame)
  let restream = true;
  function liftView(x, y) {
    viewLift.x = x;
    viewLift.y = y;
    if (x || y) camera.setViewOffset(innerWidth, innerHeight, x * innerWidth, y * innerHeight, innerWidth, innerHeight);
    else camera.clearViewOffset();
  }
  function menuView() {
    if (cardOpen || (state !== 'menu' && state !== 'paused')) return [0, 0]; // (a tutorial card stops the ride where it is: no menu offset)
    const side = innerWidth >= innerHeight * 1.4 && step < 2;
    return side ? [MENU_VIEW_SIDE, 0.06] : [0, MENU_VIEW_LIFT];
  }
  function resize() {
    pixelRatio = maxPixelRatio() * adaptive.level.scale; // (the touch budget depends on the size)
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(innerWidth, innerHeight, false);
    if (post) post.setSize(innerWidth, innerHeight, pixelRatio);
    camera.aspect = innerWidth / innerHeight;
    liftView(viewLift.x, viewLift.y); // (updates the projection)
    adaptive.hold(1); // resizing buffers stutters
  }
  /** Put the current rung into effect: resolution and which post effects run. */
  function applyLevel() {
    if (post) post.setShed(adaptive.level.shed);
    resize();
    try {
      localStorage.setItem(RUNG_KEY, adaptive.rung);
    } catch {
      /* storage may be unavailable */
    }
  }
  addEventListener('resize', resize);
  applyLevel();

  // Follow the trail: used for the menu backdrop and for automated test rides.
  const _nt = { s: 0, d: 0 };
  const autoInput = { thr: 0, steer: 0 };
  function autopilot(target = 6.2) {
    nearestTrail(sim.x, sim.z, _nt);
    const aim = trailAim(_nt.s, sim.v); // look-ahead, in metres of trail
    const tz = trailAhead(_nt.s, aim);
    const dx = trailDX(tz);
    const off = (aimOffset(_nt.s, tz, sim.v, aim) + laneOffset(_nt.s, tz, sim.v, aim)) / Math.sqrt(1 + dx * dx); // (outward in a bend, or it cuts the inside; a boulder garden's corridor, a split's path: slowplan.js)
    autoInput.steer = steerToward(wrapAngle(Math.atan2(trailX(tz) + off - sim.x, tz - dx * off - sim.z) - sim.yaw));
    autoInput.thr = clamp((Math.min(target, trailSpeed(_nt.s)) - sim.v) * 0.7, -1, 0.85); // slow for a mountain's hairpins
    return autoInput;
  }

  /**
   * Who rode into whom (pileup.js): the player and the riding friends, each where their body lies once down (the ragdoll's
   * pelvis). Only while riding: on the title screen the backdrop's autopilot never steers round anybody.
   */
  function pileUps(dt) {
    let n = 0;
    const put = (id, sim, r) => {
      const p = (pileRiders[n] ??= { id: '', sim: null, body: null });
      n++;
      p.id = id;
      p.sim = sim;
      p.body = r.fall.active ? r.body : null;
    };
    put('player', sim, rider);
    friends.slots.forEach((slot, i) => slot.name && put(i, slot.buddy.sim, slot.rider));
    pileup.enabled = state === 'riding' && !ambulance.holds && params.get('pileup') !== 'off';
    pileup.collide = collideOn() && !TUTORIAL; // (riders collide: the Workshop's switch, ?collide=1 / 0; never in the lesson)
    pileup.step(dt, pileRiders.slice(0, n));
  }

  let acc = 0;
  const eye = new DrawView(sim); // the player's board between two physics steps (rider/drawview.js) ...
  let seen = sim; // ... as this frame draws it: for what is only looked at (the board, the rider, the camera, the grass pushed aside); the sim itself when not smoothing
  let summited = 0; // slot of the last mountain whose lookout the rider reached
  let sidewound = 0; // the last Sidewinder toast shown (slot and stage)
  /**
   * What one ride remembers that nothing else resets: called for a fresh ride (freshRide) and for a checkpoint picked
   * while paused (pickStart). start()'s menu branch, resetTo and resetTaunt do the rest.
   */
  function newRideState() {
    summited = 0;
    sidewound = 0;
    lipDrop = null; // (the steep drop the friends stood at, and the one the player was cheered down: dropCheer)
    lipCheered = null;
    pushbackSaid = false;
    headlightShed = false; // (a fresh ride tries the headlight again)
    // the build line: paused, where the board now is (as pause() shows it); otherwise the plain build
    document.getElementById('build').textContent = state === 'paused' ? BUILD_TEXT + ' · z ' + Math.round(trailS()) + ' m' : BUILD_TEXT;
  }
  /**
   * Advance the sim and everything that follows it by dt seconds of game time. `smooth`: draw it between the last two
   * physics steps (the game's own frames); false: where the sim now is (window.__tf's stepping, the tools).
   */
  function tick(dt, inp, smooth = false) {
    acc += worldDt(dt, SCALE); // (the one place the world's pace is set: see SCALE)
    friends.raceHold = ambulance.holds; // (race mode pauses while the ambulance has the ride: buddy.js)
    // stepping off at a stop, and the quick stop (rider/stepoff.js; docs/features/step-off.md): decided before the board
    // moves, from the input it is about to get, so a push forward is ridden this very step (the foot only follows)
    const so = rider.stepOff;
    so.enabled = state === 'riding';
    so.step(dt, { v: sim.v, grounded: sim.grounded, busy: sim.crashed || rider.fall.active || rider.rise > 0 || respawning || ambulance.holds || sim.varial > 0, thr: inp.thr * sim.stance, steer: inp.steer, jump: inp.jump, decel: -(sim.accel || 0) * Math.sign(sim.v) * SCALE });
    sim.quickStop = so.braking;
    sim.stoodOff = so.state === 'off'; // (audio.js: the motor's hum stops while the rider stands beside the board)
    // the tail drags down a steep face (physics.js "Tail drag"): the player's board, while riding (not on the title
    // screen's backdrop); ?tail=0 turns it off
    sim.tailDrag = state === 'riding' && tailOn;
    // the Trick button's body varial: the player in Skyline, riding, never the tutorial (controls.js varialOn; doTrick)
    // off a skills feature without a jump is a fall (physics.js DROP_FALL_H): the player's own input, riding (not the
    // autopilot, ?auto or window.__tf.run's, which never jump), never the tutorial's playground; ?dropoff=0 off
    sim.dropFalls = state === 'riding' && inp === input && !TUTORIAL && dropOn;
    sim.bodyVarial = varialOn(controls, { tutorial: TUTORIAL, riding: state === 'riding' });
    if (!sim.bodyVarial) sim.trickDue = false; // (a press left from before a pause or the menu is no trick)
    friends.stepOffOn = state === 'riding';
    if (TUTORIAL) tutHelp(dt); // (step 1: Michelle holding Pixie's hands; before the friends' steps and the poses)
    while (acc >= FIXED_STEP) {
      eye.before();
      friends.before();
      sim.step(FIXED_STEP, inp);
      friends.step(FIXED_STEP, sim, rider.fall.active ? rider.body : sim, pileup);
      pileUps(FIXED_STEP);
      eye.after();
      friends.after();
      acc -= FIXED_STEP;
    }
    const alpha = smooth ? acc / FIXED_STEP : 1; // (under 1: the loop above)
    seen = eye.at(alpha);
    // stepped off: tipped onto the tail by REST; a quick stop's slam (physics.js QS_SCRAPE): the trailing end down on the
    // dirt (the slope's own angle plus REST, from the sim's pitch), until the foot takes over. Which end is the stop's
    // latched `end` (stepoff.js): riding switch the nose, slammed and then rested on, never sim.travelSign (it is +1
    // again at a standstill)
    const offW = rider.offW;
    const pose = (s) => poseBoard(board, s, boardRest(offW, s.qsSlam * (1 - offW), rider.offEnd, rider.offEnd < 0 ? REST_NOSE : REST, s.slope, s.pitch));
    // a bonk's hit stop (HIT_STOP): for a few wall-clock hundredths of a second the rider's body and the board's attitude
    // hold the pose they had as the release went off, while both still go where the sim is (nothing that is game state
    // waits: the sim, the friends, the traffic, the timers, the camera, the sound and the HUD all carry on)
    const holdPose = hitStop > 0 && !sim.crashed && !rider.fall.active;
    hitStop = holdPose ? Math.max(0, hitStop - dt) : 0;
    if (holdPose) {
      board.position.set(seen.x, seen.y, seen.z);
      board.rotation.y = seen.yaw;
      rider.carry(sim, seen);
    } else {
      pose(sim); // (the rider's real pose first, a fall starts from it; then both as they are drawn)
      rider.advance(sim, board, dt, sim.colliders);
      if (seen !== sim) pose(seen);
      rider.draw(seen, board, smooth);
    }
    if (sim.tailScrape > 0) chase.shake = Math.max(chase.shake, TAIL_SHAKE * sim.tailScrape); // (a tiny judder, no more)
    friends.update(dt, alpha);
    if (TUTORIAL) chatter.queue.length = 0; // (no voices in the tutorial: its prompts speak for the friends)
    else listen(dt);
    if (ambulance.holds) {
      const st = ambulance.state;
      ambulance.step(dt, bodyOf(rider, sim));
      if (st === 'dispatched' && ambulance.state === 'arriving') hud.toast('Ambulance on the way', 2600); // (again, if a friend's line hid it)
      if (ambulance.over) endRide();
    }
    if (state === 'riding' && !TUTORIAL) stepSegments(dt); // (the tutorial times nothing and records nothing)
    if (stokeOn()) stepStoke(worldDt(dt, SCALE)); // (game time: stoke.js)
    if (sim.grounded) groundY = sim.y;
    animals(dt);
    dust.update(sim, dt, seen);
    // look behind (camera.js lookBackPose, a hard cut): held RB / R1 or B, riding only, never in a fall or with the ambulance
    chase.others.length = 0; // (friends kept off the reversed arm: camera.js armClear)
    for (const f of friends.slots) if (f.name) chase.others.push(f.seen);
    chase.lookBack = (lookDbg.force ?? input.lookBack) && state === 'riding' && !sim.crashed && !rider.fall.active && !respawning && !ambulance.holds;
    chase.box = ambulance.shown ? vanBox : null; // (the arm never swings into the van: camera.js armBox)
    if (chase.box) Object.assign(vanBox, { x: ambulance.x, z: ambulance.z, yaw: ambulance.yaw });
    chase.plain = state === 'menu'; // (the title screen's backdrop: always the Normal view, camera.js)
    chase.tilt = RING_TILT * ring.share.value;
    if (post && !TIME.raySun) post.raysShare = 1 - ring.share.value; // (tipped up, the day's sun comes into the picture and its shafts, fed by any bright pixel, would white it out)
    chase.update(seen, rider.focusPoint(seen, focus), input, dt);
    shared.uTime.value += dt;
    // foliage gives way to the rider (PUSH_GLSL); the wake follows a moment behind
    const push = Math.min(1, 0.4 + Math.abs(seen.v) / 6);
    shared.uRider.value.set(seen.x, seen.y, seen.z, push);
    const wake = shared.uWake.value;
    if (wake.y < -1e3 || Math.hypot(wake.x - seen.x, wake.z - seen.z) > 12) wake.set(seen.x, seen.y, seen.z, push);
    wake.set(damp(wake.x, seen.x, 5, dt), damp(wake.y, seen.y, 5, dt), damp(wake.z, seen.z, 5, dt), push);
    shared.uRiderDir.value.set(Math.sin(seen.yaw) * sim.travelSign, 0, Math.cos(seen.yaw) * sim.travelSign);
    // the top of a mountain: say so once, at the lookout
    const here = placeAt(Math.round(sim.z / PLACE_PERIOD));
    if (here && here.type === 'mountain' && here.k !== summited && Math.hypot(sim.x - here.lx, sim.z - here.lz) < 9) {
      summited = here.k;
      if (state === 'riding') hud.toast(`Summit · ${hud.metric ? Math.round(here.top) + ' m' : Math.round(here.top * 3.281) + ' ft'} up`, 2600);
    }
    // a Sidewinder: say what it is at the trailhead, and when the rider is down
    if (here && here.type === 'sidewinder' && state === 'riding') {
      const stage = sim.z > here.bottom ? 2 : sim.z > here.head + 4 && sim.z < here.top + 60 ? 1 : 0;
      if (stage && sidewound !== here.k * 2 + stage) {
        sidewound = here.k * 2 + stage;
        const drop = hud.metric ? Math.round(here.drop) + ' m' : Math.round(here.drop * 3.281) + ' ft';
        const len = hud.metric ? (here.length / 1000).toFixed(1) + ' km' : (here.length / 1609.34).toFixed(1) + ' mi';
        hud.toast(stage === 1 ? `Sierra Sidewinder · ${drop} down in ${len} · ${here.hairpins.filter((h) => h.radius < 12).length} switchbacks` : `Bottom of the Sidewinder · ${drop} below the trailhead`, 3600);
      }
    }
    if (TUTORIAL && state === 'riding' && !respawning) {
      tut.step(dt, tutFeed(inp)); // (after the look-back is decided, above)
      tutWants();
    }
  }

  // Wildlife reacts to whoever is nearest: the player (where they lie, after a fall) and the
  // friends, who ride a little ahead. What it says happened is played from where it happened.
  const herd = [{ x: 0, z: 0, vx: 0, vz: 0 }, { x: 0, z: 0, vx: 0, vz: 0 }, { x: 0, z: 0, vx: 0, vz: 0 }];
  const riders = [];
  function animals(dt) {
    riders.length = 0;
    const put = (p, s) => {
      const r = (herd[riders.length] ??= { x: 0, z: 0, vx: 0, vz: 0 }); // (the player and any number of friends)
      const v = s.crashed ? 0 : s.v * SCALE; // (signed along the nose; over the ground on the wall clock: the animals and the people on foot live on it)
      r.x = p.x;
      r.z = p.z;
      r.vx = Math.sin(s.yaw) * v;
      r.vz = Math.cos(s.yaw) * v;
      riders.push(r);
    };
    put(bodyOf(rider, sim), sim);
    for (const slot of friends.slots) if (slot.name) put(bodyOf(slot.rider, slot.buddy.sim), slot.buddy.sim);
    for (const e of wildlife.step(dt, riders)) {
      if (state !== 'riding') continue;
      const dx = e.x - camera.position.x;
      const dz = e.z - camera.position.z;
      const far = Math.hypot(dx, dz);
      const m = camera.matrixWorld.elements; // column 0: the camera's right
      sound.animal(e.type, far > 0.5 ? (dx * m[0] + dz * m[2]) / far : 0, far);
    }
    // the trail traffic: a whoop, a bell or a hello, and what was said (never over a friend's line)
    for (const e of traffic.step(dt, riders, state === 'riding')) {
      if (state !== 'riding') continue;
      if (e.type === 'shout') {
        // told off: through chatter.js, so it waits its turn with the friends' lines
        const who = e.agent;
        chatter.event({ type: 'shout', event: e.event, variant: e.variant, text: e.text, label: e.label, from: who, dist: () => Math.hypot(who.x - sim.x, who.z - sim.z), first: e.first });
        continue;
      }
      if (e.first) {
        // the first of its kind this ride: its recording, waiting its turn if someone is talking (chatter.js FIRST_WAIT)
        const who = e.agent;
        chatter.event({ type: 'greet', kind: e.kind, voice: e.voice, mode: e.mode, variant: e.variant, text: e.text, label: e.label, from: who, dist: () => Math.hypot(who.x - sim.x, who.z - sim.z) });
        continue;
      }
      const dx = e.x - camera.position.x;
      const dz = e.z - camera.position.z;
      const far = Math.hypot(dx, dz);
      const m = camera.matrixWorld.elements;
      const pan = far > 0.5 ? (dx * m[0] + dz * m[2]) / far : 0;
      // the leader's line in its recorded voice when there is one and nobody is talking (chatter.greet),
      // else the synthesised stand-in; a bell is always synthesised
      const rec = e.text && far < HEAR_DIST ? chatter.greet(e) : null;
      if (rec && sound.say(rec, pan, clamp(1 - (far - 6) / 40, 0, 1))) hud.say(`${e.label}: \u201c${rec.text}\u201d`, rec.d * 1000 + 1200);
      else {
        sound.passer(e.sound, pan, far, e.closing, e.kind === 'kids');
        if (e.text && performance.now() >= (hud.sayUntil || 0)) hud.say(`${e.label}: \u201c${e.text}\u201d`, 1900);
      }
    }
  }

  /** Bring the streamed world and the HUD up to date with the camera. */
  const debugInfo = () => `${quality.name}${adaptive.rung ? ' -' + adaptive.rung : ''}  ${renderer.domElement.width}x${renderer.domElement.height}  ${(renderer.info.render.triangles / 1e6).toFixed(2)}M tris  ${renderer.info.render.drawCalls ?? renderer.info.render.calls} calls${gpu ? ' ' + kit.backend : ''}${friends.active.length ? '  friends ' + friends.active.length : ''}`; // (friends: how many ride along, for the group-ride trial)
  // A mushroom trip's kit (docs/features/mushroom-trip.md "The look"): the paper trees and giants (forest.js buildAlt),
  // the paper mushrooms, rocks, stumps and logs (groundcover.js buildTripTwins) and the paper sky (env.js tripSky) are
  // built from TRIP_LEAD m of trail before a trip in idle slices (one a frame), their programs compiled off the frame
  // (warmPrograms: as they will be drawn, into the post chain's scene target and the shadow pass), and put in the scene
  // only then; dropped once the trip is TRIP_DROP behind. A sync frame (a boot, Start at, a respawn: behind the loading
  // screen or the fade) builds and compiles it whole at once. The look itself is tripplan.js tripAt: per object by where
  // it stands (cells), and for the sky, the haze and the light by where the camera is (env.tripLook).
  const TRIP_LEAD = 1500;
  const TRIP_DROP = 1900;
  const trip = { build: null, warming: false, warmMs: 0, programs: 0 };
  function tripProtos() {
    const metric = (name) => TREE_METRICS.find((m) => m.name === name);
    const list = [];
    if (forest.tripTurn) TREE_DEFS.forEach((def, i) => list.push(buildPaperPrototype(metric(def.name), i)));
    const look = forest.tripTurn || KIT === 'lowpoly' ? 'paper' : 'vivid'; // (the giants are paper: the look they come with)
    for (const def of TREE_DEFS) list.push(buildPaperPrototype(metric(def.name), 0, giantGeometry(metric(def.name), look), look === 'paper'));
    return list;
  }
  function* tripBuild() {
    const t0 = performance.now();
    const list = tripProtos();
    yield;
    yield* forest.buildAlt(renderer, list);
    if (cover.tripTurn) {
      yield;
      cover.buildTripTwins();
      env.tripSky();
    }
    trip.buildMs = performance.now() - t0;
  }
  // three keys a program by the target it is drawn into (the post chain's HDR scene target: linear, no tone mapping;
  // the screen with ?nopost), and a shadow caster's depth material by the shadow pass's (its own target, no fog, the
  // side the pass gives it): a warm-up that compiles against anything else compiles programs nobody draws with
  const SHADOW_SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
  let warmRT = null;
  /** Compile `objects` (and every caster's depth material among them) as they will be drawn: a promise, or done now if `sync`. */
  function warmPrograms(objects, sync) {
    if (gpu) {
      // (memwins.js drawUnseen: both passes, into the target the game draws into; three's compileAsync leaves the shadow pass out
      // and what the camera does not see. Riding, a thing a frame: turning its material into a shader is JavaScript)
      const seen = (list) => drawUnseen(renderer, scene, camera, list, post ? post.sceneRT : null, sync);
      if (sync) return seen(objects);
      return (async () => {
        for (const o of objects.flatMap((g) => (g.children.length ? g.children : [g]))) {
          await new Promise((next) => requestAnimationFrame(next));
          await seen([o]);
        }
      })();
    }
    const prev = renderer.getRenderTarget();
    const jobs = [];
    const compile = (o, target) => (sync ? renderer.compile(o, camera, target) : jobs.push(renderer.compileAsync(o, camera, target)));
    renderer.setRenderTarget(post ? post.sceneRT : null);
    for (const o of objects) compile(o, scene);
    // the shadow pass: each caster with its depth material, swapped in for the compile (the same object: instancing,
    // its attributes), against the scene with no fog, into a target of its own
    warmRT = warmRT || new THREE.WebGLRenderTarget(1, 1);
    renderer.setRenderTarget(warmRT);
    const fog = scene.fog;
    scene.fog = null;
    for (const root of objects) {
      root.traverse((m) => {
        if (!m.castShadow || !m.customDepthMaterial) return;
        const keep = m.material;
        m.customDepthMaterial.side = SHADOW_SIDE[keep.side];
        m.material = m.customDepthMaterial;
        try {
          compile(m, scene);
        } finally {
          m.material = keep;
        }
      });
    }
    scene.fog = fog;
    renderer.setRenderTarget(prev);
    return Promise.all(jobs);
  }
  /** What the warm-up compiles: the trip set, the twins, the paper sky, the field's mushrooms, spores and coloured ground. */
  function tripWarmables() {
    const list = [forest.altGroup, ...(cover.twins ? cover.buildTripTwins() : []), ...cover.tripMeshes()];
    if (env.tripSkyMesh) list.push(env.tripSkyMesh);
    // the field's coloured ground (terrain.js tripTerrainVariant): its program warmed with the rest, not on the frame its first tile shows
    const ground = gpu ? emptyGround(terrain.tripMaterial, TRIP_TILE) : new THREE.Mesh(new THREE.PlaneGeometry(1, 1), terrain.tripMaterial);
    ground.receiveShadow = true;
    list.push(ground);
    return { list, done: () => ground.geometry.dispose() };
  }
  function tripKit(z, sync) {
    if (TUTORIAL || (gpu && !kit.trip)) return; // (the trip's paper world is not ported yet: src/gpu/trip.js)
    const want = tripZone(z, TRIP_LEAD);
    if (!want) {
      if (!tripZone(z, TRIP_DROP) && (forest.alt || forest.altReady || trip.build)) {
        trip.build = null;
        trip.warming = false;
        forest.dropAlt();
        cover.dropTripTwins();
        env.dropTripSky();
      }
      return;
    }
    if (forest.alt || trip.warming) return;
    if (!forest.altReady && !trip.build) trip.build = tripBuild();
    if (trip.build) {
      if (sync) for (let r = trip.build.next(); !r.done; r = trip.build.next());
      else if (!trip.build.next().done) return;
      trip.build = null;
    }
    const programs = () => (gpu ? renderer.info.memory.programs : renderer.info.programs.length);
    const before = programs();
    const t0 = performance.now();
    const warm = tripWarmables();
    const done = () => {
      trip.warmMs = performance.now() - t0;
      trip.programs = programs() - before;
      trip.warming = false;
      warm.done();
      forest.showAlt();
      cover.showTripTwins();
    };
    if (sync) {
      warmPrograms(warm.list, true);
      done();
    } else {
      trip.warming = true;
      warmPrograms(warm.list, false).then(() => trip.warming && forest.altReady && done());
    }
  }
  // After a lost WebGL context (gl, above; memwins on): three has made a new context and re-uploads every texture and
  // buffer from its CPU copy on first use. What has none is refilled first, in this order: the terrain tiles (their
  // arrays went on upload: built again), the grown trees' arrays (grown again, bit for bit) and the impostor atlas (a
  // render target: baked again), the sign atlas (painted again), the sky's environment map and the Workshop's (render
  // targets), a mushroom trip's set (dropped: built again by the sync frame), and last the characters whose pictures
  // were closed (decoded again from the kept file bytes, or fetched again: riderFile). No frame is drawn until all of
  // it is back (a closed picture cannot be uploaded). A step that fails reloads the page: never a blank screen.
  async function restoreGraphics(phase) {
    if (phase === 'lost') {
      if (state === 'riding') pause();
      hud.toast('Graphics lost: restoring…', 4000);
      if (state === 'paused' || state === 'menu') hud.showMenu(true, 'The device reset the graphics: restoring…'); // (the toast is under the menu)
      return;
    }
    if (gl.restoring) return void (gl.again = true); // (lost and restored again while refilling: run again after)
    gl.restoring = true;
    const lostAt = memwins.lost;
    const t0 = performance.now();
    const ms = (memwins.restoreSteps = {});
    const step = (name, fn) => {
      const t = performance.now();
      const r = fn();
      ms[name] = Math.round(performance.now() - t);
      return r;
    };
    try {
      step('terrain', () => terrain.restore());
      ms.forest = step('trees', () => forest.restore(renderer)); // (the arrays grown again, then the impostor atlas baked)
      step('signs', () => signs.restore());
      step('environment', () => env.bakeEnvironment(renderer));
      if (workshop) step('workshop', () => workshop.restore());
      trip.build = null;
      trip.warming = false;
      cover.dropTripTwins();
      env.dropTripSky();
      // the characters: the worn ones decoded again, one at a time (a second decode of everything just after a memory
      // squeeze would be the worst moment for it); the others with a closed picture are let go (a pick builds them again)
      const worn = [];
      for (const b of Object.values(built)) for (const [name, skin] of [...b.map]) if (skinClosed(skin)) name === b.worn ? worn.push([name, skin]) : b.drop(name);
      const tr = performance.now();
      for (const [name, skin] of worn) await rehydrateSkin(skin, await riderFile(name).p);
      ms.riders = Math.round(performance.now() - tr);
      if (memwins.lost !== lostAt) {
        // lost again while the characters decoded: what was refilled died with that context; the next restore does it all again
        gl.restoring = false;
        if (gl.again) (gl.again = false), restoreGraphics('restored');
        return;
      }
      step('present', () => present(0, true));
    } catch (err) {
      console.error('could not restore the graphics, loading again:', err);
      location.reload();
      return;
    }
    memwins.restores++;
    memwins.restoreMs = Math.round(performance.now() - t0);
    gl.down = gl.restoring = gl.again = false;
    hud.toast('Graphics restored', 2000);
    if (state === 'paused' || state === 'menu') hud.showMenu(true, state === 'paused' ? 'Graphics restored · Resume when ready' : MENU_SUB);
  }
  gl.restore = restoreGraphics;

  // The ring world (docs/features/ringworld.md): only on a ride that picked it at Start at, and only in Original's look
  const ring = new RingWorld(scene, env, A, (meshes) => warmPrograms(meshes, false));
  let worldMs = 0; // (the FPS readout's CPU split: present()'s world updates this frame, timed only while it is on)
  function present(dt, sync = false) {
    const w0 = hud.showFps ? performance.now() : 0;
    tripKit(camera.position.z, sync);
    env.tripLook(forest.alt && cover.tripTurn ? tripAt(camera.position.z) : 0); // (the sky, haze and light: by where the camera is, once the kit is shown)
    terrain.update(camera.position.x, camera.position.z, sync);
    forest.update(camera, sync);
    cover.update(camera, sync);
    water.update(camera, sync);
    structures.update(camera);
    sideWarm(camera.position.z); // (a destination side trail's tables and edges, a step a frame, before it is near: sidetrailplan.js)
    destinations.update(camera, dt);
    greatLakes.update(camera, shared.uTime.value, sim);
    signs.update(camera);
    ruts.update(camera);
    landmarks.update(camera);
    skills.update(camera, sync ? sim : seen, dt); // (a seesaw's plank is where the wheel drawn on it is; a sync frame may follow a respawn, before the next tick)
    findMeshes.update(dt, sim.z, takenFind);
    wildlife.update(camera);
    rescue.update(ambulance, dt); // (before traffic: the medics are drawn with the walkers)
    traffic.update(camera);
    env.update(camera, dt, sync);
    ring.on = ringRide();
    ring.update(camera, dt, sync);
    water.reflect(camera, sync); // (after the boats and the haze)
    if (w0) worldMs += performance.now() - w0;
    if (headlight) {
      // (eased over about a fifth of a second, so a fall or a respawn does not switch it like a lamp; a sync frame snaps)
      if (adaptive.level.shed > 0) headlightShed = true;
      const want = headlightLevel(state, headlightShed ? 1 : 0, sim.crashed || rider.fall.active || respawning);
      headlightOn = sync ? want : headlightOn + (want - headlightOn) * Math.min(1, dt * 10);
      if (Math.abs(headlightOn - want) < 0.01) headlightOn = want;
      aimHeadlight(headlight, sim.travelSign, headlightOn);
    }
    hud.update(sim, dt, debugInfo, state === 'riding' && !TUTORIAL); // (the tutorial's pushback run never sets a TOP or a BEST)
    hud.segment(state === 'riding' && !TUTORIAL ? segments.current() : null);
    hud.health(health);
    hud.points(!TUTORIAL && !section && findsOn() ? stoke.points : null);
  }

  // Speed edge blur (speedblur.js): only while riding and not in a fall; eases in and out. ?speedblur=0 off, 2 doubles it.
  const blurFollow = new BlurFollower();
  const blurScale = params.has('speedblur') ? Math.max(0, +params.get('speedblur') || 0) : 1;
  const blurDbg = { force: null }; // test hook (__tf.blurDbg.force = 0.5): skips the follow
  function render(dt) {
    if (gpu) renderer.updateFrame(dt); // (three draws a shadow map once a frame, and only its own animation loop ends one: two draws in one task, as the tools do, shared the first one's shadows)
    const target = state === 'riding' && !sim.crashed && !rider.fall.active && !respawning ? Math.min(1, speedBlurTarget(sim.v) * blurScale) : 0;
    const blur = blurDbg.force ?? blurFollow.update(target, dt);
    if (post) post.render(dt, clamp((Math.abs(sim.v) - 5) / 6, 0, 1), blur);
    else renderer.render(scene, camera);
  }

  function handleActions() {
    for (const a of input.takeActions()) {
      if (padAct(a)) continue; // a gamepad press, an arrow key, Enter on a ringed button (padAct below)
      if (state === 'workshop') {
        if (a === 'pause') closeWorkshop(); // Esc / P: back (Enter / Space do nothing there)
        continue;
      }
      if (timesOpen) {
        if (a === 'pause' || a === 'start') closeTimes(); // Esc / P / Enter: back (never the ride under it)
        continue;
      }
      if (a === 'start') start();
      else if (a === 'pause') {
        if (state === 'over') freshRide(false);
        else if (state === 'paused') start();
        else pause();
      } else if (a === 'respawn' && state === 'riding') respawn();
      else if (a === 'taunt') doTaunt();
      else if (a === 'stepoff') doStepOff();
      else if (a === 'trick') doTrick();
      else if (a === 'camera') camView(1);
      else if (a === 'units') hud.toggleUnits();
      else if (a === 'fps') showFps(!hud.showFps);
    }
  }

  function update(dt, smooth = false) {
    // knocked out (the ambulance has the ride, before the Ride over screen): look around the fallen rider by mouse drag, touch
    // drag or the right stick (input.js lookAround; the owner: "When you are out of health and laying on the ground, you should be
    // able to rotate the camera around."). Riding, the sticks never move the camera.
    const knocked = state === 'riding' && ambulance.holds;
    input.lookAround = knocked;
    input.poll();
    input.look(dt);
    if (knocked !== document.body.classList.contains('knocked')) document.body.classList.toggle('knocked', knocked); // (index.html #lookHint; the touch buttons hide)
    if (knocked && (input.orbitX || input.orbitY)) document.body.classList.add('looked'); // (the hint fades once they look)
    else if (!knocked) document.body.classList.remove('looked');
    handleActions();
    // the camera's zoom (wheel, D-pad up / down held): riding only, never in the menus or under a tutorial card (camera.js
    // clamps it)
    if (state === 'riding' && !cardOpen) input.zoom += input.padZoom * ZOOM_PAD * dt;
    else input.zoom = 0;
    // game time stands still while paused; everything time-driven uses simDt
    const simDt = state === 'paused' ? 0 : dt;
    if (state === 'riding') {
      if (!ambulance.holds) rideTime += simDt;
      tick(simDt, auto.on ? autopilot() : input, smooth);
      health.step(simDt, !ambulance.holds && !sim.crashed && !rider.fall.active && !respawning && Math.abs(sim.v) > REGEN_MIN_V); // (heals slowly while riding clean)
      // "Take it easy" once the rider is back up after the fall that took health under LOW (held while a subtitle shows)
      if (lowPending && !sim.crashed && !rider.fall.active && !respawning && !ambulance.holds && hud.toast(`Take it easy · ${health.shown}% health`, 2600)) lowPending = false;
      if (respawnTimer > 0) {
        if (rider.settled) respawnTimer = Math.min(respawnTimer, SETTLED_DELAY);
        respawnTimer -= simDt;
        if (respawnTimer <= 0) respawn();
      }
    } else {
      if (state === 'menu') {
        // backdrop: the board idles while the camera drifts around it
        chase.orbit += dt * 0.07;
        chase.orbitHold = 1;
      }
      tick(simDt, autopilot(0), smooth);
    }
    if (TUTORIAL) {
      tutPrompt();
      tutVoice();
    }
    present(simDt, restream); // (a changed view offset culls afresh: the culled sets only watch the camera move and turn)
    restream = false;
    sound.music(musicTarget(state, { tutorial: !!TUTORIAL }), dt); // (menu music: menumusic.js)
    if (state !== 'menu') sound.update(sim, simDt); // (the context may be awake in the menu already: the idling backdrop board stays silent)
    // sound the browser is still holding back (a ride begun by a controller button, no tap yet): ask it
    // again every second (no gesture: it may say no) and say so once per ride; the next tap anywhere wakes it
    if (state === 'riding' && sound.ctx && !sound.running && !sound.paused) {
      const before = soundWait;
      soundWait += dt;
      if (Math.floor(soundWait) > Math.floor(before)) sound.wake();
      if (soundWait > 1 && !soundHinted) {
        soundHinted = true;
        hud.toast('No sound yet: tap the screen once for sound', 4000);
      }
    } else soundWait = 0;
    siren();
  }

  /** The ambulance's siren, heard from where it is (Sound.siren); it dies away as the Ride over screen comes up. */
  function siren() {
    if (!ambulance.shown) return sound.siren(0);
    const dx = ambulance.x - camera.position.x;
    const dz = ambulance.z - camera.position.z;
    const far = Math.hypot(dx, dz);
    const m = camera.matrixWorld.elements; // column 0: the camera's right
    const pan = far > 0.5 ? (dx * m[0] + dz * m[2]) / far : 0;
    sound.siren(ambulance.siren, pan, far, ambulance.v * (ambulance.state === 'arriving' ? 1 : 0), ambulance.state !== 'arriving');
  }

  // --- a controller from the title screen to the end of a ride (docs/features/controller.md; the
  // owner: "Make sure you can use a controller from the opening menu all the way through the game with
  // haptic feedback"). padnav.js decides (which button does what on which screen, where the ring goes),
  // padui.js draws the ring and the hints, rumble.js is what is felt. Riding keeps the sticks as they
  // were (input.js); the menus get a focus ring the D-pad / left stick (or the arrow keys) move.
  /** Which screen a press is for: 'menu' (title or pause), 'workshop', 'over', 'riding', or null (a fade). */
  function navScreen() {
    if (respawning) return null;
    if (timesOpen && (state === 'menu' || state === 'paused')) return 'times';
    if (state === 'menu' || state === 'paused') return 'menu';
    return state === 'workshop' || state === 'over' || state === 'riding' ? state : null;
  }
  const navRoot = (s) => (s === 'menu' ? menuEl : s === 'workshop' ? workshop.el : s === 'over' ? rideOver.el : s === 'times' ? timesPanel.el : null);
  /** Where the ring starts: the step's own pick, else Ride / Next; Ride again; the rail guards' colour. */
  function navPreferred(s) {
    if (s === 'menu') return () => [...menuEl.querySelectorAll('.mbody button.sel'), startBtn, nav.next];
    if (s === 'over') return () => [document.getElementById('roAgain')];
    if (s === 'times') return () => [timesPanel.primary, document.getElementById('tmBack')]; // (a tutorial card: its first button)
    if (s === 'workshop') return () => [...workshop.el.querySelectorAll('#wsRail button.sel'), workshop.el.querySelector('#wsBack')];
    return null;
  }
  function navMove(s, dir) {
    const root = navRoot(s);
    if (!root) return;
    if (s === 'times' && !cardOpen && (dir === 'up' || dir === 'down')) return timesPanel.scroll(dir === 'up' ? -1 : 1); // (the list scrolls; Back is the only button. A tutorial card's buttons stack on a phone held upright: there every direction moves the ring)
    // the volume slider: a click or drag left it focused, so the arrow keys start from it (the ring goes onto it); left /
    // right on it change it (5%, held: repeats), up / down move the ring on and let go of its focus (one path for the keys)
    if (s === 'menu' && document.activeElement === volSlider && padui.focus !== volSlider) {
      padui.showRing(true);
      padui.setFocus(volSlider);
    }
    if (padui.ring && padui.focus === volSlider && (dir === 'left' || dir === 'right') && volSlider.getClientRects().length) {
      const was = volumeNow;
      setVolume(stepVolume(volumeNow, dir === 'right' ? 1 : -1), true);
      if (volumeNow !== was) rumble.play('focus');
      return;
    }
    const was = padui.ring;
    padui.showRing(true);
    if (padui.move(root, dir, navPreferred(s)) || !was) rumble.play('focus');
    if (padui.focus !== volSlider && document.activeElement === volSlider) volSlider.blur();
  }
  let padLost = false; // the menu says the controller went away until it comes back
  /** An action from input.js; true when it was a controller / arrow-key one (handled here). */
  function padAct(a) {
    if (a === 'padfound' || a === 'padlost') {
      padConnected(a === 'padfound');
      return true;
    }
    const s = navScreen();
    let what = null;
    if (a.startsWith('pad:')) {
      sound.unlock(); // (whether a gamepad press counts as a user gesture for audio varies by browser: try every time)
      what = actionFor(s, a.slice(4));
    }
    else if (a.startsWith('key:')) {
      if (s !== 'menu' && s !== 'over' && s !== 'times') return true; // (riding, the held arrows lean and carve; the Workshop takes only Esc / P)
      if (a !== 'key:back') {
        navMove(s, a.slice(4));
        return true;
      }
      what = s === 'menu' ? 'back' : s === 'times' ? 'closeTimes' : 'menu';
    } else if (a === 'start' && padui.ring && (s === 'menu' || s === 'over' || s === 'times')) what = 'activate'; // Enter / Space press the ringed button
    else return false;
    if (what) doNav(s, what);
    return true;
  }
  function doNav(s, what) {
    const root = navRoot(s);
    const tap = () => rumble.play('select');
    switch (what) {
      case 'activate':
        if (!padui.ring) {
          // the first press shows where the ring is; the next one presses
          padui.showRing(true);
          padui.ensure(root, navPreferred(s));
          rumble.play('focus');
        } else if (padui.ensure(root, navPreferred(s)) && padui.activate(root)) tap();
        return;
      case 'back':
        tap();
        if (step > 0) goStep(backStep(step));
        else if (menuPaused) start(); // (step 1 of the pause screen: back to the ride)
        return;
      case 'ride':
        tap();
        if (navFor(step, menuPaused).ride) start();
        else goStep(STEPS.length - 1); // (the Ride step first: a second Start rides)
        return;
      case 'prevStep':
      case 'nextStep':
        goStep(what === 'prevStep' ? backStep(step) : nextStep(step));
        rumble.play('focus');
        return;
      case 'workshop':
        tap();
        openWorkshop();
        return;
      case 'close':
        tap();
        closeWorkshop();
        return;
      case 'closeTimes':
        tap();
        closeTimes();
        return;
      case 'menu':
      case 'again':
        if (!rideOver.open) return;
        tap();
        freshRide(what === 'again');
        return;
      case 'pause':
        pause();
        return;
      case 'respawn':
        respawn();
        return;
      case 'taunt':
        doTaunt();
        return;
      case 'stepoff':
        doStepOff();
        return;
      case 'trick':
        doTrick();
        return;
      case 'camnear':
      case 'camfar':
        camStep(what === 'camfar' ? 1 : -1);
        return;
      case 'camview':
      case 'camprev':
        camView(what === 'camview' ? 1 : -1);
        return;
    }
  }
  /** A controller came or went. Gone while riding: pause, and say so on the pause screen. */
  function padConnected(on) {
    hintKey = ''; // (the hints follow next frame)
    const s = navScreen();
    if (on && s && s !== 'riding') {
      // the press that woke the pad is not taken: show the ring at once, so the next A presses something
      padui.showRing(true);
      padui.ensure(navRoot(s), navPreferred(s));
    }
    if (on) {
      if (state === 'riding') hud.toast('Controller connected', 1600);
      if (padLost && (state === 'menu' || state === 'paused')) hud.showMenu(true, state === 'paused' ? 'Paused — tap Resume (or press P) to continue.' : MENU_SUB);
      padLost = false;
      return;
    }
    rumble.stop();
    if (state === 'riding') pause();
    if (!cardOpen && (state === 'menu' || state === 'paused')) {
      padLost = true;
      hud.showMenu(true, 'Controller disconnected. Press a button on it to carry on, or tap Resume.');
    }
  }
  let hintKey = '';
  const navRepeat = new Repeat();
  /** Every frame, every state: the ring follows the D-pad / left stick, the Workshop's look and zoom, and the rumble. */
  function padFrame(dt) {
    const unfocused = !input.pad && !document.hasFocus();
    const key = `${!!input.pad} ${input.padFamily} ${menuPaused} ${unfocused}`;
    if (key !== hintKey) {
      hintKey = key;
      padui.hints(input.padFamily, !!input.pad, { paused: menuPaused, unfocused });
    }
    const s = navScreen();
    const menus = s && s !== 'riding';
    const dir = navRepeat.update(menus && input.pad ? input.padDir : null, dt);
    if (dir) navMove(s, dir);
    else if (menus && padui.ring) padui.ensure(navRoot(s), navPreferred(s)); // (a step change hid the ringed button)
    if (s === 'workshop' && input.pad) {
      // the right stick looks round the board as a drag does, the triggers zoom (RT in): the Workshop only, never the ride's camera
      const { rx, ry, lt, rt } = input.padSticks;
      if (rx || ry) {
        workshop.idle = false;
        workshop.orbit(workshop.yaw - rx * dt * 1.8, workshop.pitch + ry * dt * 1.2);
      }
      if (lt || rt) {
        workshop.idle = false;
        workshop.setZoom(workshop.zoom * Math.exp((lt - rt) * dt * 1.4));
      }
    }
    feel();
  }
  // What the ride feels like (rumble.js): the board's buzz from 25 mph, its one beep at 22, the preload
  // charging, a speed wobble at its own rate, the ambulance coming; one-shots come from sim's callbacks.
  let beepWas = false;
  let feltSpeed = 0; // |v| at the end of the last frame (a knock is felt by the speed it cost)
  function feel() {
    rumble.pad = input.pad;
    const live = state === 'riding' && !sim.crashed && !respawning;
    sound.pushbackWarning = boardTune.pushbackWarning; // (Off: no buzz sound, no rumble; the HUD text stays)
    rumble.set('buzz', live && boardTune.pushbackWarning ? sim.haptic : 0);
    rumble.set('wobble', live ? sim.speedWobble : 0, (sim.swT * SW_HZ) / SCALE);
    rumble.set('scrape', live && sim.grounded ? sim.tailScrape : 0, (sim.tailT * SW_HZ) / SCALE); // (the tail on the dirt: physics.js "Tail drag")
    rumble.set('preload', live && sim.grounded && input.jump ? sim.preload : 0);
    if (live && sim.beep && !beepWas) rumble.play('beep');
    beepWas = live && sim.beep;
    const near = ambulance.state === 'arriving' ? clamp(1 - Math.hypot(ambulance.x - sim.x, ambulance.z - sim.z) / 150, 0.2, 1) : 0;
    rumble.set('siren', state === 'riding' ? near : 0);
    rumble.update();
    feltSpeed = Math.abs(sim.v);
  }
  addEventListener('blur', () => { rumble.stop(); hintKey = ''; });
  addEventListener('focus', () => { hintKey = ''; });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) rumble.stop();
  });

  const timer = new THREE.Timer();
  let frames = 0;
  const maxFrames = +(params.get('frames') || 0); // test hook: stop the loop after N frames
  function frame(time) {
    hud.fpsMeter.frame(time); // (the readout counts raw rAF timestamps, not the clamped dt below)
    const prof = hud.showFps; // (the CPU split: performance.now() only while the readout is on)
    const c0 = prof ? performance.now() : 0;
    worldMs = 0;
    timer.update(time);
    const dt = Math.min(0.1, timer.getDelta());
    if (gl.down) {
      // a lost context, or one not refilled yet (restoreGraphics): the ride is paused, nothing streams, compiles or draws
      requestAnimationFrame(frame);
      return;
    }
    if (state === 'workshop') {
      input.poll();
      handleActions(); // Esc / P / gamepad B or Start: back
      workshop.update(dt);
    } else {
      // the title screen's view offset: set before the world streams, which re-culls for it at once
      const [lx, ly] = menuView();
      if (lx !== viewLift.x || ly !== viewLift.y) {
        liftView(lx, ly);
        restream = true;
      }
      update(dt, SMOOTH);
    }
    padFrame(dt);
    const c1 = prof ? performance.now() : 0;
    // (before the draw: a resolution step resizes the canvas, which would clear a picture already drawn - one black frame)
    if (!maxFrames && state === 'riding' && adaptive.update(dt)) applyLevel();
    renderer.info.reset(); // autoReset is off so the readout counts the whole frame, not just the last post pass
    if (gl.down) {
      // (a lost context, or one not refilled yet: restoreGraphics draws nothing until it is)
    } else if (state === 'workshop') workshop.render();
    else render(dt);
    if (prof) hud.cpuMeter.frame(time, worldMs, c1 - c0 - worldMs, performance.now() - c1);
    if (!maxFrames && state === 'riding') {
      // still slow with nothing left to shed: say so once (adapt.js LowFps; ?lowfps=1 shows it at once)
      const hurt = sim.crashed || rider.fall.active || respawning || cardOpen;
      if (hurt) lowFps.reset();
      else if (lowPreview > 0 && (lowPreview -= dt) <= 0) {
        lowPreview = 0;
        showLowFps();
      } else if (lowFps.update(dt, adaptive.rung >= adaptive.rungs.length - 1, adaptive.ignore > 0)) showLowFps();
    }
    frames++;
    if (frames === 2) {
      hud.doneLoading();
      hud.showMenu(state === 'menu', resume ? 'The device reset the graphics. Tap Let\'s ride to go on from where you were.' : undefined);
    }
    const done = maxFrames && frames >= maxFrames;
    if (!maxFrames || done) window.__ready = true;
    if (!done) requestAnimationFrame(frame);
  }

  // test / debug hooks (see tools/shot.cjs)
  window.__tf = {
    stoke, odometer: () => odometer, findMeshes, unlocks: () => unlocks, // (stoke.js, world/finds.js: points, odometer, finds)
    section, ownerHill, sim, board, rider, friends, pileup, chase, camera, sound, chatter, hud, forest, cover, water, signs, ruts, landmarks, skills, greatLakes, destinations, renderer, auto, input, adaptive, applyLevel, blurDbg, lookDbg, post, headlight,
    /** what is drawing: 'webgpu', 'fallback' (its WebGL 2 backend) or 'classic' (the WebGL renderer) */
    backend: gpu ? kit.backend : 'classic',
    /** the art style this page was loaded in (styles.js) */
    style: STYLE_NAME,
    /** the mushroom trip's kit (tripKit): built, warming, buildMs, warmMs, programs compiled by its warm-up */
    trip: () => ({ ...trip, build: !!trip.build, built: !!forest.altReady, shown: !!forest.alt, twins: cover.twins ? cover.twins.layers.length : 0, look: env.tripShare }),
    /** voice lines decoded on demand (audio.js voiceStats): resident PCM bytes, peak, decode and lateness times */
    voices: () => sound.voiceStats(),
    /** game feel (docs/features/controls.md "Game feel: buffer, coyote, hit stop"): the windows in use, and the hit stop left */
    gameFeel: () => ({ buffer: sim.jumpBuffer, coyote: sim.coyote, hitStop: hitStopLen, holding: hitStop }),
    /** press the taunt (LB / L1, G): docs/features/taunt.md */
    taunt: () => doTaunt(),
    /** press the step-off button (X / Square, key X): docs/features/step-off.md; rider.offForce (0..1) poses it without waiting */
    stepOff: () => doStepOff(),
    /** draw one frame from a free camera at `from` looking at `to` ([x, y, z] each) */
    view(from, to) {
      liftView(0, 0); // (the title screen's offset is for the menu backdrop only)
      camera.position.fromArray(from);
      camera.lookAt(to[0], to[1], to[2]);
      camera.updateMatrixWorld();
      present(0, true);
      render(0);
    },
    /** say a line now: `who` is 'player' or a friend slot; plays if loaded, shows its subtitle; returns the line */
    say(who, event, variant = 0) {
      const character = who === 'player' ? riderChoice : friends.slots[who].name;
      const v = sound.voiceIndex && sound.voiceIndex[character];
      const l = v && v.lines[event] && v.lines[event][variant];
      if (!l) return null;
      const line = { character, event, variant, who, t: l.t, d: l.d, text: ['ouch', 'hup', 'whoo'].includes(event) ? '' : l.text };
      speak(line);
      return line;
    },
    /** advance the game `seconds` without drawing, then (unless opts.render === false) draw one frame */
    run(seconds, opts = {}) {
      const step = 1 / 60;
      for (let t = 0; t < seconds; t += step) {
        const inp = opts.input || autopilot(opts.speed ?? 6.2);
        if (opts.thr != null) inp.thr = opts.thr;
        if (opts.jump != null) inp.jump = typeof opts.jump === 'function' ? !!opts.jump(sim, t) : !!opts.jump;
        tick(step, inp);
      }
      if (opts.render !== false) {
        present(step, true);
        render(step);
      }
      return { x: sim.x, y: sim.y, z: sim.z, v: sim.v, crashed: sim.crashed, cause: sim.crashCause, onTrail: sim.onTrail, air: sim.airTime };
    },
    /**
     * n frames of the loop's own update (the input polled: drags, a pad, the knockout's look-around), then draw one.
     * `smooth`: between the last two physics steps, as the game draws (rider/drawview.js); else where the sim now is
     */
    loop(n = 1, dt = 1 / 60, smooth = false) {
      for (let i = 0; i < n; i++) update(dt, smooth);
      render(dt);
      return state;
    },
  };

  // the title screen's steps for screenshots: go(1..4 or a name, as ?step=), then draw a frame
  window.__tf.menu = {
    go(i) {
      goStep(typeof i === 'number' ? i - 1 : STEPS.indexOf(i));
      liftView(...menuView()); // (the loop may be stopped: frame() would do this ...)
      present(0, true); // (... and cull for it)
      return STEPS[step];
    },
    get step() {
      return STEPS[step];
    },
    pause: () => pause(),
    start: () => start(), // (Ride / Resume: does nothing while a character is on its way)
    get state() {
      return state;
    },
  };
  // the ambulance for screenshots and tests: send(mph) starts a ride if need be, empties the health meter and nosedives at that
  // speed (a nosedive alone no longer sends it: health.js); then __tf.run(seconds) plays it out (the Ride over screen comes when it is over); again() / menu() as the buttons
  window.__tf.ambulance = {
    amb: ambulance,
    rescue,
    send(mph = 31) {
      if (state !== 'riding') start();
      sim.v = (mph / 2.23694) * sim.travelSign;
      health.enabled = true;
      health.value = 1; // (the nosedive's damage takes the last point: reason 'health', "Out of health after a nosedive")
      sim.crash('nosedive');
      return ambulance.state;
    },
    again: () => freshRide(true),
    menu: () => freshRide(false),
    get state() {
      return state;
    },
  };
  // health for screenshots and tests: .value, damage(cause, mph) costs a fall's damage without a fall (the meter pulses, the
  // number floats; a knockout sends the ambulance), reset(), set(v); ?health=off turns damage off
  window.__tf.health = {
    h: health,
    get value() {
      return health.value;
    },
    damage(cause = 'rock', mph = 15, impact = 0) {
      if (state !== 'riding') start();
      const v = (mph / 2.23694) * sim.travelSign;
      if (damageFor(cause, v, { impact }) >= health.value && !sim.crashed) {
        // a knockout: a real fall at that speed (onCrash takes the damage and sends the ambulance)
        lastImpact = impact;
        sim.v = v;
        sim.crash(cause);
        present(0, true);
        return { damage: health.lastDamage, out: health.out };
      }
      const hit = health.fall(cause, v, { impact });
      hud.hurt(hit.damage);
      if (sim.onDamage && hit.damage > 0) sim.onDamage(hit.damage, cause, health.value);
      present(0, true);
      return hit;
    },
    set(v) {
      health.value = v;
      present(0, true);
    },
    reset() {
      health.reset();
      present(0, true);
    },
  };
  // the controller for headless drives (?frames=N stops the loop, so nothing polls a faked
  // navigator.getGamepads): step() is one frame of the controller's work; reach() which buttons the
  // four directions cannot get to from the first on this screen (each should be none)
  window.__tf.pad = {
    input,
    rumble,
    padui,
    step(dt = 1 / 60) {
      input.poll();
      handleActions();
      padFrame(dt);
      const f = padui.focus;
      return { state, step: STEPS[step], ring: padui.ring, focus: f ? f.id || f.dataset.r || f.dataset.f || f.dataset.v || f.textContent.trim() : null };
    },
    reach() {
      const s = navScreen();
      return s && s !== 'riding' ? padui.unreachable(navRoot(s)) : null;
    },
  };
  // segment timing for tests and screenshots: .timer (SegmentTimer: .records, .runs, .current(), .table()), open() / close() the Times screen (open('controls'): the Controls screen)
  window.__tf.segments = {
    timer: segments,
    get current() {
      return segments.current();
    },
    open: (what) => openTimes(what),
    close: () => closeTimes(),
  };
  // the tutorial for headless drives (?tutorial=1): .tut (tutorial.js: .beat), m() metres into the lesson, card (the one showing),
  // pick(id) a card's button, skip(); run(seconds, input) rides as update() would (tick, the fall's reset timer), stopping at a card or a fade
  window.__tf.tutorial = {
    tut,
    on: TUTORIAL,
    m: () => tutM(),
    get card() {
      return cardOpen;
    },
    get state() {
      return state;
    },
    pick: (id) => pickCard(id),
    skip: () => document.getElementById('tutSkip').click(),
    /** Straight to the playground (as after the debrief: behind the fade, at its start), for screenshots and drives. */
    play() {
      if (cardOpen) pickCard(tutorialCard(cardOpen).buttons[0].id === 'redwood' ? 'keep' : 'resume');
      tut.skip(tutFeed());
      while (tut.beat !== 'play' && tut.beat !== 'finish') tut.skip(tutFeed());
      tut.wants.length = 0;
      if (tut.beat === 'finish') tut.keepPlaying();
      tutJump('play');
    },
    help, // step 1's hand-hold: phase ('hold' | 'turn' | 'free'), w, Michelle's spot
    /** The spoken lines (tutVoice): what the lesson shows now, the key still waiting to be said, the keys said this beat. */
    voice: () => ({ key: tutVoiceKey, pending: tutPending, said: [...tutSaid], stats: sound.voiceStats() }),
    voiceStep: () => tutVoice(), // (one frame's worth, for a drive with the render loop stopped: ?frames=)
    /** Step 1's hands: m between Pixie's left and Michelle's right, and Pixie's right and Michelle's left (world); null without her. */
    hands() {
      const her = friends.slots.find((sl) => sl.name === tutorialFriends()[0])?.rider;
      if (!her) return null;
      const at = (r, n) => r.j[n].clone().applyMatrix4(r.root.matrix);
      rider.root.updateMatrix();
      her.root.updateMatrix();
      return { w: rider.hold.w, phase: help.phase, LR: at(rider, 'haL').distanceTo(at(her, 'haR')), RL: at(rider, 'haR').distanceTo(at(her, 'haL')), apart: Math.hypot(sim.x - her.root.position.x, sim.z - her.root.position.z) };
    },
    run(seconds, inp = {}) {
      const step = 1 / 60;
      for (let t = 0; t < seconds; t += step) {
        if (state !== 'riding' || respawning) break;
        const i = typeof inp === 'function' ? inp(sim, t) : inp;
        tick(step, { thr: 0, steer: 0, jump: false, kick: 0, ...i });
        if (respawnTimer > 0) {
          if (rider.settled) respawnTimer = Math.min(respawnTimer, SETTLED_DELAY);
          respawnTimer -= step;
          if (respawnTimer <= 0) respawn();
        }
      }
      tutPrompt();
      present(step, true);
      render(step);
      return { beat: tut.beat, m: Math.round(tutM() * 10) / 10, mph: Math.round(Math.abs(sim.v) * 22.37) / 10, state, card: cardOpen, crashed: sim.crashed, haptic: sim.haptic, respawning };
    },
  };
  window.__tf.passersby = traffic; // .passersby (the logic: agents, encounters), .force(kind, mode, dist), .clear(), .stats
  // the Workshop for screenshots: each call draws one frame, so it works with the loop stopped (?frames=N)
  window.__tf.workshop = {
    ws: workshop,
    open() {
      openWorkshop(true);
      workshop.render();
      return workshop.rest; // { angle, touches, gap }: the resting pose found
    },
    close: () => closeWorkshop(),
    setRail(v) {
      workshop.pick({ ...boardStyle, rail: v });
      workshop.render();
      return boardStyle;
    },
    setBumper(v) {
      workshop.pick({ ...boardStyle, bumper: v });
      workshop.render();
      return boardStyle;
    },
    orbit(yaw, pitch, zoom) {
      workshop.idle = false;
      workshop.orbit(yaw, pitch);
      if (zoom !== undefined) workshop.setZoom(zoom);
      workshop.render();
    },
    get style() {
      return boardStyle;
    },
    get state() {
      return state;
    },
  };
  // the pop-in meter (tools/popmeter.cjs) runs present()'s steps one at a time and draws between them
  Object.assign(window.__tf, { env, ring, terrain, structures, traffic, draw: (dt = 0) => render(dt) });
  window.__tf.wildlife = wildlife; // .fauna (who is where), .spawn(species, sim, ahead, off, opts), .clear(all), .stats
  window.__tf.warm = { steps: () => (warm.left ||= warmSteps()), get done() { return !warm.on; }, now() { const left = [...(warm.left || warmSteps())]; warm.on = false; return Promise.all(left); } }; // (the new renderer's warm-up: all that is left of it, at once)
  window.__tf.riders = { built, picks, files: riderFiles }; // rider loading (riderload.js): built characters per body, current picks, fetched files
  // memory wins (memwins.js): .state (on, bytes freed so far, lost / restores), .gl (down, restoring), .restore(phase) as the
  // context events call it, .regrowCheck() grows the trees again and throws unless every array still held is equal
  // (run with ?memwins=0), .held() the CPU bytes the three kinds hold now (open character bitmaps, the sign canvas, tree arrays)
  window.__tf.memwins = {
    state: memwins,
    gl,
    restore: restoreGraphics,
    regrowCheck: () => regrowTreeArrays(protos, true),
    held: () => {
      let bitmaps = 0, trees = 0;
      const seen = new Set();
      for (const b of Object.values(built)) for (const skin of b.map.values()) skin?.object?.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of [].concat(o.material)) for (const v of Object.values(m)) {
          const img = v && v.isTexture ? v.source.data : null;
          if (img && typeof img.close === 'function' && !seen.has(img)) (seen.add(img), (bitmaps += img.width * img.height * 4));
        }
      });
      for (const p of protos) for (const g of new Set([...p.bark, ...p.leaves, p.shadowBark, p.shadowLeaves])) for (const a of [...Object.values(g.attributes), g.index]) if (a && a.array && !seen.has(a.array)) (seen.add(a.array), (trees += a.array.byteLength));
      const cv = signs.atlas.image;
      return { bitmaps, signCanvas: cv.width * cv.height * 4, trees };
    },
  };
  Object.assign(window.__tf, { course, placeAt, time: TIME_NAME }); // (the game's own land.js: a script that imports the module afresh may get a copy still on the endless course)

  if (params.has('play') || TUTORIAL || AUTORIDE) start(); // (the tutorial starts riding: no title screen first; its Ride the trail too)
  tripKit(sim.z, true); // (a boot within a mushroom trip's lead: its kit built and warmed behind the loading screen, never popped in view)
  hud.progress(1, 'Ready');
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error(err);
  // a failed <img> rejects with a bare error event: name the file instead of "[object Event]"
  const src = err && err.target && err.target.src;
  hud.loadFailed(src ? 'could not download ' + fileName(src) : err && err.message ? err.message : String(err));
});
