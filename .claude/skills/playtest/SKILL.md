---
name: playtest
description: Verify a change to Trail Float actually works - run the headless tests, drive the game in headless Chromium through window.__tf, and look at screenshots. Use after any change to physics, rendering, the rider, world generation or controls, and before telling the owner something works.
---

# Playtest a change

The container has no GPU. Chromium renders with SwiftShader (software GL) at far below
1 fps, so you verify by **stepping the simulation and rendering single frames**, never by
watching it run.

## 1. Headless tests (for what you changed)

```bash
node tools/testsum.mjs physics jump    # the patterns for the files you changed, a few lines out
```

`--quick` (about 3 to 4 minutes) before going live; the whole suite (no pattern, about 16 minutes) only for a big change or when the owner asks. Owner rule (verbatim): "You do not need to run the full test suite every time you push to main. We are building, so it is more important to get things in my hands to test than to make it perfect. It is fine to push to main after just testing the change you made."

The suite covers ride feel (top speed, pushback, nosedive, coasting), steering direction forward
and switch, jumps, bonk timing, drops, obstacle crashes, the ragdoll, the world functions
and which stick does what (gamepad and touch). If you changed
behaviour on purpose, update the expectation in `tests/` in the same change.

## 2. Screenshots (anything you can see)

`tools/shotset.cjs` starts Vite on a free port, takes every view, stops it, and prints only
console errors / warnings, script results and the PNG paths (`--help` lists the view fields:
`q`, `title`, `size`, `js`, `view`, `workshop`, `orbit`, `wait`). In a fresh worktree run
`bash tools/wt-setup.sh` first (links node_modules).

```bash
node tools/shotset.cjs '[{"name":"title","title":true},
  {"name":"z300","q":{"z":300,"q":"low"},"js":"t.run(2, { speed: 7 }); return t.sim.v"},
  {"name":"bench","workshop":true,"orbit":[0.6,0.2]}]' --out <scratchpad>/shots
```

