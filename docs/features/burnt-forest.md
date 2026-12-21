# Burnt forest

The full write-up (its "Features" entry in CLAUDE.md keeps the rules that must not break). Paths are from the repository root.

The owner (2026-12-01): "Dis you ever do a burnt forrest section?" then "Ok, if you just use the trees
we have with no texture or leaves they look burnt.  Try that first.  Try 400m"

400 m of trail (whole) where the forest is a fire scar: the same tree prototypes drawn as charred,
leafless snags (bark geometry only, flat charcoal instead of the bark photo), no undergrowth, no
grass, flowers or ferns, and the forest floor tinted to char with drifts of pale ash. It fades in and
out over 60 m of trail at each end and reaches 55 m either side of the centre line (gone by 95, the
edges wandering 15 m in and out). It is only a look: the ground, the profile, the physics, friends,
traffic and animals are exactly as they were. Code: `src/world/burnplan.js` (where, how burnt),
`src/world/forest.js` (which trees are charred, the buffer order, the burnt impostor tiles),
`src/world/trees.js` (`uBurnFrom`, the charcoal in the bark shader), `src/world/terrain.js` (the
ground tint), `src/world/groundcover.js` (no plants), `src/checkpoints.js` (`burn`),
`src/segments.js` (`burn`); `tests/burn.test.mjs`.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "Dis you ever do a burnt forrest section?" then "Ok, if you just use the trees we have with no texture or leaves they look burnt.  Try that first.  Try 400m" (400 m, the owner's number); then "Add just a couple of flowers in the burnt forrest as signs of hope.  Just a couple." (`hopeFlowers`, 2 to 12).
- **Why a look only**: the ground, physics, friends and traffic are exactly as they were; only pictures, checkpoints and segments read `burnplan.js`.

## A burn

- **Record** (`trailBurns(s0, s1)`, `node tools/where.mjs burn`): `{ g, a0, a, b, b0, s, len,
  soft }` in trail parameter: it fades in from `a0` to `a` (`BURN_RAMP` 60 m of trail), is whole from
  `a` to `b` (`len`, `BURN_LEN` 400 m of trail, measured with `trailLength`, within 0.5 m) and fades
  out to `b0`. `soft` is how many of the tread's own features it holds (below).
- `burnStrength(s)` 0..1 along it; `burnAt(x, z)` 0..1 over the land: along the trail by z (the
  trail parameter), across by the offset at the same z (`(x - trailX(z)) / sqrt(1 + dx^2)`, as
  land.js `offTrail`, never `nearestTrail`): whole to `BURN_WIDE` 55 m, gone by `BURN_EDGE` 95 m, both
  moved by up to 15 m by a seeded noise along z (about 60 m long waves). The ends also wander up to
  18 m along the trail, but only from 10 m off the centre line out (40 m for all of it): on the tread
  the fade is exactly `a0` to `a` and `b` to `b0`. Nothing in it is shorter than about 50 m, so a far
  terrain tile (a vertex every 8 m) carries it without a step; the finer raggedness is the ground
  shader's noise and each tree's own hash. Worst change across a metre: 0.115 (97 m out on a bend).
- **In z 0 to 31200** (43.4 km of trail; measured 2026-12-01): 5 burns, `a0` at z 1932, 8296, 17686,
  20818, 30130 (2.6, 10.9, 23.4, 27.4 and 39.7 km of trail in; 3.5 to 11.9 km of trail apart).
  The first: z 1932 to 2383 (whole from 1985 to 2342), past the first small lake to the first fire
  lookout (s 2336), clear of everything else. On the Sidewinder course there are as many, the first
  also before 6 km. `?start=burn:1` starts 80 m of trail before the first one's `a0`.

## Where (the picker)

- **Nothing in the world reads it.** Only the pictures (`forest.js`, `groundcover.js`,
  `terrain.js`, `ruts.js`), the Start at stepper and segment timing import `burnplan.js` (the test greps every
  file under `src/`). So no other feature can move: every list `tools/where.mjs` knows (steep drops,
  their signs, long steeps, grand hills, rut sections, pump tracks, landmarks, berms, signs, bends,
  places, great lakes, bridges, long bridges, bridge signs, cabins, drops, obstacles, skills, brush
  runs, boulder gardens, splits, beams, fords, slow signs, berm jumps) and the riding surface
  sampled every 7.3 m were dumped for z 0 to 31200 on both courses before and after: byte for byte
  the same.
- **It reads records only**: place records (`placeAt`), the brush runs, the boulder gardens,
  splits and fords, the steep drops, long steeps and rut sections, the berm jumps (pickers that
  never sample the ground) and the grand hills' numbers. Never the ground, a landmark, a sign, a
  bridge, a berm table or the skills features (whose picker samples the ground). The test checks
  the source for those words.
- **Groups**: one burn at most in each group of 12 place slots (`BURN_SPAN` 6240 m of trail
  parameter), its footprint at least 40 m inside the group, so each group is laid out on its own
  (asked backwards in a fresh copy: the same burns). None before `BURN_START` 600. Sites are tried
  every 6 m of trail parameter.
- **Hard (never in a burn)**: open land and places where the trees are cleared for something else:
  a meadow (its `half`: open land and its barn), a mountain's zone and the gap after it (its pump
  track, circuit and sign; a TV tower stands on its crest), a great lake (280 m either side), a
  Sidewinder (half + 40), a cabin (60), a long bridge (its width + 60), the gap after a stream's
  slot (110 m either side: the power line's cut) and after a cabin's (150: the turbines' open
  hillside), by the place rotation, so also where a Sidewinder took the slot (`ROTATION`, a copy
  of land.js `PLACE_ORDER`); a brush run (30 m either side) and a grand hill (40).
- **Soft (as few as the group has room for)**: the tread's own features: steep drops (54 before, 60
  after), long steeps, rut sections, berm jumps, splits, boulder gardens, fords. The site with the
  fewest wins, then the least overlap, then a seeded nudge. **The brief asked for burns clear of all of
  them, and of the landmarks; the trail is too full for that**: measured on 2026-12-01, a 520 m
  stretch of trail clear of every feature, place and landmark exists once in 90 km (z 1945 to 2393,
  where the first burn is). So the first burn is clear of everything (it passes a small lake and a
  fire lookout, which keep their own clearing and pad), and the later ones hold 2 or 3 of these
  (z 8296: a steep drop, a split, a boulder garden, a skills feature; 17686: a steep drop, a boulder
  garden; 20818: a steep drop, a split, a boulder garden, a skills feature; 30130: a rut section, a
  berm jump, a split, a skills feature). Fire lookouts and water towers may stand in a burn.
