import * as THREE from 'three';
import { pickQuality, renderRatio, saveQuality } from './quality.js';
import { redwoodInput, REDWOOD_CHOICES, REDWOOD_STOP } from './controls.js';
import { Environment, installShaderPatches, shared } from './world/env.js';
import { Terrain, makeTerrainMaterial, GROUND_LAYERS } from './world/terrain.js';
import { trailAhead, trailDX, trailX, nearestTrail, placeAt, setCourse, PLACE_PERIOD } from './world/land.js';
import { pickCourse } from './course.js';
import { TIME, TIME_NAME, saveTime } from './timeofday.js';
import { buildPrototypes, texturesReady } from './world/trees.js';
import { downloads, fileName } from './downloads.js';
import { Water } from './world/water.js';
import { Structures } from './world/structures.js';
import { GreatLakes } from './world/greatlake.js';
import { Signs } from './world/signs.js';
import { Ruts } from './world/ruts.js';
import { Landmarks } from './world/landmarks.js';
import { Skills } from './world/skills.js';
import { Wildlife } from './world/wildlife.js';
import { Traffic } from './world/traffic.js';
import { Adaptive, makeLadder } from './adapt.js';
import { Forest } from './world/forest.js';
import { GroundCover, loadProps } from './world/groundcover.js';
import { valleyCardsOn } from './world/meadowcards.js';
import { aimOffset, BoardSim, laneOffset, steerToward, trailAim, trailSpeed, SW_HZ } from './rider/physics.js';
import { makeBoard, poseBoard, setBoardColors } from './rider/board.js';
import { GUARD_COLORS, GUARD_FALLBACK, STYLE_KEY, bumperColor, parseStyle, railColor, serialiseStyle } from './boardstyle.js';
import { Workshop } from './workshop.js';
import { GOOFY, Rider } from './rider/rider.js';
import { disposeSkin, fetchSkinFile, parseSkin } from './rider/skin.js';
import { BUILT_IN, Built, Picks, prefetchAllowed, prefetchOrder } from './riderload.js';
import { Friends } from './rider/friends.js';
import { Taunt } from './rider/buddy.js';
import { PileUp } from './pileup.js';
import { Dust } from './rider/dust.js';
import { ChaseCamera } from './camera.js';
import { Input } from './input.js';
import { Rumble, fallFeel, rutScale } from './rumble.js';
import { PadUI } from './padui.js';
import { Repeat, actionFor, stepSpeed } from './padnav.js';
import { Hud } from './hud.js';
import { Post } from './post.js';
import { speedBlurTarget, BlurFollower } from './speedblur.js';
import { Sound } from './audio.js';
import { Chatter, HEAR_DIST, rideVoices } from './chatter.js';
import { clamp, damp, wrapAngle } from './util.js';
import { registerServiceWorker } from './offline.js';
import { Ambulance, rideOverLine, rideStats } from './ambulance.js';
import { FALL_NAME, Health, REGEN_MIN_V, damageFor } from './health.js';
import { Rescue } from './world/rescue.js';
import { RideOver } from './rideover.js';
import { SegmentTimer, finishText } from './segments.js';
import { TimesPanel } from './times.js';
import { formatStart, nextOccurrence, parseStart, startFor, startLabel as checkpointLabel, stepKind } from './checkpoints.js';
import { STEPS, nextStep, backStep, firstStep, toggleFriend, friendsText, startLabel, navFor, cycle } from './menuflow.js';

const params = new URLSearchParams(location.search);
const quality = pickQuality(params, { touch: navigator.maxTouchPoints > 0 }); // (an iPad says it is a Mac; its touch points give it away)
// More of the ferns and grass stand right beside the tread (the owner, of the trial: "That is better"; docs/features/speed-feel.md).
// On by default; ?speedfx=0 turns it off for comparing (a page global __TF_SPEEDFX === 0 too; any other value leaves it on).
quality.vergeBias = params.get('speedfx') === '0' || globalThis.__TF_SPEEDFX === 0 ? 0 : 0.45;
// The forest thinned away from the trail (forest.js THIN_CURVES; docs/features/graphics-pass.md). ?thin=0 turns it off, ?thin=1 the first pass's curve, for comparing.
quality.thin = params.has('thin') ? +params.get('thin') : undefined;
// Crowded trees thinned and fewer branches over the trail (forest.js CROWD, OVERHANG): ?crowd=0 / ?overhang=0 turn each off (?crowd=0.55 another spacing; the default is 0.7).
quality.crowd = params.has('crowd') ? +params.get('crowd') : undefined;
quality.overhang = params.has('overhang') ? +params.get('overhang') : undefined;
if (/^[\d.]+,[\d.]+,[\d.]+$/.test(params.get('ohtune') || '')) quality.overhangTune = Object.fromEntries(['h', 'spread', 'edge'].map((k, i) => [k, +params.get('ohtune').split(',')[i]])); // (?ohtune=4.5,0.8,0: OVERHANG's h, spread, edge)
// Half the grass objects away from the trail (groundcover.js GRASS_THIN, the preset's grassKeep). ?grass=1 the old amount, ?grass=0.6 another share.
if (params.has('grass') && +params.get('grass') > 0) quality.grassKeep = Math.min(1, +params.get('grass'));
if (/^[\d.]+,[\d.]+$/.test(params.get('grassthin') || '')) quality.grassThin = params.get('grassthin').split(',').map(Number); // (?grassthin=2.2,7: the ramp, m from the dirt)
if (/^[\d.]+,[\d.]+$/.test(params.get('grassgrow') || '')) quality.grassGrow = params.get('grassgrow').split(',').map(Number); // (?grassgrow=0.4,0.15: how the kept ones grow)
const course = pickCourse(params); // always the endless trail (the owner removed the pick; course.js)
setCourse(course); // before anything samples the world
const hud = new Hud();
document.getElementById('build').textContent = 'build ' + __BUILD__;
// keeps files on the device between visits (public/sw.js); never awaited, silent if refused
const swSeen = registerServiceWorker(params);
// first visit downloads ~22 MB: show that files are arriving, so a slow connection does not look stuck
downloads.onChange = (d) => {
  hud.loadDetail(d.idle ? '' : `${d.loaded} / ${d.total} files`);
  if (d.idle) swSeen();
};
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

