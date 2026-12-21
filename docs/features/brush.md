# Brush runs

The full write-up (its "Features" entry in CLAUDE.md keeps the rules that must not break). Paths are from the repository root.

The owner (2026-11-30): "We should have a section of trail that runs through bushes that are chest
high. This happens. A longish section too so we feel lost in it. Hard to tell what is coming up and
not a lot of room for error. Can just be smooth sailing through it through, no logs or rocks."

200 to 300 m of trail that winds between walls of bushes 1.2 to 1.6 m tall (the rider stands 1.74 m:
chest high), their leaves from 0.95 m off the centre line (the tread is 0.8 m either side). Code:
`src/world/brushplan.js` (where, how deep in a wheel is), `src/world/forest.js` `_brushRun` (the
bushes), `src/world/trees.js` (the `brush` prototype), `src/rider/physics.js` (`BRUSH_*`),
`src/rider/buddy.js`, `src/world/passersby.js`, `src/world/fauna.js`, `src/world/skillplan.js`,
`src/audio.js` (`_brush`), `src/hud.js`; `tests/brush.test.mjs`.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "We should have a section of trail that runs through bushes that are chest high. This happens. A longish section too so we feel lost in it. Hard to tell what is coming up and not a lot of room for error. Can just be smooth sailing through it through, no logs or rocks.": lost in it, little room for error, smooth sailing (no logs or rocks).
- **Why 1.2 to 1.6 m**: chest high on a 1.74 m rider, as asked; leaves from 0.95 m off the centre line so the 0.8 m tread stays clear.
- **The run length (200 to 300 m)**: "A longish section too"; the exact range: reason not recorded.

## A run

- **Record** (`trailBrush(s0, s1)`, `node tools/where.mjs brush`): `{ a0, ra, a, b, rb, b0, s, len,
  turn, grade }` in trail parameter. The bushes grow in from `ra` to `a` (`BRUSH_RAMP` 14 m of trail),
  stand whole from `a` to `b` (`len`, `BRUSH_LEN` 200 to 300 m of trail: as long as the room allows)
  and thin out to `rb`; the footprint `[a0, b0]` adds `BRUSH_CLEAR` 12 m of plain tread at each end.
  `brushStrength(s)` is 0..1 along it, `brushHold(s)` 1 on the footprint easing to 0 over
  `BRUSH_EASE` 30 m beyond it, `brushDepth(s, d)` how far past `BRUSH_FACE` (0.95 m) a wheel is,
  `inBrush(x, z, margin)` the field (`BRUSH_WIDTH` 7.5 m either side, ramps included).
- **In z 0 to 31200** (43.4 km of trail; measured 2026-11-30): 6 runs, whole lengths 203, 291, 238,
  244, 305 and 229 m (231 to 333 m of bushes with the ramps); `a` at s 2813, 6386, 9090, 18775,
  21456, 27641; 2.7 to 9.7 km of trail parameter apart; the first about 3.7 km of trail in. Each
  turns 3.3 to 4.7 radians along its length (bends of 17 to 40 m: you cannot see far round them);
  mean grade 2 to 8%, the steepest metre 18%.

## Where (the picker)

- **A run has the tread to itself**, as a steep drop does: `land.js` `ordinary(s)` is the least of
  its own value and `1 - brushHold(s)`, so across the footprint there are no rollers, kickers,
  ledges, rocks or roots and the tread is the lie of the land (`landLie` = `smoothBase`); taken as
  the least, so where its ease overlaps a place's or a steep's nothing jumps. `bermAllowed` reads
  `brushHold` too: no berm. Nothing else in the ground changes.
- So **the picker never samples the ground or the profile** (both read it back through `ordinary`)
  nor calls a landmark, sign, bridge, berm or pump-circuit function (each samples the ground or
  reads `brushHold`): place records, the steep drops and long steeps (records on `smoothBase`), the
  trail curve, `waterAt` / `cabinDistance` (place records) and `landLie`. `groupAt` throws if
  anything asks for a run while one is being laid out, so a breach of that rule fails every test.