- **Cost**: a group is laid out the first time anything asks about it: group 0 by the first
  terrain tile of a ride (behind the loading screen), each later one when the far terrain first
  reaches its z, about 520 m before the group begins (z 5720, 11960, ...). Measured in Node after a
  ride to z 6300: **a stall of about 0.4 to 0.7 s in that one frame**, of which the burn's own scan is
  about 25 ms; the rest is laying out the next groups of the pickers it reads (the slow areas' about
  360 ms, the berm jumps' 160 to 220, the brush runs' 60), which the ride would lay out anyway a few
  kilometres later when the rider gets there: moved earlier, not added. Not measured in a browser.
  If it shows as a hitch, the fix is to lay the next group out in slices from idle frames well
  before the boundary. `burnAt` costs 0.1 microseconds outside a burn's z range, 0.6 inside.

## The picture

- **Trees** (`forest.js` `tryPlace`): where `burnAt` > 0 an understory plant (bushes, saplings) is
  gone with the chance `burnAt`, and a canopy tree is charred with the chance
  `smoothstep(0.1, 0.8, burnAt)`, each by a hash of where it stands, after every draw from the cell's
  random numbers (as `THIN`): the trees that stay are the same trees, a charred one stands where the
  green one stood. The fringe is a mix of charred and green trees.