const FIXED_STEP = 1 / 120; // physics step (s)
const MAX_DOWN_TIME = 6; // longest wait after a wipe-out before resetting (s)
const SETTLED_DELAY = 0.9; // ...shortened to this once the rider has come to rest
const FADE_MS = 380; // must outlast the #fade CSS transition (0.35 s)
const DEFAULT_RIDER = 'rootbeer';
const RIDER_KEY = 'tf-rider-pick';
const FRIENDS_KEY = 'tf-friends';
const START_KEY = 'tf-start'; // (sessionStorage only, across a reload: a checkpoint is never the default next visit)
const RODE_KEY = 'tf-rode'; // set once a ride has started: the title screen then opens on its last step
const FRIENDS_LIFT = 0.45; // m the camera rides higher with friends along: they are seen over the rider, not hidden behind
const RIDER_NAMES = { howlau: 'HowLau' }; // display names that are not the id with a capital first letter
const FRIEND_ORDER = ['howlau', 'gent', 'trooper', 'rootbeer', 'michelle', 'bolt', 'ranger', 'pixie']; // who comes along unless the player says otherwise (the owner: "friends should default to Howlau and Gent")

async function boot() {
  // Shader patches must be installed before any material compiles.
  installShaderPatches(quality);

  const canvas = document.getElementById('view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.info.autoReset = false; // reset once per frame in frame()
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = TIME.exposure; // 1 by day (timeofday.js)

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.12, 1600);
  const env = new Environment(scene, renderer, quality);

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
      const wanted = new Set(['player', 'friend0', 'friend1'].map((b) => picks.waiting(b)));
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
    f.p = fetchSkinFile(`${import.meta.env.BASE_URL}assets/rider/${name}.glb${import.meta.env.VITE_GLB_SUFFIX || ''}`, { signal: ctrl.signal, priority: low ? 'low' : 'auto' })
      .then((buf) => (slow ? new Promise((r) => setTimeout(() => r(buf), slow)) : buf))
      .finally(() => (f.done = true));
    f.p.catch(() => riderFiles.get(name) === f && riderFiles.delete(name));
    riderFiles.set(name, f);
    return f;
  }
  const picks = new Picks(); // the current pick of each body: the last pick wins, and the Ride button waits for those only
  const built = { player: new Built(3, disposeSkin), friend0: new Built(2, disposeSkin), friend1: new Built(2, disposeSkin) };
  const building = new Map(); // body:name -> Promise<Skin>
  /** The character `name` for `body`, built from its file; null when `ticket` was overtaken before it arrived. */
  async function skinFor(body, name, ticket) {
    if (built[body].has(name)) return built[body].get(name);
    await riderFile(name).p;
    if (!picks.current(ticket)) return null; // keep the bytes, skip the build
    const key = body + ':' + name;
    if (!building.has(key)) {
      const p = riderFile(name)
        .p.then(parseSkin)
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
  // (picks are bound by their data attribute only: the arrows, the Solo chip, FPS and Full screen share their containers)
  const loader = new THREE.TextureLoader();
  const A = import.meta.env.BASE_URL + 'assets/';
  const grassCardTexture = loader.loadAsync(A + 'grass_card.webp');
  const G = A + (quality.ground === 'lite' ? 'ground/lite/' : 'ground/');
  const groundTextures = Promise.all(
    GROUND_LAYERS.map(async ({ name }) => {
      const [col, nrm] = await Promise.all([loader.loadAsync(`${G}${name}_col.webp`), loader.loadAsync(`${G}${name}_nrm.webp`)]);
      return [name, { col, nrm }];
    }),
  ).then(Object.fromEntries);

  hud.progress(0.05, 'Growing the forest');
  await nextFrame();
  const protos = await buildPrototypes(async (f) => {
    hud.progress(0.05 + f * 0.5);
    await nextFrame();
  });
  hud.progress(0.56, 'Downloading tree textures');
  // With a multisampled scene target, alpha-to-coverage turns the hard cut-out edge of
  // every leaf card into a properly antialiased one (three applies it to alphaTest
  // materials on MSAA render targets too, not only on the canvas).
  if (quality.msaa > 0) for (const p of protos) p.leafMat.alphaToCoverage = p.leafMat0.alphaToCoverage = true;
  await texturesReady(protos);
  const forest = new Forest(scene, renderer, protos, quality);

  hud.progress(0.62, 'Laying the trail');
  await nextFrame();
  const terrain = new Terrain(scene, makeTerrainMaterial(await groundTextures, renderer, quality));
  // (the Sidewinder ride starts at its trailhead: the first place is the downhill itself)
  const homeS = course === 'sidewinder' ? placeAt(1).head : 0;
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
  let startS = +(params.get('z') || homeS);
  if (startPick.kind !== 'start' && !params.get('z')) {
    const st = startFor(startPick.kind, startPick.n, homeS);
    if (st) startS = st.s;
    else startPick = { kind: 'start', n: 0 };
  }
  terrain.update(trailX(startS), startS, true);

  hud.progress(0.85, 'Scattering ferns and stones');
  await nextFrame();
  // (the roots across the tread wear the oaks' bark: already downloaded, see groundcover.js rootGeometry)
  const cover = new GroundCover(scene, { grassCard: await grassCardTexture, bark: protos.find((p) => p.name === 'oakA')?.barkMat }, quality);
  const water = new Water(scene, quality);
  const structures = new Structures(scene);
  const greatLakes = new GreatLakes(scene, structures.material); // the great lakes' water, boats, dock and birds
  const signs = new Signs(scene); // warning signs before the sharp bends (land.js trailSigns)
  const ruts = new Ruts(scene, terrain.material); // a long steep's ruts, a fine strip over the tread (land.js "Long steeps")
  // deer, a bear, squirrels...: who is where is world/fauna.js; nothing to download, not colliders
  const wildlife = new Wildlife(scene, forest, quality);
  // hikers, bikers, kids on bikes and other onewheelers on the trail: world/passersby.js decides, not colliders
  const traffic = new Traffic(scene, forest);
  // an emptied health meter: the ambulance and the end of the ride (ambulance.js; drawn by world/rescue.js, built only when needed)
  const ambulance = new Ambulance();
  // --- health (health.js, docs/features/health.md): falls cost health by speed and cause; at 0 the ambulance comes
  const health = new Health();
  if (params.get('health') === 'off') health.enabled = false; // (for comparing: falls cost nothing)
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
  let tauntToast = null; // the taunt's toast, waiting while a subtitle shows (doTaunt)
  let segToast = null; // a finished segment's line, waiting while a subtitle shows: { text, left (s) }
  /** Riding (tick): the timer one step on; a finished segment's line toasted (retried a few seconds past a subtitle). */
  function stepSegments(dt) {
    if (ambulance.holds) return segments.voidAll(); // (the ambulance has the ride: no run counts)
    for (const ev of segments.step(dt, trailS(), sim.distance)) {
      const text = finishText(ev);
      if (text) segToast = { text, left: 4 };
    }
    if (segToast && (hud.toast(segToast.text, 2600) || (segToast.left -= dt) <= 0)) segToast = null;
    if (tauntToast && (hud.toast(tauntToast.text, 1800) || (tauntToast.left -= dt) <= 0)) tauntToast = null; // (the taunt's, the same way)
  }
  const rescue = new Rescue(scene, traffic);
  // The scanned props are a nicety: they start downloading only now, so they do not
  // compete with the textures above, and the ride never waits for them or fails with them.
  const propsDone = loadProps(A + 'props/', loader)
    .then((p) => cover.addProps(p))
    .catch((err) => console.warn('scanned props unavailable:', err));
  // The Valley meadow plants baked into flower cards (meadowcards.js; off with ?cards=old): after the
  // props, never waited for; the procedural daisies show until they are in.
  const cardsDone = (valleyCardsOn(params) ? propsDone.then(() => Promise.all([loader.loadAsync(A + 'valley_cards.webp'), fetch(A + 'valley_cards.json').then((r) => r.json())])) : Promise.resolve(null))
    .then((c) => c && cover.addMeadowCards(c[0], c[1]))
    .catch((err) => console.warn('meadow cards unavailable:', err));

  // --- rider + board
  const landmarks = new Landmarks(scene, structures.material, quality, renderer); // TV towers, barns, pylons... (land.js trailLandmarks)
  const skills = new Skills(scene, structures.material); // seesaws, skinnies, log rides... in the middle of the trail (world/skillplan.js)
  const sim = new BoardSim([forest, cover, structures, signs, landmarks, greatLakes, skills], startS);
  const board = makeBoard();
  scene.add(board);
  const rider = new Rider();
  scene.add(rider.root);

  // Rider character: a rigged model from assets/rider/, or the built-in mannequin.
  const riderButtons = [...document.querySelectorAll('#riderPick button[data-r]')];
  let riderChoice = '';
  // The player's board style from the Workshop (boardstyle.js): rail guards in the rider's own
  // colour unless another was picked, and the bumpers. Friends' boards keep their characters' colours.
  let boardStyle = parseStyle(null);
  try {
    boardStyle = parseStyle(localStorage.getItem(STYLE_KEY));
  } catch {
    /* storage may be unavailable */
  }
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
    const theirs = [picks.waiting('friend0'), picks.waiting('friend1')];
    for (const b of riderButtons) b.classList.toggle('loading', b.dataset.r === mine);
    for (const b of friendChips()) b.classList.toggle('loading', theirs.includes(b.dataset.f));
    document.getElementById('riderName').classList.toggle('loading', !!mine);
  }
  function setRider(name) {
    riderChoice = name;
    rider.goofy = GOOFY.has(name); // right foot forward for some of them
    applyBoardStyle(); // a picked rail colour stays; 'Character' follows the rider
    for (const b of riderButtons) b.classList.toggle('sel', b.dataset.r === name);
    refreshMenu();
    const ready = BUILT_IN.has(name) ? null : built.player.get(name);
    if (ready || BUILT_IN.has(name)) {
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
  const timberDone = structures.loadTextures(A + 'structures/', loader).catch((err) => console.warn('timber textures unavailable:', err));
  const riderDone = setRider(firstRider); // the mannequin stands in until the character arrives
  const chase = new ChaseCamera(camera, forest);
  chase.snap(sim);
  // Friends: up to two riders who come along (rider/buddy.js). Tap to add or drop one; a third pick
  // replaces the one chosen first. None selected is a solo ride.
  // Their characters download after the player's own.
  // (a built character comes back at once; else a promise of { skin }, or null when overtaken: friends.js set)
  const friends = new Friends(scene, sim.colliders, (name, slot) => {
    const body = 'friend' + slot;
    const ready = name && !BUILT_IN.has(name) ? built[body].get(name) : null;
    if (ready || !name || BUILT_IN.has(name)) {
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
  const friendButtons = [...document.querySelectorAll('#friendPick button[data-f]')];
  const isFriend = (n) => friendButtons.some((b) => b.dataset.f === n);
  let friendNames = null;
  try {
    const saved = params.get('friends') ?? localStorage.getItem(FRIENDS_KEY);
    if (saved != null) friendNames = saved.split(',').filter(isFriend).slice(0, 2);
  } catch {
    /* storage may be unavailable */
  }
  if (!friendNames) friendNames = FRIEND_ORDER.filter((n) => n !== firstRider && isFriend(n)).slice(0, 2);
  function setFriends(names) {
    friendNames = names;
    for (const b of friendButtons) b.classList.toggle('sel', names.includes(b.dataset.f));
    document.getElementById('soloBtn').classList.toggle('sel', !names.length);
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
  /** Tap a friend to add or drop them (a third replaces the first chosen); `null` is Solo. */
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
  const friendsDone = setFriends(friendNames);
  const riderLabel = (n) => RIDER_NAMES[n] || n[0].toUpperCase() + n.slice(1);
  friends.onFall = (name, fsim, cause, slot) => {
    const far = Math.hypot(fsim.x - sim.x, fsim.z - sim.z);
    if (state !== 'riding' || far > 60) return;
    const into = cause === 'pileup' ? fsim.pileInto : undefined; // (pileup.js: who they rode into, 'player' or a slot)
    const victim = into === 'player' ? 'you' : into != null ? riderLabel(friends.slots[into]?.name || '') : '';
    hud.toast(into != null ? `${riderLabel(name)} piled into ${victim}` : `${riderLabel(name)} is down`, 1800); // (a spoken comment's subtitle replaces it)
    sound.crash(Math.abs(fsim.v) * clamp(1 - far / 40, 0.1, 0.6));
    chatter.event({ type: 'crash', who: slot, cause, into });
  };
  // The characters come before the title screen does (the owner: "the characters need to all be
  // loaded before it starts"). No time limit: a character that fails to download is a warning and
  // the mannequin, never a hang.
  hud.progress(1, 'Meeting the riders');
  await Promise.all([riderDone, friendsDone]).catch((err) => console.warn('riders:', err));
  // headless screenshots (?frames=N) stop the loop after N frames, so they need the complete scene first
  if (params.has('frames')) await Promise.all([propsDone, cardsDone, riderDone, timberDone, friendsDone]);
  bootDone = true; // (?slowriders delays only the picks made from here on)

  const dust = new Dust(scene);
  const input = new Input(canvas);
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
  // and jump. It is called Redwood (Easy) Mode. Current controls are Skyline (Advanced) mode").
  // Redwood holds 13 mph for you (the sticks' / keys' throttle is ignored) and keeps steering and jump.
  const CONTROLS_KEY = 'tf-controls';
  let controls = 'redwood'; // a new game starts in Redwood (Easy) ("Default a new game to Redwood controls"); a saved pick wins
  const easyInput = { thr: 0, steer: 0, jump: false, kick: 0 };
  // Redwood's speed: 10, 15 or 20 mph from the buttons on the left (keys 1 2 3), remembered; 13 mph until picked
  const MPH_KEY = 'tf-redwood-mph';
  let redwoodSpeed = 13 * 0.44704;
  const speedButtons = [...document.querySelectorAll('#speedPick button')];
  function setRedwoodMph(mph, save = true) {
    if (!REDWOOD_CHOICES.includes(mph) && mph !== REDWOOD_STOP) return;
    redwoodSpeed = mph * 0.44704;
    for (const b of speedButtons) b.classList.toggle('sel', Number(b.dataset.mph) === mph);
    if (save && mph !== REDWOOD_STOP) {
      try {
        localStorage.setItem(MPH_KEY, String(mph));
      } catch {
        /* storage may be unavailable */
      }
    }
  }
  // pointerdown, not click: with another finger already steering, iOS does not send a click for a second touch
  for (const b of speedButtons) {
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      setRedwoodMph(Number(b.dataset.mph));
    });
  }
  addEventListener('keydown', (e) => {
    if (controls === 'redwood' && state === 'riding' && !e.repeat && e.key >= '0' && e.key <= '3') setRedwoodMph(e.key === '0' ? REDWOOD_STOP : REDWOOD_CHOICES[Number(e.key) - 1]);
  });
  try {
    const saved = params.get('mph') ?? localStorage.getItem(MPH_KEY); // (null is not 0: that would be Stop)
    if (saved) setRedwoodMph(Number(saved), false);
  } catch {
    /* storage may be unavailable */
  }
  /** What the board is given this step: the player's input as it is (Skyline), or with the speed held (Redwood). */
  function drive() {
    if (controls !== 'redwood') return input;
    return redwoodInput(easyInput, input, sim.v, redwoodSpeed);
  }
  const controlButtons = [...document.querySelectorAll('#controlsPick button[data-c]')];
  function setControls(c, save = true) {
    controls = c === 'redwood' ? 'redwood' : 'skyline';
    input.steerOnly = controls === 'redwood'; // one stick, anywhere on the screen
    document.body.classList.toggle('easy', controls === 'redwood');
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
  input.onTouchStick = (i, t) => hud.stick(i, t);
  const sound = new Sound();
  // Voices: who says what is chatter.js; the recorded lines (assets/voices/, one mp3 sprite per
  // character) download after the characters themselves, only for who is on this ride, plus the
  // strangers' (a park ranger, a Karen: tools/voices.mjs STRANGERS), who can turn up on any ride.
  const chatter = new Chatter(sound.voiceLines, 0x7f1047);
  // conversations (chatter.js CONVOS): ?convo=0 none, ?convo=3 the third about 5 s into the ride; another order each visit
  chatter.setConvo(params.get('convo'), Date.now());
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
  const post = params.has('nopost') ? null : new Post(renderer, scene, camera, quality, env);

  const auto = { on: params.has('auto') };
  let soundWait = 0;
  let soundHinted = false;
  // The launch screen: a title and a Let's Float! button. The tap is the browser's gesture for sound (a controller button is not one);
  // not shown for `?frames` / `?play` (screenshots and tests), nor again after a reload the game itself asked for (sessionStorage).
  const launchEl = document.getElementById('launch');
  let launched = true;
  try {
    launched = !launchEl || (!params.has('launch') && (params.has('play') || params.has('nolaunch') || +(params.get('frames') || 0) > 0 || sessionStorage.getItem('tf-launched') === '1'));
  } catch {
    launched = !launchEl;
  }
  if (!launched) launchEl.classList.remove('hidden');
  function dismissLaunch() {
    if (launched) return;
    launched = true;
    launchEl.classList.add('hidden');
    try {
      sessionStorage.setItem('tf-launched', '1');
    } catch {
      /* storage may be unavailable */
    }
    sound.ctx ? sound.unlock() : sound.start();
    hud.showMenu(state === 'menu');
  }
  document.getElementById('launchBtn')?.addEventListener('click', dismissLaunch);
  let state = 'menu'; // 'menu' | 'riding' | 'paused' | 'workshop' | 'over' (the Ride over screen, after the ambulance)
  let workshopPrebuild = 'waiting'; // the Workshop's idle build: 'waiting' | 'running' | 'held' (riding) | 'done'
  let respawnTimer = -1; // seconds until an automatic reset after a wipe-out
  let respawning = false; // the fade-out / reset / fade-in is in progress
  const focus = new THREE.Vector3();

  sim.onCrash = (cause, v) => {
    rider.startFall(sim, cause);
    if (cause === 'rut') hud.toast('Rutted!', 1400);
    if (cause === 'pileup') hud.toast(`Pile-up! Into ${riderLabel(friends.slots[sim.pileInto]?.name || '')}`, 1800);
    chase.shake = 0.12;
    sound.crash(Math.abs(v));
    chatter.event({ type: 'crash', who: 'player', cause, into: cause === 'pileup' ? sim.pileInto : undefined });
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
    chase.shake = Math.max(chase.shake, Math.min(0.08, impact * 0.012));
    sound.thump(impact);
    if (impact > 1.5) rumble.play('land', clamp((impact - 1.5) / 4.5, 0.15, 1)); // 6 m/s: full
    if (sim.airTime >= 0.45) hud.toast(`${sim.airTime.toFixed(1)} s air`);
    chatter.event({ type: 'air', who: 'player', airTime: sim.airTime }); // (a landing that crashes drops it again)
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
  sim.onPop = (up, bonk, charge) => {
    if (bonk > 0.75 && charge > 0.9) rumble.play('maxBonk');
    else if (bonk > 0.3) rumble.play('bonk', 0.4 + 0.6 * bonk);
    else rumble.play('hop', 0.6 + 0.4 * charge);
    if (bonk > 0.3) {
      hud.toast(bonk > 0.75 && charge > 0.9 ? 'Max bonk!' : bonk > 0.75 ? 'Bonk!' : 'Bonk', 700);
      chatter.event({ type: 'bonk', who: 'player' });
    }
  };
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

  // --- voices: what chatter.js hears about, and playing what it decides
  const chatState = { riding: false, player: '', friends: ['', ''], dist: [Infinity, Infinity], down: [false, false], ponder: [false, false], speed: 0, crashed: false, gap: [0, 0], inRut: false };
  const said = [{ state: 'lead', chased: false, ponder: '' }, { state: 'lead', chased: false, ponder: '' }]; // per friend slot: what was last seen
  let lipDrop = null; // the steep drop the friends last stood (or were pulling up) at ...
  let lipCheered = null; // ... and the one the player was last cheered down
  let pushbackSaid = false;
  const bodyOf = (r, s) => (r.fall.active ? r.root.position : s); // where a rider is: on the board, or lying where they fell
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
    chatState.crashed = sim.crashed || rider.fall.active || respawning;
    friends.slots.forEach((slot, i) => {
      const b = slot.buddy;
      const p = bodyOf(slot.rider, b.sim);
      chatState.friends[i] = slot.name;
      chatState.gap[i] = b.gap;
      chatState.dist[i] = slot.name ? Math.hypot(p.x - pb.x, p.z - pb.z) : Infinity;
      chatState.down[i] = b.state === 'down';
      const was = said[i];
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
          if (Math.abs(sim.v) > 3) chatter.event({ type: 'passed', who: i });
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
    if (line) speak(line);
  }
  /** Play a line from where its speaker is, and show what was said. */
  function speak(line) {
    if (line.who === 'stranger') return shout(line);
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
      sim.respawn();
      if (fell) segments.respawned(trailS(), sim.distance);
      else segments.voidAll();
      rider.endFall();
      chase.snap(sim);
      hud.fade(false);
      respawnTimer = -1;
      respawning = false;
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
    const text = mode === 'race' ? 'Game on! Friends are racing' : 'Friends are friendly again';
    tauntToast = hud.toast(text, 1800) ? null : { text, left: 4 }; // (a subtitle showing: retried for 4 s, stepSegments)
    chatter.event({ type: 'taunt', on: mode === 'race' });
    rumble.play('taunt');
  }
  function resetTaunt() {
    taunt.reset();
    tauntToast = null;
    friends.setMode('friendly');
    hud.race(false);
  }

  /** Start riding from the menu, or resume from pause. */
  function start() {
    if (state === 'riding' || state === 'workshop' || state === 'over' || picks.pending > 0) return;
    if (state === 'menu') {
      chatter.event({ type: 'start' });
      hud.newRide();
      resetTaunt();
      health.reset();
      lowPending = false;
      rideTime = 0;
      segments.reset(trailS(), sim.distance); // (a segment the board stands in is not timed this time)
      segToast = null;
      if (controls === 'redwood') hud.toast(`Redwood (Easy): ${Math.round(redwoodSpeed / 0.44704)} mph, just steer and jump · ${input.pad ? 'D-pad up / down for speed' : 'pick speed or stop on the left'}`, 3200);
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
    document.body.classList.add('riding'); // shows the touch jump button
    adaptive.hold(3); // the first seconds stutter while things arrive and shaders warm up
    hud.showMenu(false);
    sound.start(); // (un-mutes; inside a tap it also resumes a held-back context, from a controller it may not)
    soundWait = 0;
    soundHinted = false; // ("No sound yet": once per ride or Resume, not once per page)
    canvas.focus();
  }
  function pause() {
    if (state !== 'riding') return;
    state = 'paused';
    input.reset();
    rumble.stop();
    document.body.classList.add('paused'); // shows the FPS button (index.html)
    menuPaused = true;
    syncStart(); // "Resume", on every step
    goStep(STEPS.length - 1);
    document.body.classList.remove('riding');
    hud.showMenu(true, 'Paused — tap Resume (or press P) to continue.');
    sound.setPaused(true);
    if (workshopPrebuild === 'held') prebuildWorkshop();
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
  /** Everything back to trail parameter s (the start, or a checkpoint): no ambulance, full health, distance from here. */
  function resetTo(s) {
    rumble.stop();
    ambulance.reset();
    health.reset();
    rescue.clear();
    sound.siren(0);
    startS = s;
    sim.reset(s);
    sim.distance = 0;
    sim.battery = 1;
    sim.crashCause = '';
    rider.endFall();
    friends.place(sim);
    traffic.clear();
    chase.snap(sim);
    respawnTimer = -1;
    rideTime = 0;
    segments.reset(trailS(), sim.distance);
    present(0, true);
  }
  /** Behind the fade: everything back to the start, no ambulance; then ride again (as if Ride was tapped) or the title screen. */
  function freshRide(again) {
    if (respawning) return;
    respawning = true;
    hud.fade(true);
    setTimeout(() => {
      rideOver.hide();
      resetTo(startS);
      resetTaunt();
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
    document.getElementById('sumSettings').textContent = [selText('#controlsPick'), selText('#quality') + ' detail', selText('#timePick'), startPick.kind !== 'start' ? 'from ' + checkpointLabel(startPick) : ''].filter(Boolean).join(' · ');
    document.getElementById('startKind').textContent = checkpointLabel(startPick);
    const timed = segments.table().filter((r) => r.course === (course === 'sidewinder' ? 'sidewinder' : 'endless')).length;
    document.getElementById('sumTimes').textContent = timed ? `${timed} best${timed === 1 ? '' : 's'}` : 'No times yet';
    document.getElementById('startMore').hidden = startPick.kind === 'start';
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
    nav.back.hidden = !show.back;
    nav.next.hidden = !show.next;
    startBtn.hidden = !show.ride;
    refreshMenu();
  }
  for (const b of menuEl.querySelectorAll('[data-go]')) b.addEventListener('click', () => goStep(Number(b.dataset.go)));
  nav.back.addEventListener('click', () => goStep(backStep(step)));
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
    onBack: () => closeWorkshop(),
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
  function openWorkshop() {
    if (state !== 'menu' && state !== 'paused') return;
    workshopFrom = state;
    state = 'workshop';
    rumble.stop();
    input.takeActions();
    workshop.open(boardStyle, riderChoice);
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
      else if (workshop.prebuildStep()) workshopPrebuild = 'done';
      else later(step);
    };
    later(step);
  }
  Promise.all([propsDone, cardsDone, voicesDone, timberDone])
    .catch(() => {})
    .then(() => prebuildWorkshop());
  // The Times screen (times.js): the segments' best and last times, over the title screen (or the pause screen)
  const timesPanel = new TimesPanel(() => closeTimes());
  let timesOpen = false;
  function openTimes() {
    if (timesOpen || respawning || (state !== 'menu' && state !== 'paused')) return;
    timesOpen = true;
    input.takeActions();
    timesPanel.show(segments.table());
    if (padui.ring) padui.ensure(timesPanel.el, navPreferred('times'));
  }
  function closeTimes() {
    if (!timesOpen) return;
    timesOpen = false;
    timesPanel.hide();
    input.takeActions();
    if (padui.ring) padui.ensure(menuEl, navPreferred('menu'));
  }
  document.getElementById('timesBtn').addEventListener('click', (e) => {
    e.currentTarget.blur();
    openTimes();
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
    const st = pick.kind === 'start' ? { s: homeS } : startFor(pick.kind, pick.n, homeS);
    if (!st) {
      hud.toast(`No ${checkpointLabel({ kind: pick.kind, n: 0 }).replace(/ 1$/, '').toLowerCase()} on this ride`, 2200);
      return;
    }
    startPick = pick;
    refreshMenu();
    respawning = true;
    hud.fade(true);
    setTimeout(() => {
      resetTo(st.s);
      if (state === 'paused') {
        hud.newRide();
        resetTaunt();
        lowPending = false;
      }
      respawning = false;
      hud.fade(false);
    }, FADE_MS);
  }
  document.getElementById('startPrev').addEventListener('click', () => pickStart({ kind: stepKind(startPick.kind, -1), n: 0 }));
  document.getElementById('startNext').addEventListener('click', () => pickStart({ kind: stepKind(startPick.kind, 1), n: 0 }));
  document.getElementById('startKind').addEventListener('click', () => pickStart({ kind: stepKind(startPick.kind, 1), n: 0 }));
  document.getElementById('startMore').addEventListener('click', () => pickStart({ kind: startPick.kind, n: nextOccurrence(startPick.kind, startPick.n, homeS) }));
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
  const maxPixelRatio = () => renderRatio(quality, innerWidth, innerHeight, devicePixelRatio, quality.touch); // (an iPad's Ultra has a pixel budget: quality.js TOUCH)
  let pixelRatio = maxPixelRatio() * adaptive.level.scale;
  // On the title screen the picks sit over the lower middle, where the rider stands: the scene is
  // drawn a little higher there (a view offset, nothing moves), so the character shows above them.
  // Held sideways the rider and friends steps put their picks on the right and the rider on the left.
  const MENU_VIEW_LIFT = 0.16; // of the screen's height
  const MENU_VIEW_SIDE = 0.2; // of its width, sideways, on the rider and friends steps (index.html, same aspect)
  const viewLift = { x: 0, y: 0 };
  let restream = false;
  function liftView(x, y) {
    viewLift.x = x;
    viewLift.y = y;
    if (x || y) camera.setViewOffset(innerWidth, innerHeight, x * innerWidth, y * innerHeight, innerWidth, innerHeight);
    else camera.clearViewOffset();
  }
  function menuView() {
    if (state !== 'menu' && state !== 'paused') return [0, 0];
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
      const p = pileRiders[n++];
      p.id = id;
      p.sim = sim;
      p.body = r.fall.active ? r.root.position : null;
    };
    put('player', sim, rider);
    friends.slots.forEach((slot, i) => slot.name && put(i, slot.buddy.sim, slot.rider));
    pileup.enabled = state === 'riding' && !ambulance.holds && params.get('pileup') !== 'off';
    pileup.step(dt, pileRiders.slice(0, n));
  }

  /** Advance the sim and everything that follows it by dt seconds of game time. */
  let acc = 0;
  let summited = 0; // slot of the last mountain whose lookout the rider reached
  let sidewound = 0; // the last Sidewinder toast shown (slot and stage)
  function tick(dt, inp) {
    acc += dt;
    friends.raceHold = ambulance.holds; // (race mode pauses while the ambulance has the ride: buddy.js)
    while (acc >= FIXED_STEP) {
      sim.step(FIXED_STEP, inp);
      friends.step(FIXED_STEP, sim, rider.fall.active ? rider.root.position : sim, pileup);
      pileUps(FIXED_STEP);
      acc -= FIXED_STEP;
    }
    poseBoard(board, sim);
    rider.update(sim, board, dt, sim.colliders);
    friends.update(dt);
    listen(dt);
    if (ambulance.holds) {
      const st = ambulance.state;
      ambulance.step(dt, bodyOf(rider, sim));
      if (st === 'dispatched' && ambulance.state === 'arriving') hud.toast('Ambulance on the way', 2600); // (again, if a friend's line hid it)
      if (ambulance.over) endRide();
    }
    if (state === 'riding') stepSegments(dt);
    animals(dt);
    dust.update(sim, dt);
    chase.update(sim, rider.focusPoint(sim, focus), input, dt);
    shared.uTime.value += dt;
    // foliage gives way to the rider (PUSH_GLSL); the wake follows a moment behind
    const push = Math.min(1, 0.4 + Math.abs(sim.v) / 6);
    shared.uRider.value.set(sim.x, sim.y, sim.z, push);
    const wake = shared.uWake.value;
    if (wake.y < -1e3 || Math.hypot(wake.x - sim.x, wake.z - sim.z) > 12) wake.set(sim.x, sim.y, sim.z, push);
    wake.set(damp(wake.x, sim.x, 5, dt), damp(wake.y, sim.y, 5, dt), damp(wake.z, sim.z, 5, dt), push);
    shared.uRiderDir.value.set(Math.sin(sim.yaw) * sim.travelSign, 0, Math.cos(sim.yaw) * sim.travelSign);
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
  }

  // Wildlife reacts to whoever is nearest: the player (where they lie, after a fall) and the
  // friends, who ride a little ahead. What it says happened is played from where it happened.
  const herd = [{ x: 0, z: 0, vx: 0, vz: 0 }, { x: 0, z: 0, vx: 0, vz: 0 }, { x: 0, z: 0, vx: 0, vz: 0 }];
  const riders = [];
  function animals(dt) {
    riders.length = 0;
    const put = (p, s) => {
      const r = herd[riders.length];
      const v = s.crashed ? 0 : s.v; // (signed along the nose)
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
        chatter.event({ type: 'shout', event: e.event, variant: e.variant, text: e.text, label: e.label, from: who, dist: () => Math.hypot(who.x - sim.x, who.z - sim.z) });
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
  const debugInfo = () => `${quality.name}${adaptive.rung ? ' -' + adaptive.rung : ''}  ${renderer.domElement.width}x${renderer.domElement.height}  ${(renderer.info.render.triangles / 1e6).toFixed(2)}M tris  ${renderer.info.render.calls} calls`;
  function present(dt, sync = false) {
    terrain.update(camera.position.x, camera.position.z, sync);
    forest.update(camera, sync);
    cover.update(camera, sync);
    water.update(camera, sync);
    structures.update(camera);
    greatLakes.update(camera, shared.uTime.value, sim);
    signs.update(camera);
    ruts.update(camera);
    landmarks.update(camera);
    skills.update(camera, sim, dt);
    wildlife.update(camera);
    rescue.update(ambulance, dt); // (before traffic: the medics are drawn with the walkers)
    traffic.update(camera);
    env.update(camera, dt, sync);
    hud.update(sim, dt, debugInfo, state === 'riding');
    hud.segment(state === 'riding' ? segments.current() : null);
    hud.health(health);
  }

  // Speed edge blur (speedblur.js): only while riding and not in a fall; eases in and out. ?speedblur=0 off, 2 doubles it.
  const blurFollow = new BlurFollower();
  const blurScale = params.has('speedblur') ? Math.max(0, +params.get('speedblur') || 0) : 1;
  const blurDbg = { force: null }; // test hook (__tf.blurDbg.force = 0.5): skips the follow
  function render(dt) {
    const target = state === 'riding' && !sim.crashed && !rider.fall.active && !respawning ? Math.min(1, speedBlurTarget(sim.v) * blurScale) : 0;
    const blur = blurDbg.force ?? blurFollow.update(target, dt);
    if (post) post.render(dt, clamp((Math.abs(sim.v) - 5) / 6, 0, 1), blur);
    else renderer.render(scene, camera);
  }

  function handleActions() {
    for (const a of input.takeActions()) {
      if (!launched) {
        if (a === 'start' || a === 'pad:a' || a === 'pad:start') dismissLaunch(); // (a controller press: sound still waits for a tap, the toast says so)
        continue;
      }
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
      else if (a === 'camera') chase.cycleDistance();
      else if (a === 'units') hud.toggleUnits();
      else if (a === 'fps') showFps(!hud.showFps);
    }
  }

  function update(dt) {
    input.poll();
    handleActions();
    // game time stands still while paused; everything time-driven uses simDt
    const simDt = state === 'paused' ? 0 : dt;
    if (state === 'riding') {
      if (!ambulance.holds) rideTime += simDt;
      tick(simDt, auto.on ? autopilot() : drive());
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
      tick(simDt, autopilot(0));
    }
    present(simDt, restream); // (a changed view offset culls afresh: the culled sets only watch the camera move and turn)
    restream = false;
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
    if (respawning || !launched) return null;
    if (timesOpen && (state === 'menu' || state === 'paused')) return 'times';
    if (state === 'menu' || state === 'paused') return 'menu';
    return state === 'workshop' || state === 'over' || state === 'riding' ? state : null;
  }
  const navRoot = (s) => (s === 'menu' ? menuEl : s === 'workshop' ? workshop.el : s === 'over' ? rideOver.el : s === 'times' ? timesPanel.el : null);
  /** Where the ring starts: the step's own pick, else Ride / Next; Ride again; the rail guards' colour. */
  function navPreferred(s) {
    if (s === 'menu') return () => [...menuEl.querySelectorAll('.mbody button.sel'), startBtn, nav.next];
    if (s === 'over') return () => [document.getElementById('roAgain')];
    if (s === 'times') return () => [document.getElementById('tmBack')];
    if (s === 'workshop') return () => [...workshop.el.querySelectorAll('#wsRail button.sel'), workshop.el.querySelector('#wsBack')];
    return null;
  }
  function navMove(s, dir) {
    const root = navRoot(s);
    if (!root) return;
    if (s === 'times' && (dir === 'up' || dir === 'down')) return timesPanel.scroll(dir === 'up' ? -1 : 1); // (the list scrolls; Back is the only button)
    const was = padui.ring;
    padui.showRing(true);
    if (padui.move(root, dir, navPreferred(s)) || !was) rumble.play('focus');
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
      case 'faster':
      case 'slower':
      case 'stop': // Redwood's speed picker: D-pad up / down a step, X stops (Skyline: nothing)
        if (controls !== 'redwood') return;
        setRedwoodMph(what === 'stop' ? REDWOOD_STOP : stepSpeed(REDWOOD_CHOICES, REDWOOD_STOP, Math.round(redwoodSpeed / 0.44704), what === 'faster' ? 'up' : 'down'));
        rumble.play('focus');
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
    if (state === 'menu' || state === 'paused') {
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
    rumble.set('buzz', live ? sim.haptic : 0);
    rumble.set('wobble', live ? sim.speedWobble : 0, sim.swT * SW_HZ);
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
    timer.update(time);
    const dt = Math.min(0.1, timer.getDelta());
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
      update(dt);
    }
    padFrame(dt);
    renderer.info.reset(); // autoReset is off so the readout counts the whole frame, not just the last post pass
    if (state === 'workshop') workshop.render();
    else render(dt);
    if (!maxFrames && state === 'riding' && adaptive.update(dt)) applyLevel();
    frames++;
    if (frames === 2) {
      hud.doneLoading();
      if (launched) hud.showMenu(state === 'menu');
    }
    const done = maxFrames && frames >= maxFrames;
    if (!maxFrames || done) window.__ready = true;
    if (!done) requestAnimationFrame(frame);
  }

  // test / debug hooks (see tools/shot.cjs)
  window.__tf = {
    sim, rider, friends, pileup, chase, camera, sound, chatter, hud, forest, cover, water, signs, ruts, landmarks, skills, greatLakes, renderer, auto, input, adaptive, applyLevel, blurDbg, post,
    /** press the taunt (LB / L1, G): docs/features/taunt.md */
    taunt: () => doTaunt(),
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
  // segment timing for tests and screenshots: .timer (SegmentTimer: .records, .runs, .current(), .table()), open() / close() the Times screen
  window.__tf.segments = {
    timer: segments,
    get current() {
      return segments.current();
    },
    open: () => openTimes(),
    close: () => closeTimes(),
  };
  window.__tf.passersby = traffic; // .passersby (the logic: agents, encounters), .force(kind, mode, dist), .clear(), .stats
  // the Workshop for screenshots: each call draws one frame, so it works with the loop stopped (?frames=N)
  window.__tf.workshop = {
    ws: workshop,
    open() {
      openWorkshop();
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
  Object.assign(window.__tf, { env, terrain, structures, traffic, draw: (dt = 0) => render(dt) });
  window.__tf.wildlife = wildlife; // .fauna (who is where), .spawn(species, sim, ahead, off, opts), .clear(all), .stats
  window.__tf.riders = { built, picks, files: riderFiles }; // rider loading (riderload.js): built characters per body, current picks, fetched files
  Object.assign(window.__tf, { course, placeAt, time: TIME_NAME }); // (the game's own land.js: a script that imports the module afresh may get a copy still on the endless course)

  if (params.has('play')) start();
  hud.progress(1, 'Ready');
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error(err);
  // a failed <img> rejects with a bare error event: name the file instead of "[object Event]"
  const src = err && err.target && err.target.src;
  hud.loadFailed(src ? 'could not download ' + fileName(src) : err && err.message ? err.message : String(err));
});