- **Groups**: one run at most begins in each group of 8 place slots (`BRUSH_SPAN` 4160 m of trail
  parameter; its footprint may run on 600 m into the next), at least `BRUSH_SPACING` 2400 m after the
  end of the one before (so groups are laid out in order, like the skills features), never before
  `BRUSH_START` 1000 m. Each metre is plain when: the trail bends no tighter than 17 m (`BEND_MAX`:
  no warning sign can stand in it, and none within 70 m after it, `SIGN_AHEAD`), the lie of the land
  is under 20% over 4 m, water 25 m and a cabin 30 m away, and no record is near: a mountain's zone
  (250 + 30 m, and its pump track and sign after it), a great lake's (280), a Sidewinder's (half +
  40, its trailhead sign), a meadow (its `half`: open land, and the barn), a water place's level
  tread and bridge (`flat[0]` + 30), the power line in a stream's gap (110 m either side of the half
  slot), a steep drop's footprint and sign (54 before the lip, 60 after), a long steep's (12 m beyond
  it). The landmarks keep out by record: a tower's pad is 11 m and more from the centre line, a power
  line's pylons 14, turbines 40. Of the free sites the one scored best wins: longest, then bendiest,
  then flattest (`len / 50 + turn - 3 * climb / len`, plus a seeded nudge up to 0.3).
- **Cost**: a group is laid out the first time anything asks about it (the first `surfaceHeight` of
  a ride builds every group up to its start): 35 to 230 ms in Node per group (once per 5.8 km of
  trail; most of it `landLie`, cached per metre), the 7 groups of the first 31 km about 0.8 s. Not
  measured in a browser. `brushDepth` costs about 1.3 microseconds a call, `brushHold` 0.5.
- **Checked against the world before them** (every record of z 0 to 31200, dumped with and
  without): steep drops, long steeps, pump tracks, warning signs, landmarks (their `y` too) and
  bridges are exactly where they were. What moved, each near a run: 73 rocks and roots and 9 ledges
  (one, s 6711, is a ledge whose 30 m climb starts inside a run's ease), 13 berms (180 to 167),
  the trail profile within a run's footprint and ease, 2 animals, 3 ranger / Karen posts (in the
  cells that hold a run), and the skills features: 34 to 29, the five slots that hold a run found no
  other site, and the kinds came round differently after them (`docs/features/skills.md`).

## The physics (`physics.js`)

- `sim.brush` is `brushDepth(_g.s, _g.d)` (metres past `BRUSH_FACE`), `sim.brushRun` how whole the run
  is under the board. Soft: nothing solid, nothing in `colliders`, the leaves give way (`PUSH_GLSL`).
- A drag `BRUSH_DRAG` 0.9/s times the speed once the wheel is `BRUSH_FULL` 0.4 m in (eased in from
  the face): at 9 m/s 8 m/s^2 of braking, at 3 m/s about the motor's full lean. `rough` rises with
  it, sooner than off the tread elsewhere. On the ground off the tread the usual `ROLL_OFF` and grip
  apply too (`onTrail` falls from 0.75 m).
- **A wipe-out** (cause `brush`, HUD "Swallowed by the bushes", the ragdoll as for anything that
  stops the board; the camera rules as for any fall): deeper than `BRUSH_DEEP` 0.5 m faster than
  `BRUSH_CRASH` 6.7 m/s (15 mph). Ploughed into at 20 mph 15 degrees off the trail that comes within
  a second; drifted into at 10 mph it is heavy going (a quarter of the speed gone in under a second),
  never a fall. Within 0.7 m of the centre line nothing at all (tested at every run).
- The nosedive tests' "down" stretch is found outside the runs: at 31 mph the board strays half a
  metre off its line, and the bushes would end the test.

## Everybody else

- **Friends** (`buddy.js`): in a run the line they steer for (side plus the bend's cut) is held
  within `BRUSH_LANE` 0.05 m of the centre line (single file: at 20 mph a friend strays up to 0.75 m off its line in a 35 m bend), eased over the ramps, the bend's `cut` kept; they do not pull over to wait
  in one (they ride on out first); a friend just ahead of a quicker player (within `BRUSH_AHEAD` 9 m)
  keeps ahead of them: nobody passes in there. Tested at every run at 10, 15 and 20 mph: none falls,
  none further than 0.8 m off the centre line, none left behind. (Before the last rule, at 20 mph
  the player caught a friend and `separate` shoved it 0.55 m into the bushes.)
- **Trail traffic** (`passersby.js`): no encounter begins with a run within `BRUSH_HOLD` ahead of the
  player (320 m for an oncoming one, 700 for any other: one being caught up with or overtaking can
  take a minute to pass) or with its start in a run; `_pathOk` refuses a way through one;
  `spotFree` keeps anybody who does get there on the tread (|d| 0.9); no post stands within 30 m of a
  run (`postSpotOk`). Tested riding the first three runs with the director busy.
- **Animals**: `blocked(x, z)` includes `inBrush(x, z, 4)` (the one predicate).
- **Skills features**: `makeSkill` keeps 30 m beyond a run's footprint (plus half the feature).
- **Trees and ground cover**: no tree or ordinary bush is placed in the field (`tryPlace`), and
  `groundcover.js` puts nothing there (`spot`): no double planting, and the canopy stands back 7.5 m.

## The picture (`forest.js` `_brushRun`, `trees.js` `brush`)

- A prototype of its own, `brush`: ez-tree's Bush 1 (green ash leaves; Bush 2's are autumn yellow,
  and an impostor carries only a scalar tint, so recolouring would have gone yellow beyond the mid
  LOD) grown 1.4 m tall with fewer, coarser twigs and fewer, bigger cards (`brushTweak`). Full mesh
  3.0k triangles (5.0k with the first tweak), mid LOD 0.74k, shadow caster 0.26k; crown radius 1.2 m. It is drawn like every
  bush: wind sway, the rider's push, LOD0 / LOD1 / impostor cross-fades, shadows by where they fall.