- **No extra draw calls**: a charred tree is the same instanced mesh as its living kind. In
  `Forest.update` the charred trees are put after the living ones in each buffer (`_put`, `_charred`):
  the bark mesh draws them all, the leaf mesh only the first `green` (and is hidden when there are
  none), the shadow casters likewise. The bark shader (`trees.js`) charcoals every instance from
  `uBurnFrom` on (`gl_InstanceID`, a per-material uniform set to `green` each rebuild): flat charcoal
  (0.032 linear, a little greyer and browner from 3 to 14 m up), with only a ghost of the bark photo
  (0.8 to 1.4 times by its brightness), the bark's normal map kept. So a charred tree costs its bark
  only: no leaf cards drawn or cast. The chase view in the middle of the first burn on High
  (`?z=2150`, solo, day, `renderer.info` after a reset, shadow pass included): 155 draw calls and
  0.75M triangles; the same view with the burn switched off (a temporary patch, not committed): 198
  calls and 2.16M triangles (forest: 129 mid-LOD trees against 149, 196 shadow casters against 298,
  the undergrowth gone). Outside a burn nothing changes: no mesh, buffer or pass is added.
- **Impostors**: a row of half-size tiles under the atlas holds each prototype charred (its mid-LOD
  bark, 0.042 linear charcoal), so a charred tree's impostor is its prototype index plus the number of
  prototypes. The atlas grows from 2048 x 1024 to 2048 x 1280. Pines' mid LOD is the trunk alone
  (`keepLevels` 0), so beyond the full mesh (26 m on High) a charred pine is a bare pole, and so is its
  impostor; broadleaves keep their main limbs. That reads as a snag forest; it is the one place the
  levels of detail show a difference of shape (the full mesh's branches dither away across its fade
  band, as leaves did before).
- **Shadows**: charred trees stay casters by the same rule (`castsInto`, by where the shadow falls);
  they cast their mid-LOD trunk only, so thin stripes, no crowns. At sunset that is the long stripes in
  the screenshots.
- **Ground** (`terrain.js`): the tile's `aBerm` attribute has a third value, `burnAt` at the vertex
  (`ruts.js` writes it too, so a rut strip in a burn has the same char beside the tread). Off the tread the floor goes to char (its own
  brightness times 0.17) with drifts of grey ash (0.62, under half the floor) where a noise is high, eased in with a noise
  so the edge is ragged; the tread keeps its own dirt, 12% paler there, so it reads all the better.
- **Ground cover** (`groundcover.js` `put`): grass cards, flowers, ferns and scanned grass clumps are
  left out with the chance `burnAt` (a hash of where, no draw from the cell's random numbers, so the
  rocks, logs, stumps and branches are where they were).

## Screenshots (software GL, `?frames=3`, 844 x 390, High; solo)

`?z=1945` (in the fade), `1985` (start), `2150` (middle), `2310` (end), day and sunset; a raised view
from 30 m up at z 1880 (the burn shows as a patch of bare snags in the green); `8440` (a boulder
garden in the second burn) and `30360` (the fifth, before its rut section). By day the
charred snags against a pale sky read at once as a burn; the tread is the brightest thing in the
picture against the char. At the end the green forest comes back past the fire lookout. At sunset
the low sun through bare trunks makes long stripes over the ash; the tread is less distinct than by day
(the warm grade evens the colours) but reads by its texture and paler dirt. Thin twigs at the top of
the full meshes alias into dots against the sky in software GL (the leaves used to hide them).

## Not verified here

Frame rate (software GL only), the stall at a group boundary in a browser (above), the Low preset
(not shot), the pop-in meter (not run through a burn; charred or not is fixed per tree when its cell
is made, so nothing should swap as you ride), whether the burnt look is what the owner pictured.
Physics is unchanged but for one thing: the saplings (`pineD`, `aspenC` in the understory) burnt
away inside a burn take their trunk colliders and a squirrel's trees with them. Not built (extras): charred
logs and stumps off the tread, a faint ash dust from the tyre, a BURN AREA sign at each end, a
different sound.

## Signs of hope (2026-12-01)

