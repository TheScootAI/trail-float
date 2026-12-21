# Berms, pump tracks and circuits

The full write-up, moved verbatim from CLAUDE.md (its "Features" entry there keeps the rules that must not break). Paths are from the repository root.

Banked dirt walls on real corners (ridden by the bank law in the physics), and after each mountain a pump track of rollers with a closed circuit beside it.
Code: `land.js` `trailBerms` / `trailPumps` / `pumpCircuitAt` / `dirtDistance`, `physics.js` bank and `PUMP`; `tests/berms.test.mjs`.

**Berms and the pump track** (the owner: "Add a pump track section and some berms to ride up
on corners", then: a real BMX pump track is a closed circuit you lap over and over, pumping for
speed; `land.js` `trailBerms` / `bermStrength` / `trailPumps` / `pumpCircuitAt` / `dirtDistance`,
`physics.js` the bank and `PUMP`, pinned by `tests/berms.test.mjs`).
- **A berm** is a banked wall of packed dirt on the outside of a bend. Along the trail its
  height is a table of the trail parameter, signed by the side the wall stands on, built a
  256 m chunk at a time on a fixed 0.5 m grid from the trail's own curvature (a bend is a run
  tighter than 45 m; like sign chunks, a list never depends on how it was asked for). Across
  the trail it is one profile of `nearestTrail`'s `d` (on the outside of a bend the nearest
  point is unique): nothing 0.3 m inside the centre line, a parabola up to the crest 2.7 m out
  (`BERM_W`; the 0.97 m tallest is 26 degrees at the lip: the profile is 0.75 parabola + 0.25 smoothstep, so the crest is eased a little and a rider riding over it is not thrown; the pure parabola gave 1.2 to 1.8 m of air at 8 m/s at these heights (raised from 0.85 / 29.5 degrees at the owner's "a little higher")), 2.6 m down the back. `groundHeight` adds
  it, so the mesh, the physics and the plants have one shape; it also writes `out.q` (0 none,
  0..1 up the wall, 1..2 down the back) and `out.b` (its height here).
- **Taller, and through the whole curve** (2026-11-30; the owner: "The berms still need to be a bit taller
  and they do not go through the curve far enough. You need to be able to ride the berm through and out of
  the corners"). Heights went up 25%: the ordinary trail 0.6-0.97 m to 0.75-1.21 m, a pump track's bends
  0.98 to 1.22 m (the circuit's 1.0 m and a Sidewinder's 0.6 m are unchanged: pinned by measured lap times
  and wipe-outs). The crest is eased more (0.6 parabola + 0.4 smoothstep, was 0.75 + 0.25), which keeps
  the lip at 26 degrees: the old profile at 1.21 m was 31 and threw a rider 1.24 m off the top. The back
  is 3.3 m (was 2.6), so `BERM_REACH` is 6.0 m. Along the trail the wall now stands at full height from
  where the trail starts to bend (tighter than `BERM_EASE` 1/90 m, up to `BERM_EXT` 22 m before the tight
  part, at least `BERM_LEAD` 2 m) to where it is straight again after it, and grows over `BERM_RAMP` 11 m
  before that (never under 9 m, never faster than `BERM_RATE`, 0.97 m in 9 m: a 1.21 m wall takes 11.2 m)
  and dies away as long after. Before, it was full height only from 6 m into the bend to 6 m before its
  end. Measured over z 0 to 31200 (`trailBerms`): 165 to 155 berms (149 on the working branch of 2026-12-01, 146 since the first grand hill took three; 153 since the flow section at 522, `flow-section.md`: its nine in place of two) (10 dropped were remnants of 5 to 43 cm
  standing just before or after a bend whose own tight part had no room for a wall), mean height 0.75 to
  0.99 m, full-height stretch 11.4 to 28.5 m per berm, wall 24 to 45 m long, 47% to 79% of the tight part at
  full height (94% where nothing has the tread to itself within 12 m), 0.4 / 0.6 m before / after the
  bend at full height to 5.7 / 5.8 m. A wall ends where the trail really bends the other way (an S) and
  half way into the fade of a stretch that has the tread to itself (`bermAllowed`), with its full ramp
  before that, never cut off by that stretch's quicker fade. Same-side walls overlapping take the taller
  (max), and the table keeps the two sides apart (`bermSide(s, side)`; `bermStrength` is the +x wall less
  the -x one), so in an S's nearly straight crossover both walls stand and a rider carves off one onto the
  next. Skills features, which keep to bermless plains, went from 26 to 23 in z 0 to 31200.
- **Which bends** (`bermHeightFor`): on the ordinary trail a real corner (25 degrees and more,
  tighter than 32 m): four in five of those under 24 m, a third of the wider ones, 0.6 to
  0.97 m high by tightness. In z 0 to 31200 (measured 2026-11-29): 180 berms, 121 on the
  ordinary trail (52 on bends under 20 m, 39 at 20 to 24 m, 30 wider; 55 left, 66 right), about
  one every 250 m of ordinary trail, the first at s 481, 582, 674; 26 in the seven pump tracks and
  33 on the three Sidewinders. Since the brush runs (2026-11-30), which have the tread to themselves
  (`bermAllowed` reads `brushHold`): 167, 108 on the ordinary trail. (131 before the Sidewinder took two slots, 156 before the great
  lakes ironed five zones and the steep drops took their footprints: the one at s 320 is now a
  steep drop's run-up.) Every bend of a pump track has one (up to 0.98 m). None before `BERM_START` (130 m: the tutorial stretch is as it was), beside water,
  on a bridge, in a cabin's yard or in a steep drop's footprint (`bermAllowed`, from the place records: never call
  `bridgeOf` or anything else that samples the ground while a table is being built).
- **A mountain's hairpins have none.** Its tread is level across by rule
  (`tests/mountain.test.mjs` holds the tilt across the tread under 2 cm), and they are ridden
  at 4.5 m/s. A lower wall starting outside the tread would fit; not built.
- **The bank in the physics** (`BoardSim.cross`, `.bank`): the cross slope under the wheel
  (0.3 m either side, tangent, + where the ground rises toward board +X, clamped to
  `BANK_MAX` 0.7 = 35 degrees, with a dead band of 0.05 so the tread's own 5 cm dish does
  nothing). Grip on the flat tread is still `A_LAT_TRAIL` 6 m/s^2. On a bank of tangent t (less
  the dead band) behind the turn the surface holds `g (mu + t) / (1 - mu t)` with mu = grip / g,
  the banked-turn law: g * t more for a small bank, 10 m/s^2 half way up a full wall, about
  18 at a 30 degree lip. (The first version added g * t only: a 7 m circuit turn could not hold
  the 9 m/s a little lean gives.) Turning up a slope the tyre has less (never under half).
  A rider who is not steering is drawn downhill at `SIDE_PULL` 0.25 of it (under 1.5 m/s^2).
  Carving scrub counts only the part of the turn the tyre makes. A wall is tread
  (`onTrail` 1 up to its crest), and the board is drawn rolled with the surface (`board.js`).
  `sim.lean` (rider pose, camera roll) is unchanged: it is still atan(latAccel / g), clamped.
- **The sign decision.** `SIGN_RADIUS` is defined on the flat tread and stays: a sign warns of
  a bend, and the centre line of a bermed bend has no bank to speak of (the wall begins there),
  so the sign does not lie; the berm is the reward for riding wide. 7 of the 10 signed bends
  off the mountains have berms (counted on the earlier layout). Measured on five bermed bends of 16 to 18 m with the speed held
  at 11 m/s (as fast as the board went then; it now reaches 13.4 before the nose drops): the autopilot on the centre line turns at 5.3 to
  5.9 m/s^2 and runs 0.5 to 0.7 m wide (the tread's edge is at 0.8); a rider steering for a
  line 1.5 m up the wall turns at 9.1 to 10.4 and holds 1.7 to 2.1 m out, under the crest.
  At 12 m/s the centre line is off the tread (0.8 to 1.2 m) and the wall still holds on three
  of the five. The autopilot's own worst over 20 km flat out is unchanged: 0.72 m.
- **Pump tracks** fill the gap after each mountain (the half slot landmarks leave empty): the
  zone runs from 8 m past the mountain's zone for up to 170 m of z (`makePump` reads the next
  place's reach; under 130 m of room there is none). The first is at s 1298 to 1468, 1.9 km of
  trail in, then every 3120 m of z (about 4 km of trail) except where a Sidewinder has taken the
  mountain (a 6240 m gap): seven in z 0 to 31200 (s 1298, 7538, 10658, 13778, 20018, 23138, 26258;
  ten before the Sidewinder), 182 to 201 m of trail each. Inside, the wander's short wiggles give way to an S,
  `x = sweep + (1 - e) wiggle + e * amp * sin(W (z - zc))`, whose period (52 to 72 m) and hand
  are searched for per zone, in a seeded order, so that no bend is tighter than 17.6 m
  (`PUMP_RADIUS`): no warning signs, and `trailSpeed` stays Infinity, so friends and
  autopilots ride it like ordinary trail. Five of the seven keep it and six keep 17.3 m (radii
  18.4, 17.6, 18.5, 18.2, 17.4, 15.4, 17.6); where the
  wander itself turns tighter under the zone's ramps (the one at s 23138: 15.4 m) the gentlest
  candidate is taken and its two sharp bends get their ordinary signs. Where the long sweep is itself a bend one way, the berm
  turns are all that way.
- **What is on the tread** is laid out in metres of trail (`p.U`, an arc-length table), not in
  s: a run-in of 36 m (the sign at 23 m, the circuit's spur at 30), 14 to 18 rollers 7.4 to
  9.3 m apart and 0.36 to 0.44 m high (seeded), a table-top 0.5 m high in the middle (3.5 m
  up, 4 m across, 3.5 m down) where the S runs straight, 12 m of run-out. A roller's crest
  lifts a board off at 8.5 to 10.5 m/s (v^2 * curvature = g): none at 7 m/s, hops of under
  0.2 s at 10. Rollers are in the trail profile (the mesh's 0.5 m vertices near the camera
  resolve an 8 m wave; rocks need the two-halves approach, these do not), but only across the
  tread: beyond 1.2 m from the centre line the ground eases back to where it would lie without
  them (`ROLLER_SIDE`), so each stands up as a mound of dirt. No rocks, roots, kickers or drops
  (`ordinary` is 0), trees cleared 7 to 18 m either side (`pumpOpen`).
- **The zone's grade.** A mountain's foot is anything but level (12% in places) and rollers on
  a climb stop a rider dead, so in a zone the profile is the lie of the land evened over about
  +-66 m (`PUMP_EVEN`; ordinary trail +-40 m): 0.7 to 7.3% end to end over the seven zones. One
  straight line from end to end was tried: it left the tread in cuttings with banks over 1 in 1.
- **Pumping** (`PUMP` 2.4 in `physics.js`, `sim.pumping = false` turns it off for measuring).
  Coasting gravity is symmetric, so rollers alone give nothing. On the down face of a
  roller-sized bump the rider drives the board down it: `PUMP * g * face` more, where `face` is
  the slope over 1.2 m either way (a kicker's short back hardly registers) less the grade over
  4 m either way, capped at 0.16; only on tread, not while leaning back, not on grades over
  13%, fading from 6.8 m/s to nothing at pushback speed (it never pumps anyone into the beep).
  The ordinary trail's roller stretches (0.26 m) get it too: a steady 0.3 lean over 1.5 km
  averaged 7.65 m/s against 7.46, pumping 9% of the time. It works riding switch (tested).
  Measured: through the first pump track a 0.25 lean averages 7.9 m/s against 6.5 without
  pumping; a neutral rider entering at 6 m/s is carried through (3.2 to 7.5 m/s) where one who
  does not pump stops after 50 m. Eight of the ten zones of the earlier layout carried a neutral
  rider through; the two that climb (5.4 and 7.3%, s 26258 and 13778, both still there) stop them
  on the run-in, before the rollers begin. Not re-measured on the seven.
- **The circuit until 2026-12-05** (`circuitOf`, `CIRCUIT_LAP` 86 m then; now the owner's size, next bullet): beside each run-in, a stadium of two 21 m
  straights with three 0.4 m rollers each and two 7 m radius turns with 1.0 m walls (34
  degrees at the lip), joined to the trail by a spur. Its centre line keeps 9.5 m from the
  trail's; of 24 ways it could lie (either side, three distances, four along) the one that
  moves least earth is taken (cut 2 to 5 m against the lie of the land over ten). Its
  ground is level (a pad tilted with the trail's grade was tried: a neutral rider stalled on
  the uphill straight), at the height of the tread where the spur leaves it, so the spur is
  level too. The spur slants forward into the near straight, which is lapped the way the trail
  runs (so circuits on the two sides of the trail turn opposite ways), and meets it in the
  trough after the first roller. `groundHeight` blends it
  in everywhere beyond 2 m from the trail's centre line (the trail's own tread is untouched:
  tested), and `out.d` is the distance to the nearest tread of either, so the terrain shader
  paints it and the physics rides it as tread with no other change. Laps, measured with a
  steerer that aims a little way round the centre line: a neutral rider settles at 18.1 s
  (4.8 m/s) on pumping alone, and without pumping stops inside the first lap; lean 0.2 laps
  in 11.7 s (7.4 m/s) riding 1.7 m up the walls at 24 degrees and 13 m/s^2, against 15.5 s
  (5.6 m/s) without pumping; lean 0.3 in 10.8 s (7.9 m/s); lean 0.4 in 10.6 s (8.1 m/s, 2.5 m
  up the walls, hopping the rollers). From lean 0.5 (9.7 m/s on the straights) the rider goes
  over the top of a turn most laps, lands on the grass and carries on; at full lean that ends
  in a wipe-out within three laps. All ten spurs of the earlier layout were ridden in at 5 m/s: no air, on tread.
- **The circuit at the owner's size** (2026-12-05). The owner made a section in the trail editor
  (`"world":[{"kind":"pumpCircuit","op":"edit","scope":"all","params":{"radius":14,"straight":36,"rollerHeight":0.52,"berm":1.3}}]`),
  after "In my test rides until I save it and show it to you to make the updates to the real one.  all pump tracks
  should update when I change one.", and asked: "so if I give you this, can you make the pump tracks this big?"
  Those are now the world's own (`land.js` `CIRC_R` 14, `CIRC_STRAIGHT` 36, `CIRC_ROLLERS` 3, `CIRC_ROLLER_H` 0.52,
  `CIRC_BERM` 1.3; `CIRCUIT_LAP` 160.0 m; the wall grows over `9 * 1.3` = 11.7 m; `sections.js` `WORLD_KINDS`
  defaults follow, so the editor's sliders, "Reset to the world's own" and an edit's absent params are the new size).
  The bullet above is the 7 m loop it replaced (kept as history; `CIRC_OLD` is still the last fallback).
  - **Siting.** Every circuit is now sited by the rules the editor's edits used (`siteCircuit`): eight places along
    (`CIRC_FWD`), off water, cabins and landmarks, the spur meeting the near straight in a trough at about 37
    degrees (never squarer than 50); both sides, the least earth moved. Where the owner's size does not fit,
    `CIRC_TRIES` takes the same shape with shorter straights (down to 12 m), then smaller turns half a metre at a
    time, then the old loop. Measured at the seven (z 0 to 31200): s 1298, 7538, 10658, 20018, 23138, 26258 have
    it whole (lap 160 m); **s 13778 has 14 m turns and 34 m straights** (lap 156 m: the room 12 to 78 m into the
    zone). Sides as before (all -1 but s 23138, +1), so the PUMP TRACK signs did not move. Earth moved for the pads
    2.7, 5.7, 4.6, 4.2, 6.0, 4.4, 5.1 m (was 2.7 to 5.0); the steepest of the bank between pad and land is 46
    degrees (at s 20018; the old loop's worst was also 46, at s 26258), a grassy rise in the screenshots, not a
    cliff, and the ground steps under 0.3 m in 0.2 m everywhere (`tests/berms.test.mjs`): `CIRC_PAD` / `CIRC_BLEND`
    unchanged. Siting all seven: about the same time as before (one pass of `trailPumps`).
  - **Laps** (the tests' steerer, `tests/helpers.mjs` `lapCircuit`, six laps; the same at all seven, the 156 m one
    0.8 s quicker): a neutral rider rolls to a stop inside the first lap with or without pumping (the editor's
    `world-stall`: "it needs a little lean"; the 7 m loop carried one round at 4.8 m/s); lean 0.2 laps in 22.4 s
    (7.15 m/s, 16 mph), 0.34 m off the line, 15 degrees up the walls, no air, against 27.1 s without pumping; lean
    0.3 19.3 s (8.3 m/s); 0.4 17.3 s (9.3 m/s, 0.66 m off, no air); 0.5 16.2 s; 0.7 15.5 s (10.3 m/s, 1.0 m off);
    full lean reaches 11.3 m/s, is thrown off a roller's crest (0.52 m rollers 12 m apart lift a board at about
    11 m/s) and wipes out landing in the second lap (the 7 m loop at full lean flew about the grass for 25 s).
  - **Beside the rest** (checked at all seven): the world differs from the 7 m loop's only in the pump zones (40 m
    windows z 1280-1400, 7520-7640, 10640-10760, 13760-13880, 20000-20120, 23120-23240, 26240-26360: ground, trees,
    plants, dirt, skills and boulder keep-offs, animals' `blocked`, signs, berms); no list of things along the trail
    changed (skills, beams, boulders, posts, every `trail*` list) but two turkeys inside the first zone, which moved
    3 m. Nothing but the zone's own PUMP TRACK sign stands within the pad and its blend (15.5 m of the centre line),
    no water, cabin, landmark, boulder, skills feature or berm jump; the trail's berms keep out of it as before
    (`bermAllowed`: the one at s 26329, 1.2 m, stands at the blend's very edge, as it did by the 7 m loop). A
    circuit's footprint now begins at the zone's start (it reached from 12 m in), still inside `pumpNear`.
  - Tests: `tests/berms.test.mjs` (the size at each, laps, no step, animals 4 m outside the line),
    `tests/worldedit.test.mjs` (re-pinned hashes, with the windows above in its comment), `tests/editor-*.test.mjs`.
    Not checked: how a 160 m lap feels on a phone.

- **Beside the rest.** A steep drop never stands in a pump track (`makeSteep` treats the zone
  as taken): the ten that stood in the gap after a mountain moved on (the first from s 1345 to
  1712) and two found no room, 28 in 31 km instead of 30 at the time; since the Sidewinder took
  two slots it is 26 in z 0 to 31200, the longest gap 2616 m. Great lakes
  come before a mountain, pump tracks after: never the same gap. Wildlife's `blocked` has the
  circuits (8 m round the oval, the infield, the spur) and the berm walls, `noGo` the circuits.
  `forest.js` plants nothing in a circuit or on its spur. Pinned at the end of
  `tests/berms.test.mjs`.
- **Friends wait** (`buddy.js` state `pit`): while the player is off the trail inside a circuit
  (`pumpCircuitAt`) each rides to the trail by the spur (`c.wait`) and stops; they never enter.
  A wipe-out inside respawns the player on the trail (`respawn` is the nearest trail point).
- **Look.** `terrain.js` has an `aBerm` attribute (q, height): a wall is the tread's dirt a
  shade darker with a pale lip along the crest, and a roller's sides are the same dirt. Grass,
  props and trees keep off through one predicate, `dirtDistance(x, z, nt)` (distance to the
  nearest tread, 0 on a wall or a roller's side), used by `groundcover.js` and `forest.js`.
  The brown PUMP TRACK sign is the fifth column of the sign atlas's second row (`pumpSigns`,
  its post hittable through `signCollide`); it is not in `trailSigns`.
- **Cost.** Low, solo, software GL: 166 to 181 draw calls and 0.72 to 0.84M triangles along the
  first pump track, against 125 to 170 and 0.54 to 1.12M at three ordinary spots: no new
  meshes but the sign. `groundHeight` in Node: 1.4 microseconds on ordinary trail (1.2 before:
  a zone lookup in `trailX`, a table lookup), 3.1 in a pump zone. A physics step samples the
  ground twice more for the bank, and four more times on a slope on tread for the pump.
- **Check every zone, not the first** (`trailPumps(0, 31200)`); tests of a wall must pick bends whose tread has no kicker, drop or rollers (`smoothTread`). Lessons from building it (history): `docs/lessons.md`, "Berms, pump tracks and circuits".
- Not checked on a phone: how the bank and the pump feel, frame rate. Not built: a start gate
  or bench at the circuit, berms on hairpins, a control for pumping (it is automatic).

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "Add a pump track section and some berms to ride up on corners"; then "a little higher"; then "The berms still need to be a bit taller and they do not go through the curve far enough. You need to be able to ride the berm through and out of the corners" (0.75 to 1.21 m, full height from before the bend to after its exit); then, with an editor section, "so if I give you this, can you make the pump tracks this big?" (`CIRC_*`).
- **Tried and rejected**: a straight line from end to end of a pump section (it left the tread in cuttings with banks over 1 in 1); a pad tilted with the trail's grade (a neutral rider stalled on it): the pad is level.
- **Why the crest is eased more** (0.6 parabola + 0.4 smoothstep): the old profile at 1.21 m threw a rider 1.24 m off the top; the eased one keeps the lip at 26 degrees.

## CLAUDE.md's rule line before 2026-12-02 (kept verbatim; tightened there to make room)

Must not break: berm tables are built on a fixed grid from place records only (never call `bridgeOf` or anything that samples the ground while building); a wall grows over 9 m at least and no faster than `BERM_RATE` (`docs/lessons.md`) or it is a kicker; an S's two walls end where the trail really bends the other way (both stand in the crossover: `bermSide`); no berms on a mountain's hairpins; check every zone (`trailPumps(0, 31200)`).


## Rules that must not break (moved from CLAUDE.md)

Must not break: berm tables come from place records on a fixed grid (never `bridgeOf` or the ground while building); a wall grows over 9 m or more and no faster than `BERM_RATE`, or it is a kicker; an S's two walls end where the trail really bends back (both in the crossover: `bermSide`; but in a flow section: `flowWall`); none on a mountain's hairpins; check every zone (`trailPumps(0, 31200)`).

Must not break (moved from CLAUDE.md): berm tables come from place records on a fixed grid (never `bridgeOf` or the ground while building).

## CLAUDE.md's opening line before 2026-12-05 (kept verbatim; the berm heights it named are in "Taller, and through the whole curve" above)

(the owner: "Add a pump track section and some berms to ride up on corners", then a closed circuit to lap; berms raised at "a little higher"; then "The berms still need to be a bit taller and they do not go through the curve far enough. You need to be able to ride the berm through and out of the corners": 0.75 to 1.21 m, full height from before the bend to after its exit.) `land.js` `trailBerms` / `trailPumps` / `pumpCircuitAt` / `dirtDistance`, `physics.js` bank and `PUMP`; `tests/berms.test.mjs`.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Berms, pump tracks and circuits":

```text
(the owner: "Add a pump track section and some berms to ride up on corners", then a closed circuit to lap; berms raised at "a little higher"; then "The berms still need to be a bit taller and they do not go through the curve far enough. You need to be able to ride the berm through and out of the corners"; then, with a section made in the editor, "so if I give you this, can you make the pump tracks this big?": `CIRC_*`.) `land.js` `trailBerms` / `trailPumps` / `pumpCircuitAt` / `dirtDistance`, `physics.js` bank and `PUMP`; `tests/berms.test.mjs`.
Details: `docs/features/berms-pump-tracks.md`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Berms, pump tracks and circuits
(the owner: "Add a pump track section and some berms to ride up on corners", then a closed circuit to lap; berms raised at "a little higher"; then "The berms still need to be a bit taller and they do not go through the curve far enough. You need to be able to ride the berm through and out of the corners"; then, with a section made in the editor, "so if I give you this, can you make the pump tracks this big?": `CIRC_*`.) `land.js` `trailBerms` / `trailPumps`, `physics.js` `PUMP`; `berms.test`.
Details: `berms-pump-tracks.md`.