- Five rows a side (`BRUSH_ROWS`), on a grid of the trail parameter hashed per bush (whichever cell
  asks, a bush is where it is; the cell's own random numbers are untouched): leaves from 0.95, 1.8,
  3.0, 4.6 and 6.0 m, steps of 0.9 to 2.6 m, scales 0.88 to 1.35 (the rows behind stand taller, so
  what is beyond is hidden too). Low: four rows, sparser behind the wall, the wall as thick.
  Over the ramps bushes are kept with the brush's strength and grow from 65% of their size.
- Tried and dropped: handing the brush prototype to its mid LOD sooner (0.75 of a bush's LOD0
  distance) cut 0.15M triangles on High but tripled the pop-in through a run on Low (popmeter
  forest 2199 px/m against 605 on the same 3 s): a small LOD0 range made the LOD0 / LOD1 band
  narrower than the camera's room between rebuilds.

## Measured (software GL, `?frames=3`, `renderer.info` reset before the frame; solo)

See `docs/measurements.md`, "Brush runs": about +17 to +27% triangles in a run (High 1.73M to 2.02M,
Low 0.76M to 0.89M at its middle), 5 to 7 fewer draw calls (no ground cover in the field); pop-in
through a run's entry 2.5 to 5 times the plain trail's, still a third of a percent of the screen per
metre at worst. Culling (`tools/cullcheck.cjs`, a copy pointed at its own
port): nothing missing on screen on Low and High, day and sunset, at z 6450 and 21580; the fullest
buffer the brush prototype's shadow casters, 64 to 71%.

## Sound

`Sound._brush` (`audio.js`): a band of noise (2.2 to 4 kHz) that swishes in and out with speed:
`BRUSH_SOFT` 0.014 on the tread of a run, up to `BRUSH_LOUD` 0.07 with the wheel in the bushes.
Measured with a copy of `tools/soundlevel.cjs` at 7 m/s: plain trail -18.0 dBFS all, -30.9 over
2 kHz; in a run on the tread -17.9 / -31.9; 0.4 m in the bushes -17.3 / -28.2 (peak 0.47, the grit
not buried). Nobody has heard it.

## Not verified here

Frame rate (software GL only), how it feels to ride, whether the corridor feels lost-in-it on a
phone, the rustle's sound. Not built: a sign before a run (a warning sign's look would be the
natural one), a toast on entering one.

## Summary moved from CLAUDE.md (2026-12-01, verbatim)

200 to 300 m of trail between walls of bushes 1.2 to 1.6 m tall, leaves from 0.95 m off the centre line.

## Rules that must not break (moved from CLAUDE.md)

Must not break: the picker never samples the ground (a run holds the tread through `ordinary`); skills, posts, animals and traffic keep off it in their own files; within 0.7 m of the centre line it costs nothing.

Must not break: the picker never samples the ground (a run holds the tread through `ordinary`); skills, posts, animals and traffic keep off it; within 0.7 m of the centre line it costs nothing.

Must not break (moved from CLAUDE.md): the picker never samples the ground; skills, posts, animals and traffic keep off it.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Brush runs":

```text
(the owner: "We should have a section of trail that runs through bushes that are chest high. This happens. A longish section too so we feel lost in it. Hard to tell what is coming up and not a lot of room for error. Can just be smooth sailing through it through, no logs or rocks.") `world/brushplan.js`, `forest.js` `_brushRun`, `physics.js` `BRUSH_*`; `tests/brush.test.mjs`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Brush runs
(the owner: "We should have a section of trail that runs through bushes that are chest high. This happens. A longish section too so we feel lost in it. Hard to tell what is coming up and not a lot of room for error. Can just be smooth sailing through it through, no logs or rocks.") `world/brushplan.js`, `forest.js` `_brushRun`, `physics.js` `BRUSH_*`; `brush.test`.
Details: `brush.md`.