The owner: "Add just a couple of flowers in the burnt forrest as signs of hope.  Just a couple."

- **Where** (`burnplan.js` `hopeFlowers(zone)`, pure, records only): 2 to 4 clusters of 1 to 3 plants in
  the burn's whole part (never in its first or last 30 m), one cluster per share of it, each plant
  `HOPE_OFF` 1.7 to 3.2 m off the centre line on one side (the tread is 0.8 m either side), slid out by
  half metres (to 5.5 m) while `dirtDistance` says it is on built dirt (a berm, a split's other path).
  Chosen from the burn's own seed (`hash2i` of its start): the same ones every ride. On the first
  31 km: 4, 5, 2, 6 and 8 flowers in the five burns.
- **What** (`groundcover.js`, before the scanned props): each is a flower card with no draw from the
  cell's random numbers (nothing else moves) and exempt from the burn's suppression (`put(..., hope)`).
  The scanned Valley plants' heads were too fine to find on the char from the chase camera (the first
  try, knapweed, was a few purple pixels), so they are the bold daisy card (the atlas's daisy tile,
  or the old procedural one with `?cards=old`) tinted by the species picked (`HOPE_SPECIES`, `HOPE_TINT`:
  red-clover pink, knapweed purple, ox-eye white, scabious lilac, campion pink-white), 1.1 to 1.4 m
  wide, brighter than a meadow's, held to the overhang rule of the meadow cards (never more than 0.1 m
  over the tread).
- `tests/burn.test.mjs`: every burn of the first 31 km has 2 to 12 in 2 to 4 clusters, in its whole part,
  in the char (`burnAt` > 0.9), at least 1.3 m of dirt distance from the centre line, deterministic.
- Screenshots (`?z=2113` and `2219`, solo, day and sunset): the lilac cluster by the lake at s 2121 reads
  as a bright clump on the char in both lights as you ride up to it; the single campion at s 2228 was not
  in the chase camera's frame from z 2219. With friends ahead they can hide a cluster for a moment.

## Moved from CLAUDE.md (2026-12-03, verbatim)

400 m of trail (60 m fades) of leafless charcoal trees on char and ash, one per 12 slots, the first at z 1932.


## Rules that must not break (moved from CLAUDE.md)

Must not break: only pictures, checkpoints and segments import burnplan.js; its picker reads records only; charred trees go last in a buffer (leaves draw `green`); the tread keeps its dirt.

Original CLAUDE.md text, before the 2026-12-03 trim (drawn by `forest.js`, `trees.js`, `terrain.js`, `groundcover.js`):

```
(the owner: "Dis you ever do a burnt forrest section?" then "Ok, if you just use the trees we have with no texture or leaves they look burnt.  Try that first.  Try 400m") Leafless charcoal trees on char and ash (sizes, spacing: `burnt-forest.md`). `world/burnplan.js`, drawn by `forest.js`, `trees.js`, `terrain.js`, `groundcover.js`; `tests/burn.test.mjs`.
```

### As CLAUDE.md had it (shortened there 2026-12-04, verbatim)

(the owner: "Dis you ever do a burnt forrest section?" then "Ok, if you just use the trees we have with no texture or leaves they look burnt.  Try that first.  Try 400m") Leafless charcoal trees on char and ash. `world/burnplan.js`; `tests/burn.test.mjs`.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Burnt forest":

```text
(the owner: "Dis you ever do a burnt forrest section?" then "Ok, if you just use the trees we have with no texture or leaves they look burnt.  Try that first.  Try 400m") `world/burnplan.js`; `tests/burn.test.mjs`.
Details: `docs/features/burnt-forest.md`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Burnt forest
(the owner: "Dis you ever do a burnt forrest section?" then "Ok, if you just use the trees we have with no texture or leaves they look burnt.  Try that first.  Try 400m") `world/burnplan.js`; `burn.test`.
Then "Add just a couple of flowers in the burnt forrest as signs of hope.  Just a couple.": `hopeFlowers` (2 to 12 a burn, off the tread).
Details: `burnt-forest.md`.