Views can also be a JSON file. `js` is an async function body with `t = window.__tf`; `view` is
`{ "from": [x,y,z], "to": [x,y,z] }`. Default size 844 x 390 (the owner's phone). For a
running server pass `--base http://localhost:5173/`; `tools/shot.cjs` is the one-shot version.

Then **open the PNG with the Read tool and look at it.** What to look for (failed captures, the
views a change owes, before / after with `tools/imgdiff.mjs`, light, scale): `looking.md` next to this file.
Put all the views in one `shotset.cjs` call: one dev server and one browser for the lot.

URL parameters:

| Parameter | Effect |
| --- | --- |
| `frames=N` | Stop the render loop after N frames. Required, or the screenshot times out. |
| `play` | Skip the menu |
| `step=1..4` | Open the title screen on a step (rider, friends, settings, ride); `t.menu.go(n)` switches step, then `t.draw()` |
| `z=1600` | Start that far along the trail |
| `q=low\|medium\|high\|ultra` | Force a detail preset |
| `rider=michelle\|rootbeer\|trooper\|gent\|bolt\|ranger\|pixie\|howlau\|mannequin` | Force a rider |
| `friends=trooper,gent` | Who rides along (up to eight; `friends=` for a solo ride). Default: HowLau and Gent (the next in line if one of them is the rider) |
| `auto` | Autopilot rides the trail |
| `nopost` | Bypass post-processing |

Drive the game with `window.__tf` (in a view's `js`, it is `t`):

```js
const t = window.__tf;
t.run(5, { speed: 8 });                  // 5 s on autopilot at 8 m/s, then draw one frame
t.run(1, { thr: 1 });                    // autopilot steering, full forward lean
t.run(2, { input: { thr: 0.5, steer: 1 } });   // raw input, no autopilot
t.run(0.25, { thr: 1, render: false });  // step without drawing (fast; use in loops)
t.view([x, y, z], [tx, ty, tz]);         // one frame from a free camera
t.chase.distBase = 2.6;                  // camera distance; t.chase.orbit = radians to look around
t.sim                                    // BoardSim: v, x, z, crashed, crashCause, pushback...
t.rider, t.forest.stats, t.cover.layers, t.renderer, t.camera
t.friends.slots[i]                       // { name, buddy (state, gap, sim), board, rider }; t.friends.active = the riding ones
t.say(0, 'otherFall', 2)                 // friend slot 0 (or 'player') says that line now: plays it and shows the subtitle
t.chatter, t.sound.voiceLines            // who says what (chatter.js); the characters whose voice sprite has decoded
t.input                                  // Input: call t.input.poll() to read sticks held via CDP touch events
```

Recipes (where a feature is: `node tools/where.mjs <kind>`, e.g. `steep`, `pump`, `landmark`, `skill`; `kinds` lists them):

- **Crash frames**: step until `t.sim.crashed` with `render: false`, then `t.run(0.4, { thr: 0 })`.
  Take separate shots at 0.3 s, 0.8 s and 2 s to see the tumble and the rest pose.
- **Friends**: with the chase camera, check they can be seen past the player's rider at
  several places (`z=120, 420, 1000, 1600`, `t.run(6, { speed: 7 })`): on a straight they
  must show over the rider's head. A friend's fall: `t.friends.slots[0].buddy.sim.crash('rock')`,
  then `t.run(0.9)`; they get up 3.6 s later (`slots[0].rider.rise` counts the 0.8 s blend).
  The player's fall: `t.sim.crash('rock'); t.run(9, { speed: 0 })` and both friends should be
  standing a few metres up the trail, facing the rider (`run` never auto-respawns the player).
  Set `slot.buddy.nextFall = Infinity` to stop their own planned falls during a measurement.
- **Voices**: wait until `Object.keys(t.sound.voiceLines).length` covers the riders, crash the
  player (`t.sim.crash('rock')`) and step with `render: false` until a friend's line comes
  (about 1.5 s), or call `t.say(...)`. CSS transitions do not advance in a headless capture, so
  set `document.getElementById('air').style.transition = 'none'` to see the subtitle, and check
  it clears the speed readout at 844 x 390. Hearing them is not possible here.
- **Find a prop**: scan `t.cover.cells.map` for an instance (`cell.rock0.mats[i*16+12..14]`
  is its position) and aim `t.view` at it.
- **Places** come every 520 m in rotation: list them with `node tools/where.mjs place` (bridges `bridge`,
  cabins `cabin`). In a view `L.trailPlaces(z0, z1)`, `L.trailBridges` and `L.trailCabins` give the same;
  `L.waterAt(x, z)` is the distance to a shore.
- **Great lake** (`s0` 3640, then every 6240): `const p = L.trailGreatLakes(3000, 4000)[0]` has
  `side`, `xc`, `water`, `level`, `island`, `beach`, `dock`, `cabin`, `fire`. `?z=3545` is the
  first sight of it, `3575` passes the dock, `3640` is the apex and the beach, `3690` the cabin.
  From the beach: `const x = L.trailX(3640); t.view([x - p.side * 3, p.level + 1.7, 3640],
  [x - p.side * 200, p.level - 3, 3650])`. `t.greatLakes.built.get(7)` has `plan` (lakeplan.js:
  boats, flocks, solids) and `meshes`. Aerial views from over about 90 m are haze.
- **Sidewinder** (the downhill; `docs/features/sidewinder.md`): `?course=sidewinder` starts at its
  trailhead (z 380; the zone is z 360 to 1200, hairpins at s 438, 496, 571, 634, 703, 785, 853,
  923, 993, 1057, 1128); on the endless trail it is at z 4000 to 4840 (`?z=3985` is just before
  the trailhead). `const p = t.placeAt(1)` (use `t.placeAt` and `t.course`, not a fresh import of
  land.js, which may be a second copy of the module on the endless course) has `head`, `top`,
  `bottom`, `level`, `length`, `hairpins`. `?z=640` mid-switchbacks, `?z=843` + `t.run(2.4, { speed: 5 })`
  a bermed hairpin from the chase camera, `?z=1078` a 20% chute, `?z=1150` the bottom. The
  trailhead sign close up: `const g = t.signs.near.find((g) => g.kind === 'trailhead')`, then
  `t.view` from 4 m along `(sin g.yaw, cos g.yaw)`.
- **Mountain**: `const m = L.trailPlaces(900, 1200)[0]` has `lx`, `lz`, `level`, `top`,
  `side` (the lookout is at `lx, lz`). `?z=930` is a climbing leg, `?z=1030` the crest just
  before the lookout, `?z=1120` the descent. Useful views: from the bench,
  `t.view([m.lx + m.side*3.2, m.level + 1.7, m.lz], [m.lx + m.side*200, m.level + 4, m.lz + 30])`,
  and a hairpin from above. Aerial views from more than about 150 m are all haze. Check
  many mountains, not one: the geometry differs under each, which is what
  `tests/mountain.test.mjs` scans (every mountain in 30 km). Distances along the trail in
  scripts are `L.trailLength(a, b)`, not a difference of `s`.
- **Warning signs**: `L.trailSigns(z0, z1)` lists them (`s`, `x`, `z`, `dir`, `severity`, `bend`; `node tools/where.mjs sign`):
  hairpins' at s 851 (right) and 928 (left). `?z=845` puts the rider about 13 m before the first
  (`t.run(1.2, { speed: 6 })`); `t.signs.near`
  is what is being drawn. A metre of `z` is 2.5 m of trail on the mountain.
- **Landmarks**: `L.trailLandmarks(z0, z1)` lists them (`type`, `s`, `x`, `z`, `y`, `dist`); `L.landmarkAt(j)`
  is the one in half slot j (1 water tower s 269, 2 barn 508, 4 TV tower 1003, 7 power line 1835,
  9 fire lookout 2336, 11 turbines 2850). Ride up to one with
  `const lm = L.landmarkAt(4); t.sim.reset(L.trailAhead(lm.s, -60)); t.chase.snap(t.sim); t.run(1.5, { speed: 6 })`:
  tall ones only fit in the picture from 40 m and more back. The TV tower from afar: `?z=400`
  (the first meadow, 620 m off). `t.landmarks.near` is what is drawn now; `t.landmarks.group.visible = false`
  for a before / after of draw calls. The red lights blink on game time (`t.run` advances it).
- **Berms and pump tracks**: `L.trailBerms(z0, z1)` lists bermed bends (`s0`, `s1`, `apex`, `radius`,
  `dir`, `outside`, `height`): `node tools/where.mjs berm` for positions. `L.trailPumps(0, 5000)[0]` is the first pump track (`a` 1298, `b` 1468,
  `circuit`, `sign`); `L.pumpParameter(p, u)` is the trail parameter u metres of trail into it
  (sign 23, spur 30, first roller 36, table-top about the middle). On the wall: put the board
  there (`t.sim.x`, `.z`, `.y = .fy = .groundY = L.surfaceHeight(x, z)`, `t.chase.snap(t.sim)`) and
  `t.run(0.3, { input: { thr: 0.3, steer: 1 } })`; `t.sim.bank` is the surface's roll under it,
  `t.sim.pump` what pumping is giving. The circuit: `L.circuitPoint(c, t)` is its centre line t
  metres round (`x`, `z`, `yaw`); from above,
  `t.view([c.x - c.tx * 30, c.level + 26, c.z - c.tz * 30], [c.x, c.level, c.z])`. With friends
  along and the player on the circuit their `buddy.state` is `pit`. Rollers hardly show from the
  chase camera on a flat-lit day: look at them from above or along a low sun.
- **Tutorial signs**: `L.tutorialSigns()` (LEAN, STEER, JUMP, BONK, 32 m of trail apart: see `L.tutorialSigns()[i].s`); start a run
  about 8 m before a sign (`?z=<s - 8>`) and `t.run(0.6, { speed: 2.5 })` to see it from the chase
  camera. `L.tutorialRock()` is the rock the BONK sign is for (the fourth on the tread, s 114.9).
- **Workshop**: `t.workshop.open()` switches to it and draws one frame (it returns the resting
  pose found: `{ angle, touches, gap }`, expect the bumper touching at about 0.36 rad);
  `t.workshop.setRail('#8fdc2a')` (or `'character'`), `t.workshop.setBumper('#ff7a1a')` and
  `t.workshop.orbit(yaw, pitch)` (yaw 0 is straight in front, +-1.2 at most) each draw a frame
  too, so they work with the loop stopped by `?frames=3`. Colours must be palette hexes
  (`PALETTE` in `boardstyle.js`). `t.workshop.style` and `.state` read back; `.close()` returns.
  These save to `tf-board` like a real pick: clear it afterwards
  (`localStorage.removeItem('tf-board')`) if other shots should show the default board.
  Check 844 x 390 and 874 x 292: the panel must not clip.
- **Skills features** (seesaw, skinny, drop, log ride, wave): `const S = await import('/src/world/skillplan.js');
  S.trailSkills(0, 7000)` lists them (`kind`, `s`, `side`, `L`, `hw`, `x0`, `z0`, `yaw`, `y0`, `sign`): `node tools/where.mjs skill` for positions
  (all on the centre line; `t.skills.near` is what is drawn). `S.skillPoint(f, u, w)` is the world point u
  metres along feature f and w across (+ the rider's left). Put the board on one:
  `const p = S.skillPoint(f, 2, 0); const s = t.sim; s.x = p[0]; s.z = p[1]; s.yaw = f.yaw; s.y = s.fy =
  s.groundY = L.surfaceHeight(s.x, s.z); s.v = 3.5; t.chase.snap(s); t.run(0.25, { input: { thr: 0.25, steer: 0 } })`
  (`t.sim.deck` is then the feature; the seesaw's plank follows the board: u 1.2 is the near end down,
  u 4.6 the far end). From the side, as the trail sees it: `const c = S.skillPoint(f, f.L / 2, 0).slice(),
  e = S.skillPoint(f, f.L / 2 - 2, 8).slice(); t.view([e[0], f.y0 + 1.7, e[1]], [c[0], f.y0 + 0.5, c[1]])`.
  From the trail with its sign: `t.sim.reset(L.trailAhead(f.s, -(f.L / 2 + 24))); t.chase.snap(t.sim);
  t.run(0.5, { speed: 4 })`. `t.skills.built` is what is drawn (`entry.pivot` a seesaw's plank,
  `entry.slope` its tilt); `t.skills.group.visible = false` for a before / after of draw calls.
  The chase camera hides what is straight ahead: on the line of a skinny you see little of it.
- **Steep drops**: `L.trailSteepDrops(z0, z1)` lists them (`s` the lip, `h`, `len`, `end`, `heading`):
  `node tools/where.mjs steep`. Friends at the lip: `const d = L.trailSteepDrops(0, 2000)[0];
  t.sim.reset(d.s - 75); t.friends.place(t.sim); t.chase.snap(t.sim);` then step
  `t.run(0.1, { speed: 6, render: false })` until `t.sim.z > d.s - 16` and `t.run(3, { speed: 0 })`:
  both should be standing (`slot.buddy.ponder.phase === 'wait'`), 2.4 and 6 m short of the lip,
  about 0.9 m either side of the centre line. Leave the player stopped for 12 s more and they roll in
  one after the other. From below: `t.view` from 13 m beyond the lip looking back at it. The
  autopilot (`speed:`) brakes for the lip like the friends; use `input: { thr, steer: 0 }` to send it.
- **Long steeps**: `L.trailLongSteeps(z0, z1)` lists them (`s` the lip, `len`, `end`, `grade`, `ruts`,
  `a` / `b` the footprint); `node tools/where.mjs long` for positions
  (start about 60 m short: `?z=<s - 60>`). On the face:
  `t.sim.reset(L.trailAhead(d.s, 1)); t.chase.snap(t.sim); t.run(2.2, { speed: 3.2 })` (`t.sim.rut`
  is how far down a groove the wheel is). From below, looking up the ruts: `t.view` from
  `L.trailAhead(d.s, d.len + 6)` at 1.7 m toward `L.trailAhead(d.s, 2)`. `t.ruts.built` is the strip
  being drawn (`t.ruts.group.visible = false` for a before / after). The LONG STEEP sign:
  `L.trailLongSigns(z0, z1)`. Friends at the lip: as for steep drops.
- **Wildlife**: `t.wildlife.fauna.active` is who is awake (`species`, `state`, `sub`, `x`, `z`,
  `dr` = metres to the nearest rider); `t.wildlife.stats` is `{ awake, shown }`. The world's own
  are listed by `(await import('/src/world/fauna.js')).faunaBetween(z0, z1, density)` (Low keeps
  density 0.6: the first are a buck at `z=185`, a squirrel at `232`, two deer in the meadow at
  `572` and a bear on the mountain at `983`; High adds three deer at `392`). To see one as the
  player would, ride up to it: step `t.run(0.1, { speed: 6.5, render: false })` until
  `t.wildlife.fauna.active.find((a) => a.species === 'deer').state === 'flee'`, then draw a frame.
  Animals react to the player's distance (`a.dr`), not the friends'.
  For a picture put one down yourself: `t.wildlife.clear(true)` sends the world's own away, then
  `t.wildlife.spawn('deer', t.sim, 15, 5, { state: 'graze', buck: true })` stands one 15 m of
  trail ahead and 5 m to the +x side (the LEFT of the screen heading +z), pinned in that state
  (`graze | look | walk`, bear `amble | sniff | rear`, squirrel `sit | scamper | dig`, rabbit
  `sit | nibble | hop`, fox `trot | look | sniff`, turkey `peck | walk | look`, bigfoot `stand | look | amble` (`fauna.bigfootBetween` lists the world's few), or `alert` /
  `flee` for any); `{ pin: false }` lets it live (step with `t.run` and watch `state`).
  `t.wildlife.fauna.place(species, x, z, opts)` takes world coordinates (a hawk: `{ r, alt }`).
  At 844 x 390 a deer 15 m from the camera is about 40 px tall and a squirrel 15 px: crop and
  enlarge the PNG (`sharp(...).extract(...).resize(...)`) before judging a silhouette, and use
  `t.view` from 5 m for the model itself. The chase camera hides whatever is straight ahead.
- **Trail traffic** (hikers, bikers, kids, onewheelers, rangers): `t.passersby.passersby` is the logic
  (`agents`: `kind`, `mode`, `s`, `d`, `v`, `state`; `encounters`; `enabled` = the director,
  `postsOn` = rangers by the trail). Set both false for a clean picture, then
  `t.passersby.force(kind, mode, dist, opts)`: kind `hiker | biker | kids | onewheel | ranger`, mode
  `oncoming | ahead | overtake | post` (`ranger` is `post` only), `dist` metres of trail from the
  player (behind for `overtake`); opts `{ count, karen: true, truck: true }`. Step
  `t.run(1 / 30, { speed, render: false })` until the leader is where you want it (ground distance to
  `t.sim`; for an overtake, until it is a few metres ahead), then `t.run(1 / 60, { speed })` to draw.
  At 844 x 390 a person 6 m from the player (10 m from the camera) is about 45 px tall: shots at
  10 m and more show little. Subtitles: set `#air`'s transition to `none`. For a close look, put
  them down with `v0 = 1e-4` and `t.view` from 3 m. `t.passersby.stats` is `{ shown, alive }`;
  `(await import('/src/world/passersby.js')).postsBetween(z0, z1)` lists the rangers and waiting
  hikers (the first ranger at s 926, with a truck at 1595).
- **Trail features**: first root mat `z=26`, rocks on the tread at `z=36.3` (13 cm, the first),
  `61` and `73.5` (17 cm), drops at `z=86`
  (0.5 m), `192` and `298` (0.8 m), a rock garden from `z=510`. In the dev server
  `const L = await import('/src/world/land.js')` gives `L.trailObstacles(z0, z1)` and
  `L.trailDrops(z0, z1)`. `t.run(s, { input: { thr, steer, jump } })` or
  `{ jump: (sim, t) => bool }` presses the jump button.
- **Useful places**: `z=0` aspen grove, `z=300` the first water tower's clearing (open ground from about 175 to 365), `z=700` leaf litter,
  `z=1560` pine stand, `z=1600` meadow with flowers.
- **Culling and buffer sizes** (after touching `forest.js` / `groundcover.js` update code or
  draw ranges): `node tools/cullcheck.cjs high` must report `missingOnScreen: 0` and no
  `fill` near 1.
- **Draw calls / triangles**: `const i = t.renderer.info; i.autoReset = false; i.reset(); t.run(0.05); [i.render.calls, i.render.triangles]`.

## 3. Read the console lines `shotset.cjs` / `shot.cjs` print

Shader compile errors and `[pageerror]` lines appear there. A patch that silently failed
logs "… patch did not apply".

## 4. Say what you could not check

Frame rate on real hardware, audio, touch and gamepad input can't be exercised here. Tell
the owner which of those a change touches, and that it is untested.

## 5. Report what was observed, not what should be true

Keep four kinds of claim apart, each with its evidence:

```
Ran:         <command> -> <its summary line>   (e.g. testsum: N passed, 0 failed)
Looked at:   <full PNG path> -> what it shows, one sentence each
Measured:    <number> by <how>, against <threshold or tolerance used>
Not checked: <frame rate / audio / touch / gamepad this change touches>; anything else not observed, and why
```

A test written but not run, a build that succeeded, or code that "should" draw something is not a
result. If a check could not run (tool missing, host blocked), say so; never fill the gap with a guess.
