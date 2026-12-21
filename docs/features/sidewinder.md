# Sidewinder

The full write-up, moved verbatim from CLAUDE.md (its "Features" entry there keeps the rules that must not break). Paths are from the repository root.

The Sierra Sidewinder downhill rebuilt from its GPX: a two-slot zone of bermed switchbacks that only goes down, on the endless trail and as its own ride.
Code: `world/sidewinder.js`, `land.js` (Sidewinder), `course.js`; `tests/sidewinder.test.mjs`, `tests/sidewinder-course.test.mjs`.

**Sidewinder** (the owner: recreate "the best onewheel trail", the Sierra Sidewinder Trail near
South Lake Tahoe, from its GPX; then "Build it as a separate ride from the menu as well as a spot
you come to?"; `world/sidewinder.js`, `land.js` "Sidewinder", `course.js`, pinned by
`tests/sidewinder.test.mjs` and `tests/sidewinder-course.test.mjs`). A downhill: a zone of
switchbacks that only goes down, every one a berm.
- **The real trail** (`tools/data/sidewinder.json`, `node tools/sidewinder_profile.mjs`): 1416 m of track, 90.9 m down, 28 turns of 90 degrees or more in 11 groups; per-100 m grades in `docs/measurements.md`, "Sidewinder: what the GPX says".
- **What was copied and what was not.** The trail is `x = f(z)` and cannot double back, so the
  plan is NOT the real one turn for turn, and it runs along +z, not north-west. Copied: the
  elevation against distance along the track (`REAL` in `sidewinder.js`, every 20 m; `--table`
  prints it), the length and how often it turns. Built (the first, s0 4420; three in 31 km):
  1403 m of descent trail (1403 to 1424 over the three; the test holds it within 5% of 1416),
  exactly 90.9 m of drop, 11 hairpins (11 to 14) one every 135 m of trail (94 to 192), radius
  7.2 to 10.0 m at the apex (a real bermed switchback is nearer 4 to 6 m), legs up to 73
  degrees off the z axis. Built grade per 100 m against the real figures above: +2.6, +0.6,
  -0.7, -8.9, -5.0, -5.8, -12.1, -7.3, -8.7, -12.2, -3.5, -3.8, -14.1, -12.5: within 0.9 except the
  last 100 m, where the built tread eases out to level over `SW_OUT` 70 m and the track ends on
  a chute. The steepest metre is 20.4% (146 of 1404 m are over 15%); `SW_GRADE_MAX` 0.22 caps it
  and is not reached (the 30 m smoothing of the GPX already tops out near 20%). **The real
  grades were kept**, not eased: measured, the autopilot and two friends ride all of it at 3, 4,
  7 and 10.5 m/s with no overload and at most 0.6 m off the centre line (friends 1.2 m), so
  nothing needed lengthening. Where a hairpin falls on the profile is the geometry's doing, not
  the track's: the real turns come in clusters, the built ones are evenly spaced.
- **It is a mountain's zigzag with other numbers.** `mtnTrail`, `mtnLine`, `mtnBand`,
  `nearestOnMountain` read their numbers from the record's `g` (`MTN_G` for a mountain, `SW_G`:
  `SW_A` 58 m half width, `SW_P` 142 m a zig and a zag so hairpins are 71 m of z apart and
  P^2 / (4 pi^2 A) = 8.8 m radius, whole inside +-300 m, gone by +-420 `SW_HALF`); `mountainAt(z)`
  returns either kind of zone (`m.sw` marks a Sidewinder), so everything that already knew about
  switchbacks (`wanderOnly`, `trailSpeed`, the hairpin signs, landmark siting, `relief`) works
  unchanged. The zone is two slots of the place rotation long, its middle on the boundary
  between them (`s0 = (k + 0.5) * 520`), and the descent is inside +-360 (`SW_CORE`); the ring
  beyond is the level run-in and run-out. First tried at a mountain's own pitch stretched over
  +-510: 1803 m of trail, so grades scaled to 0.79 of the real ones. Shortening the zone until
  the trail was the real length was the better fit on every count.
- **The face** is `m.H`: at each z, the real elevation at the same fraction of the way down
  (`sidewinderProfile(length)`: the real grade smoothed over 30 m, eased in over 30 m of trail at
  the top and out over 70 m at the bottom, capped, the rest scaled so the drop is exactly 90.9).
  As on a mountain the ground across the band is the tread's own height at that z (`swGround`),
  so the tread lies on the hillside: gentle benches along the rows of hairpins, steep faces
  between.
