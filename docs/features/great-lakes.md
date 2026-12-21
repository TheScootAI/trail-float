# Great lakes

The full write-up, moved verbatim from CLAUDE.md (its "Features" entry there keeps the rules that must not break). Paths are from the repository root.

A 7.5 to 8 ha lake lying across the route every 6.24 km; the trail rides round its end along the shore, past a dock, boats, birds and a cabin.
Code: `land.js` `greatLake(k)`, `world/lakeplan.js`, `world/greatlake.js`; `tests/greatlake.test.mjs`.

**Great lakes** (the owner, of the small lake: "I didn't feel like it was a lake. I thought it
was just a river for a short stretch. Leave that as it is and add a new large lake to go around
with the items"; `land.js` `greatLake(k)` / `trailGreatLakes`, `world/lakeplan.js`,
`world/greatlake.js`, pinned by `tests/greatlake.test.mjs`). The small `lake` place is untouched.
- **The honest limit.** The trail is `x = f(z)`: it cannot circle anything. What it does is
  what a shore path does at the END of a lake. The lake lies ACROSS the route (7.5 to 8.1 ha:
  about 390 m across the route by 200 to 250 m along it, so it fits one 520 m slot); the trail
  swings out to one side along the near shore (a leg 57 to 62 degrees off the z axis by design,
  under 70 measured), sweeps round the lake's end in one wide arc and comes back along the far
  shore. Measured on the 13 lakes of the first 80 km, on the composed trail, not the design:
  the arc (the stretch that keeps turning one way) turns 113 to 122 degrees and is 171 to 257 m
  of trail; its tightest point is 43 to 65 m radius depending on the lake (74 to 86 m by design;
  the line it is added to bends too); the tread follows the shore 7 to 12 m from the water for
  223 to 300 m with the lake on the inside all the way. (Those were the numbers before the shore
  bends, 2026-12-12: now the arc turns 113 to 122 degrees over 171 to 212 m, and either side of it
  an S on the leg and a tightened bend back, 21.6 to 24.9 m at the tightest, so the ride has no
  250 m without a bend under 30 m; the shore within 14 m for 249 to 321 m; the lakes 8.4 to 9.0 ha,
  their banks 14 m further out so the water follows the S. `straights.md`, "The bends".) The first (s0 3640): 115 degrees, 249 m,
  60 m radius at the tightest, 223 m along the shore, 7.7 ha, swinging out 135 m to the -x side;
  625 m of trail in its 500 m of z. (The test's bounds are a little wider than these.) It reads
  as riding round the end of a big lake, not as a lap of it.
- **Where.** Slot 7 and every twelfth after (`GL_FIRST`, `GL_EVERY`): `s0` = 3640, 9880,
  16120... exactly (no jitter), one every 6.24 km. It takes every second meadow's slot; slots
  1 to 6 are what they were, and the slot after a great lake is always a mountain.
- **The trail in the zone** (`s0 ± 250`, `GL_HALF`): the wander's two long swings give way to a
  cubic joining them at both ends (position and slope), its short wiggles are ironed out inside
  ±150 as on a mountain, and the detour is a bulge added to that line: a table (`g.X`, `g.D`,
  0.5 m) made by integrating a curvature profile along the trail (entry bend, leg, main arc,
  leg, exit bend, each eased into the next over `GL_RAMP` 30 m; since the shore bends one table
  each side, `g.sides`, with an S on the leg and the exit bend at 23 to 28 m), read with a cubic so `trailDX`
  is the exact slope of `trailX`. Per lake (seeded): side, arc radius, leg angle and length,
  lake length and width, island. Plain `nearestTrail` holds there (worst 0.1 m within 8 m).
  No bend is sharp enough for a sign (the shore bends included: none under 20 m) and none in the bulge has a berm; `wanderOnly` still calls it wander, which the minimum
  radius test keeps true, so riders do not slow.
- **The shore** is laid out in world space about `(xc, s0)` (`u` across the route, + toward the
  bulge; `v` along it): the trail's own line moved `GL_GAP` 7 m (to 11.5, wavering) to the
  inside, a wavering bank either side, a round far end, corners rounded (`rmax`), minus an
  island 60 to 115 m from the arc's apex. **The distance to the trail is a search along it, far
  too slow for `groundHeight`**: the signed distance is worked out once per lake on a 4 m grid
  (`glGrid`, about 46 ms in Node, once, when the lake first comes within range of the terrain;
  at 2 m it was 106 ms) and read bilinearly (`glWater`). `groundHeight` in the zone costs 1.0
  microseconds a call against 0.7 to 0.8 outside. Because the shore is built from the trail's
  line plus a gap, the tread can never be in the water.
- The tread is level along the shore, 0.8 m over the water (`flat` = [120, 128]); the level is
  midway between the land at the two ends of the zone, or a ramp was 22%. The place record has
  `side, xc, bulge, len, level, water, depth, island {x, z, r}, beach {x, z, r}, dock {s, x, z,
  ux, uz}, cabin {cx, cz, yaw, w, d, level}, fire {x, z}`. `waterAt` also writes `out.shelf`
  (the beach: bank and bed shelve at about 0.1 instead of 0.6 / 0.45, so a board can ride the
  wet edge), `out.isle` (the island is a mound whatever the land was) and `out.great`.
  `cabinDistance` covers the lake's cabin and its fire ring; `treeDensity` puts trees on the
  island and none on the sand or through the dock. The cabin is not in `trailCabins`.
- **The far-range rule for water.** `water.js` is a mesh per 32 m cell at 1 m a vertex: eighty
  draws and 160k triangles for a lake this size. A great lake is ONE sheet (`buildSheet`): 8 m
  blocks of two triangles where it is deep on every side, 2 m quads only in blocks the shore
  runs through. `Water.buildCell` skips cells where `out.great` is set.
  The two must never overlap (the material is transparent with no depth write). The sheet uses
  `makeWaterMaterial(true)`: calmer normals, a thin dark bank line instead of a broad one, sun
  glitter. **Fog decides what is seen**: on Low the haze has 80% of anything at 150 m, so the
  island and the opposite bay shore are kept inside about 115 and 180 m and the lake's length
  is left to vanish. `env.js` thins the haze by `LAKE_LIFT` 0.36 where `lakeOpen(x, z)` says
  open water is near (as `HAZE_LIFT` up a mountain, and no more, for the same reason).
- **The items** (`lakePlan(place)`, drawn by `GreatLakes`): a 17 m dock with a T head on posts
  to the bed and a lifebuoy at its foot, on the way in (58 m of trail before the apex); three
  rowboats (tied alongside, adrift, pulled up on the sand), a canoe adrift and two on a rack,
  a fishing boat at anchor with an angler, a sailboat going round the island; ducks and geese
  (19: four flocks paddling, three geese on the sand; they swim off or take to the water when
  the rider comes within 11 to 15 m, a nudge, nothing simulated); reeds and lily pads in the
  shallows away from the beach; a sand patch on the beach; a log cabin 13 to 15 m back on the
  outside of the trail on the way out, facing the water, with a fire ring, log benches and the
  canoe rack. `boatAt(b, t)` / `birdAt(f, i, t)` are pure functions of game time. Solids
  (`plan.solids`: dock posts and its landward end, the buoy post, the beached boat, benches,
  the fire ring, rack posts; plus the cabin's walls) are in `lakeCollide`, crash cause `cabin`;
  nothing solid is within 2 m of the centre line. Nobody rides the dock (no riding surface).
- **Drawing**: per lake the sheet, the sand, timber boxes and logs (the shared timber material),
  painted boxes, lily discs, hulls, sails, birds, and the cabin's meshes,
  each with a bounding sphere, built within 520 m of z and dropped beyond 600; what moves is
  about 60 matrices a frame, only within 330 m. One hull shape is stretched into every boat.
  Measured on Low (software GL, solo, shadow pass included) by hiding `greatLakes.group` and
  drawing the same frame again, coming up to the beach with the dock behind: +14 draw calls and
  +21k triangles (166 calls and 0.80M with, 152 and 0.77M without). Whole frames: mid-arc solo
  160 and 0.69M; with two friends arriving 217 and 1.10M; High with friends 256 and 2.07M.
- **Scan every lake, not the first**; compare place records by `k`, not identity (the cache evicts). Lessons from building it (history): `docs/lessons.md`, "Great lakes".
- Not verified here: frame rate on a phone; how the glitter and the haze read on a real screen.
  The chase camera looks along the trail, so the open water is to one side of the picture; the
  widest views are from the beach at the apex and on the way out past the cabin.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "I didn't feel like it was a lake. I thought it was just a river for a short stretch. Leave that as it is and add a new large lake to go around with the items" The small `lake` place stays as it was ("Leave that as it is"); the great lake is new, big enough to read as a lake, with things to ride past.
- **Why the trail rides round its END**: the trail is `x = f(z)` and cannot circle anything, so it does what a shore path does at the end of a lake ("The honest limit" in this doc).
- **The size** (7.5 to 8 ha, every 6.24 km): reason not recorded (the owner asked for a lake that reads as a lake, not a river).

## Rules that must not break (moved from CLAUDE.md)

Must not break: the shore is the trail's own line plus a gap, so the tread is never in the water; its distance field is baked once per lake (`glGrid`), never searched in `groundHeight`; the lake is ONE sheet and `water.js` skips `out.great` cells (they must never overlap); scan every lake.

Moved from CLAUDE.md 2026-12-03, full text: Must not break: the shore is the trail's line plus a gap (tread never in the water); its distance field is baked once per lake (`glGrid`), never searched in `groundHeight`; ONE sheet, `water.js` skips `out.great` cells; scan every lake.

Original CLAUDE.md text, before the 2026-12-03 trim (`;the rest in the write-up` boilerplate dropped everywhere):

```
Must not break: the shore is the trail's line plus a gap; distance field baked once per lake (`glGrid`); ONE sheet (`water.js` skips `out.great`); scan every lake.
```

Must not break (moved from CLAUDE.md): the shore is the trail's line plus a gap; distance field baked once (`glGrid`); ONE sheet (`water.js` skips `out.great`).

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Great lakes":

```text
(the owner, of the small lake: "I didn't feel like it was a lake. I thought it was just a river for a short stretch. Leave that as it is and add a new large lake to go around with the items".) `land.js` `greatLake(k)`, `world/lakeplan.js`, `world/greatlake.js`; `tests/greatlake.test.mjs`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Great lakes
(the owner, of the small lake: "I didn't feel like it was a lake. I thought it was just a river for a short stretch. Leave that as it is and add a new large lake to go around with the items".) `land.js` `greatLake(k)`, `world/lakeplan.js`, `world/greatlake.js`; `greatlake.test`.
Details: `great-lakes.md`.