- **The land does not come back up** (`datum(z)`, part of `baseHeight`). Everything beyond a
  Sidewinder lies lower by its `fall`: the drop, less what the hills do between its two ends
  (-82.3, -99.0, -76.1 m for the first three). It is a function of z alone, constant outside
  the zones, so every later place, pad and water level is simply built that much lower and
  nothing else had to know; inside the zone, off the band, it is the tread's height low-passed
  over 140 m of z, so the valley is one smooth hillside and the terraces are the trail's. A
  seamless loop back to the top is not possible (it would be a step), which is why the
  Sidewinder ride carries on into the endless trail instead of repeating. Nothing in the
  renderer assumes a height near zero (checked: sky, fog, water, culling are all relative).
- **Where.** On the endless trail: slots 8 and 9 (z 4000 to 4840; the trailhead 5.2 km of
  trail in, straight after the first great lake), then 32 and 33, 56 and 57 (`SW_FIRST`,
  `SW_EVERY` 24): it takes every fourth mountain and the stream after it. Slots 1 to 7 are
  what they were. In z 0 to 31200 (measured 2026-11-29 with `tools/where.mjs`): 7 mountains (10
  before), 7 pump tracks (10), 52 landmarks (60; 3 fewer TV towers), 83 warning signs, 26 short
  steep drops (28). The other sections' counts have been brought up to date. **The Sidewinder ride** (`setCourse('sidewinder')`) is the
  same world with one more in slots 1 and 2 (z 360 to 1200) and the rider started at its
  trailhead (`place.head`, z 380); after its bottom the ordinary rotation carries on (stream,
  lake, cabin, river, great lake, the endless trail's own Sidewinder at slot 8).
- **The course** (`src/course.js`): there is no menu pick any more (the owner: "Remove the option for endless ride and sidewinder.  It is always endless trail"): `pickCourse` always returns the endless trail and ignores an old saved `tf-course`; only a developer's `?course=sidewinder` still starts at the Sidewinder's top. The world is laid out from it, so `main.js` calls `setCourse` before anything samples the land; `setCourse` throws once the world has been sampled. The Sidewinder itself still stands in the endless trail (every fourth mountain).
- **The place record**: `type: 'sidewinder'`, `k` (the first slot; `placeAt(k + 1)` is the same
  object and `trailPlaces` lists it once), `s0, half, side, xc, head` (the start line), `top` /
  `bottom` (trail parameters of the descent's ends), `level` (tread at the top), `drop` 90.9,
  `length` (m of trail, top to bottom), `fall`, `hairpins: [{ s, x, turn, radius, banked }]`.
- **Berms**: every switchback has one (`bermHeightFor` returns `SW_BERM` 0.6 m inside a
  Sidewinder's core, `bermAllowed` 1), the ordinary berm table and bank physics, nothing new: 11
  walls on the first, 33 on the three. A mountain's hairpins still have none. **Lower than a
  pump track's walls (0.98 m now; 0.85 m when this was measured) on purpose**: the hillside falls away beyond a hairpin, and a rider who
  overshot one at 8 m/s (half a radian off the line, nobody steering) was thrown 1.6 m up off a
  0.85 m crest and wiped out landing at 5 hairpins of 33; at 0.7 m 2 of 33; at 0.6 m none, 1.0 m
  of air at most (a mountain's bermless hairpin: 0.13 m). Measured 1.8 m up the wall at 9 m/s:
  6.5 to 12.2 m/s^2 against the flat tread's 6. The autopilot and friends keep to the centre
  line and still slow to about 4.5 m/s for each hairpin (`trailSpeed` knows nothing of banks);
  a player riding wide has the wall. The fastest a person can carry a hairpin on its wall was
  not measured. `berms.test.mjs` sets a Sidewinder's zone aside like a mountain's (its own
  rides assume level ground beyond the wall); `sidewinder.test.mjs` rides these.
- **Signs**: the hairpin warning signs as on a mountain (11 on the first, the way the autopilot
  turns: tested), and a trailhead sign `TRAILHEAD_LEAD` 25 m past `head` (`trailheadSigns`,
  kind `trailhead`, a tutorial-sized brown panel: a switchback pictogram, SIERRA SIDEWINDER,
  "DOWNHILL · 300 FT", "BERM SWITCHBACKS"; the sixth column of the atlas's top row, `ATLAS_W` is
  seven cells, with the LONG STEEP sign in the seventh; solid through `signCollide`). `main.js` toasts at the trailhead ("Sierra
  Sidewinder · 298 ft down in 0.9 mi · 11 switchbacks") and at the bottom.
- **Look: Tahoe.** `granite(x, z)` is 1 on a Sidewinder's hillside. `biome` goes to
  `GRANITE_BIOME` -3 there (all pines; `terrain.js` reads a biome that low as granite and paints
  the ground pale grey, leaving the tread its warm dirt a fifth brighter: with the first tint
  the tread vanished into the grit), `treeDensity` is 0.4 of the forest's, `openness` stays low
  (grit, not meadow grass), `groundcover.js` drops most ferns and grass and adds two rocks a
  cell, nearly half of them boulders. No new assets. `relief` is the height above the bottom,
  so the haze thins at the top as on a mountain. No lake at the bottom (not built).
- **Nothing else on it**: no rocks, roots, kickers, drops (`ordinary`), steep drops (`makeSteep`),
  pump track or landmark inside it. Wildlife needs nothing new (habitat `mountain` by `relief`).
- Cost (draw calls, triangles, microseconds; software GL): `docs/measurements.md`, "Sidewinder".
- In scripts with `?course=sidewinder` use `__tf.placeAt(1)` (and `__tf.course`): after an edit
  the dev server can hand `import('/src/world/land.js')` a second copy of the module that is
  still on the endless course.
- Not checked: frame rate, feel and sound on a phone; a person riding the chutes (only the
  autopilot has); whether a 20% chute into an 8 m hairpin is fun or cruel in Skyline mode.
  Redwood riders, who only steer, were measured headless with the autopilot's steering and no
  slowing for bends: the whole descent within 0.08 m of the centre line at 10 and 13 mph, 0.14 m
  at 15, and at 20 mph 1.4 m off at the worst (on a wall; off the tread 2% of the time), no
  wipe-out at any of them.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: a real trail the owner loves, "the best onewheel trail", rebuilt from its GPX; then "Build it as a separate ride from the menu as well as a spot you come to?"
- **Superseded**: the separate ride is gone from the menu: "Remove the option for endless ride and sidewinder.  It is always endless trail" `?course=sidewinder` stays as a developer switch only.
- **Why it carries on into the endless trail**: a seamless loop back to the top would be a step in the riding surface, which is never allowed (`docs/rules.md`).
- **A mountain's zigzag with other numbers (`SW_G`)**: the real grades were kept, not eased (measured: the autopilot and two friends ride all of it with no overload, so nothing needed lengthening; this doc).

## Rules that must not break (moved from CLAUDE.md)

Must not break: it is a mountain's zigzag with other numbers (`SW_G`); the land beyond lies lower by its `fall` (`datum(z)`, z alone); `setCourse` runs before anything samples the land (a change reloads).

### As CLAUDE.md had it (shortened there 2026-12-04, verbatim)

The Sierra Sidewinder downhill (the owner: recreate "the best onewheel trail" from its GPX; then "Build it as a separate ride from the menu as well as a spot you come to?"): a two-slot zone of bermed switchbacks, down only. `world/sidewinder.js`, `land.js`, `course.js`; `tests/sidewinder.test.mjs`, `tests/sidewinder-course.test.mjs`.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Sidewinder":

```text
The Sierra Sidewinder downhill (the owner: recreate "the best onewheel trail" from its GPX; then "Build it as a separate ride from the menu as well as a spot you come to?"). `world/sidewinder.js`, `land.js`, `course.js`; `tests/sidewinder.test.mjs`, `tests/sidewinder-course.test.mjs`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Sidewinder
The Sierra Sidewinder downhill (the owner: recreate "the best onewheel trail" from its GPX; then "Build it as a separate ride from the menu as well as a spot you come to?"). `world/sidewinder.js`, `land.js`, `course.js`; `sidewinder.test`, `sidewinder-course.test`.
No menu pick now ("Remove the option for endless ride and sidewinder.  It is always endless trail"): `?course=sidewinder` is dev only.
Details: `sidewinder.md`.
