# Mushroom trip

`docs/handoff/mushroom-trip-design.md` is the approved design. Built: the field as a place of its own (all
mushrooms, the spores rising off their caps), the giant mushrooms on the trees' own colliders and the trip's tree
kit (paper trees and giants, built ahead and warmed: `forest.js` `buildAlt`, `main.js` `tripKit`), and the colour
(section 4a: painted ground, flowers, rainbow caps), the rainbow tread (4b) and the live Low-poly look in the grove
(section 5: paper mushrooms, rocks, stumps and logs, the paper sky, haze and light). **Not built**: the talk (section 6;
another helper), and the rest in paper (riders, water, cabins, bridges, animals, traffic: design phase 4).

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "can you add a mushroom field for them to ride through?  I am thinking that they ride through the mushroom field and the art style changes to the low poly one as they ride through and then they are in the low poly world for the next couple of miles and are all talking about the trip they are on." (the look turns Low-poly, the talk is about the trip, "And yes the dialog never mentions they did drugs, just they are finding it trippy and such.").
- **Tried and changed** (each by the owner): mushrooms in an existing place became a field of its own ("When I said Mushroom fild I meant ALL Mushrooms.  Like a field of mushrooms.  I like the idea of having the mushrooms you have there to start appearing and then there is just a whole field of them.  and I like the floating things coming from the mushrooms.", "I feel like you need a new section for the mushroom field rather than adding it to an existing area?"); grey ground became colourful ("The mushroom trip needs to be very colorful.  More mushrooms throughout, none of the grey ground, the ground should be covered with flowers and mushrooms.  Colorful and trippy."); animals that fled now run alongside, a herd ("When they are on their trip there should be more animals and they should run along sise of them rather than away from them.  It is a good vibe trip!", "And it needs like 10x the animals running along with us."); a third of the length and a rainbow tread ("Now that is trippy!  Ok, 1. It was too long.  It should be about 1/3 the length.  2. The ground should be those trippy colors through the whole thing until you get through it.  I like how the trees came back to \"normal\" first and then the ground gradually did.  The giant mushroom areas are fantastic.   What if the trail was a rainbow?").
- **Why Low-poly**: the owner's pick (it had been the dropped Journey style: "You were doing it with the Journey art style before"). Cartoon and Pixar keep their own look ("Should Cartoon and Pixar also turn Low-poly in the mushroom grove? - No").

## 1. The owner's words (2026-12-08, verbatim)

1. "can you add a mushroom field for them to ride through?  I am thinking that they ride through the mushroom
   field and the art style changes to the low poly one as they ride through and then they are in the low poly
   world for the next couple of miles and are all talking about the trip they are on."
2. "You were doing it with the Journey art style before"
3. "the mushrooms should be normal size as they enter it and then as it switches to the low poly version they
   are HUGE mushrooms all around them."
4. "And yes the dialog never mentions they did drugs, just they are finding it trippy and such."
5. "When I said Mushroom fild I meant ALL Mushrooms.  Like a field of mushrooms.  I like the idea of having the
   mushrooms you have there to start appearing and then there is just a whole field of them.  and I like the
   floating things coming from the mushrooms."
6. "I feel like you need a new section for the mushroom field rather than adding it to an existing area?"

The owner approved all the design's defaults (its questions 1 to 8): a partial first version; giants where the
trees stood; the first about 4.5 km of trail in, then about every 17 km; the end after about 2 miles with a
mirrored exit; solo gets one line, another launch style gets field, giants and talk with no look change for now;
the "my wife" conversation cut; a harder edge if too heavy; and the removed styles' CLAUDE.md entries moved to
`art-styles-plan.md` to make room for this one.

## 2. A trip

A record in trail parameter (= z), `world/tripplan.js` `trailTrips(s0, s1)`, laid from land.js's mushroom place:

```
a0 .. fa ...... f0 . g . f1 ........ b = x0 . e . x1 ...... e0
the field: few to all, growing   gate   the giant grove   exit      field, shrinking
```

**A third as long** (the owner, 2026-12-08, after playing it, verbatim: "Now that is trippy!  Ok, 1. It was too long.
It should be about 1/3 the length.  2. The ground should be those trippy colors through the whole thing until you get
through it.  I like how the trees came back to "normal" first and then the ground gradually did.  The giant mushroom
areas are fantastic.   What if the trail was a rainbow?"). Measured over the seven trips to 80 km of z, a0 to e0:
**3936 to 3952 m of trail before, 1306 to 1322 now** (33%). Only `TRIP_LEN` changed (3200 to 570): the field is
land.js's place as it was (about 540 m of open field, 580 m a0 to the gate), so no place, picker or left-out feature
moved. What went is the 3.2 km between, the `TRACE` scatter (0.12 of the field, one tree in twelve a giant) with the
two groves at either end of it; what is left is one giant grove from the gate to the exit band, about 450 m of trail
of giants whole (f1 to x0) plus the two bands, all mushrooms underfoot (`along` whole from fa to e, `giantAt` whole
from f1 to x0). The split: field (a0 to f0) about 520 m, the entry band 120, the grove 450, the exit band 120, the
field shrinking after it about 100 (e to e0 is 160 m, half of it in the exit band).

| Constant | Value | What |
| --- | --- | --- |
| `MUSH_FIELD_SLOT` | [5, 24] (land.js) | the field's slot: 5, then every 24th (slot 5 + 24 k, a cabin's) |
| `MUSH_FIELD_HALF` | 240 (land.js) | trail parameter either side of its middle: about 530 m of trail of open field |
| `ENTRY` | 150 m of trail | a0 to fa: from a few mushrooms to all of them |
| `FRONT` | 120 m of trail | the entry band f0..f1 centred on the gate g (the field's far end); the exit band x0..x1 on e |
| `TRIP_LEN` | 570 m of trail | g to e (3200 at first, "the next couple of miles"; then "It should be about 1/3 the length") |
| (`b` = `x0`) | 510 m of trail past g | the giant grove's end: the field whole and the giants whole from f1 to here (`GROVE` 300, `TRACE` and `GIANT_TRACE` are gone) |
| `FIELD` | 160 m of trail | e to e0 (and `?trip=1`'s field) |
| `FIELD_WIDE` / `FIELD_EDGE` | 46 / 82 m | across the trail: whole to, gone by (wobble 12 m) |

Measured (`node tools/where.mjs trip`, z 0 to 31200, 43.4 km of trail): **3** trips, a0 at **2360**, 14840, 27320
(every 12480 of z). The first: a0 2360, all mushrooms from 2493, entry band 2824 to 2924 (gate 2868), the grove whole to
3321, exit 3379 (trees themselves again by 3437), end 3527, the ground and the tread's rainbow gone by 3587 (e0 +
`GROUND_LEAD`). Before (TRIP_LEN 3200): grove to 3142, exit 5097, end 5234.
To 80 km of z: 7 (2360, 14840, 27320, 39800, 52280, 64760, 77240).

Functions (all by z, nothing in time): `tripAt(z)` the look share (0..1, the bands); `tripRamp(z)` the size ramp
(a0 to g up, 1 to e, down to e0); `mushroomScale(z, grow)`; `fieldAt(x, z)` how thick; `fieldAlong(z)` on the centre
line; `giantAt(z)`, `treeLook(...)` (the giants); `tripState(z)`; `tripZone(s, margin)`;
`tripMushrooms(x0, z0, cell, { density, grow })` the mushrooms of a cover cell; `setTripDebug`.

## 3. The field: a place of its own

The owner's quote 6. `land.js` "Mushroom field": `slotType` is `'mushroom'` in the cabin's slot of every 24th
group (`isMushroomSlot`; never on the Sidewinder course); `makePlace` gives it no jitter, `half` `MUSH_FIELD_HALF`
and `radius` 62 m; `placeDensity` treats it as a meadow's open field (no trees but the giants); `ordinaryOwn` is 0
across it (no rollers, kickers, ledges, rocks or roots); no water, cabin or yard, and the land as it lies (nothing
levelled), so the tread never steps (`tests/trip.test.mjs` walks it every 0.5 m).

**Nothing else stands in it, and nothing else moved** (the grand hills' rule, "displaced features stay counted"):
every picker (steep drops, long steeps, rut sections in land.js; `skillplan`, `slowplan`, `brushplan`, `bermjumps`,
`burnplan`) still lays its features out exactly as before the fields, seeing the slot as the cabin it was
(`pickPlaceAt`) and reading the other pickers' full lists (`pickSteepDrops`, `pickLongSteeps`, `pickRutSections`,
`pickSteepSigns`, `pickLongSigns`, `pickBrush`, `pickBoulders`, `pickSplits`, `pickBermJumps`) and the tread as it
was (`pickTreadFree`, `pickTreadPlain`, `pickTrailObstacles`, `pickTrailDrops`: `ordinary(s, true)`). A feature
whose footprint comes within `MUSH_FIELD_CLEAR` 40 m of a field (`inMushroomField`) stays counted in its chain and
is left out of the world (`steepSlot` / `longSlot` / `rutSecSlot` over `*Chain`, `groupOut`, `away`, `j.out`,
`f.out`); a burn whose whole part (a to b) would lie in one is dropped. So every list is the old list minus the
features in the fields, checked against the commit before (77ede29) over 80 km of z.

Left out by the seven fields to 80 km: 6 steep drops (2447, 14919, 27427, 39873, 52353, 77355), 3 long steeps
(40154, 52622, 64846), 2 rut sections, 2 skills features (2521, 39947), 6 brush runs (2716 the first one, 15147,
27641, 52783, 65161, 77562), 1 boulder garden, 5 berm jumps; and 7 cabins (the slot itself). Tests whose counts
these took moved their bounds with a note (steep drops, berms, brush, bermjump, skillside, bodycollide's cabins,
bigfoot's spawn hash, longsteep's sample to 100 km and its 16 mph rut throws to "at least one", passersby's long
ride to 800 s); those that pin "where they were" read the pickers' lists (grandhill, longsteep).

- The trip (look, giants, talk) is an overlay that follows the field's far end for 570 m of trail, over whatever is there.
- Never in the tutorial's field (`tutorialField()`), with an editor section (`getSection()`), or with `?trip=0`
  (the pictures only: the place stays, open meadow).
- **`?trip=1`**: one trip whose a0 is 40 m past the start (`?z=`, else the trailhead). `?tripscale=<n>`:
  `quality.tripScale`, the ramp's top (default `TRIP_GROW` 2).
- Start at: `{ id: 'trip', label: 'Mushroom field', at: a0 }` (`?start=trip:1`: the field's start, before its first
  mushrooms); the slot's segment "Mushroom field 1" and a feature segment "Mushroom trip" over a0 to b.

## 4. The mushrooms

`world/mushrooms.js`: three kinds, one mushroom each, 1 m tall at the origin (the instance scale is its height):
0 a red cap with pale spots, 1 a fat tan bolete, 2 a slender violet cone that glows a little (emissive from a
per-vertex `aMush.x`). Cap radius per metre of height: `MUSH_CAP` [0.42, 0.5, 0.32]. Spots are a jittered lattice
in the cap's own space in the fragment shader (fixed to the cap). Triangles: 72 (paper: 36) a mushroom.

- **Placement** (`tripMushrooms`, pure): up to `MUSH_CELL` 330 tries a 12 m cell (about 2.3 a square metre; 250 before section 4a) times
  the field's share times the preset's cover density, two in three within a metre of the one before (clumps), 30%
  of the rest moved into the 2.2 m band beside the tread. Each kept with the chance `fieldAt(x, z)` and dropped if
  its cap at its own size would come within `MUSH_CLEAR` 0.1 m of the tread. None on a burn's char (`fieldAt`
  times 1 - `burnAt`). `groundcover.js` then keeps them out of water, yards, signs, landmarks, skills features,
  brush runs and boulders (its `clear`). Their own stream of numbers: no draw from the cell's `rng`, `vrng` or
  `mrng`, nothing in `solids` or `tops`.
- **Sizes**: `MUSH_H` 8 to 20 cm where the field begins, times `mushroomScale` (up to `TRIP_GROW` 2 at the gate;
  the size ramp `tripRamp` runs a0 to the gate, the look band `tripAt` f0 to f1 round it: both from the one record):
  8 to 40 cm, "normal size", no collider (as flowers and ferns). Each one's size is fixed by where it stands,
  never by time. The HUGE ones come with the Low-poly phases, on the trees' colliders. `?tripscale=30` previews a
  bigger ramp (still no collider: a preview only; the tread clearance holds at the bigger size).
- **The plants they replace**: grass, flowers and ferns go with the chance `MUSH_REPLACE` 1 times `fieldAt`, by a
  hash of where (as the burn's), so nothing else moves: where the field is whole there is nothing but mushrooms
  (the owner's quote 5) and, since section 4a, the field's own bright flowers (`tripFlowers`) with them.
- **Drawn**: one instanced layer per kind (`mush0..2`), ranked like the plants (they never appear in a wave),
  shrinking at the edge of their range `MUSH_REACH` (0.55 of the cover range, at most 48 m), cap `MUSH_LAYER_CAP`
  3000 each (2200 before section 4a; times the cover density). No shadows. One material, `ow-mushroom` (Lambert,
  vertex colours; the cap takes the instance's hue, section 4a).
- **The grove** (the gate to the exit band): the field whole and grown, over whatever the trail crosses there (kept out
  of the water by `clear`). The exit band and the field after it mirror the entry: smaller and fewer to e0. (Before
  the trip was cut to a third, a `TRACE` scatter of 0.12 ran over the 3.2 km between the two groves.)
- **Per style**: the same rainbow caps everywhere (section 4a); Original, Cartoon and Pixar smooth; Low-poly 5-sided
  caps, 4-sided stalks, flat-shaded ('paper'). The giants keep the per-look reds, tans and violets (`LOOKS`); since the live look (section 5) they are 'paper' in every style that turns (they stand where the look has turned), and in Low-poly; in Cartoon and Pixar, which keep their own look (2026-12-12), 'vivid'. In the grove the small ones of Original are drawn in paper too (section 5). All are new programs: Original's shader text is
  not touched (`tests/original-shader.test.mjs`).
- **Spores** (the owner: "I like the floating things coming from the mushrooms."): `Spores`, one `Points` draw of
  720 motes that rise from the caps themselves. `groundcover.js` keeps each cell's cap tops (`cell.mush`) and hands
  the caps within `SPORE_CELLS` 2 cells of the camera's to `Spores.from` when the camera crosses a cell (no work
  per frame); each mote leaves its cap, climbs `RISE` 2.8 m turning a little, fades in off the cap and out at the
  top, and starts again. Thick where the mushrooms are; strength `fieldAlong` at the camera (by place, never eased in
  time); hidden outside a field; faded by 26 m from the camera.

## 4a. Colourful (built)

The owner (2026-12-08, verbatim): "The mushroom trip needs to be very colorful.  More mushrooms throughout, none of the grey ground, the ground should be covered with flowers and mushrooms.  Colorful and trippy."

- **The ground** (`terrain.js` `tripTerrainVariant`, `tripplan.js` `fieldGround`): the field's floor painted in big
  soft patches of magenta, violet, teal and orange (`TRIP_PALETTE`, linear; a fixed function of world x, z: sines
  plus a finer ragged term, nothing moves), the photo's light and dark kept in it (`0.25 + 3.4 x` its luminance, 0.4
  to 1.35), off the tread (the tread is the rainbow, section 4b). `fieldGround` is the field's share
  (`along`, now whole from fa all the way to the exit e) widened: up from `GROUND_LEAD` 60 m of trail before a0 to
  whole 60 m past it (half at a0, where the first mushrooms stand), the mirror at e0 (whole to e0 - 60, gone by
  e0 + 60); whole across to `GROUND_WIDE` 70 m, gone by `GROUND_EDGE` 115 m (the field's wobble); none on a burn's
  char. The shader takes `smoothstep(0.2, 0.7, aTrip)`. **The whole trip** (the owner: "The ground should be those
  trippy colors through the whole thing until you get through it.  I like how the trees came back to "normal" first
  and then the ground gradually did."): whole from a0 + 60 to e0 - 60 (the first trip: z 2420 to 3467); the giants
  are gone by x1 (z 3437), the ground fades over the 120 m after e0 - 60 (to z 3587): trees first, then the ground,
  as the owner liked it (`tests/trip.test.mjs` pins the order).
  How: a second program on the tiles by a field only (`Terrain._build`: `tripZone(tile's middle, half its size +
  GROUND_LEAD)`; those tiles carry a float attribute `aTrip`). It is `makeTerrainMaterial`'s own patch (classic or
  paper) run first and then one block put in before `diffuseColor.rgb *= col;` (`'-trip'` on the cache key; it
  throws if that line is gone). **Original's ground program is not touched** (`tests/original-shader.test.mjs`
  still pins it, and checks the variant). The program is warmed with the trip's kit (`main.js` `tripDepthScene`).
- **Flowers** (`tripplan.js` `tripFlowers`, pure, a stream of the cell's own): up to `FLOWER_CELL` 90 a 12 m cell
  times the field's share and the cover density, each kept with the chance `fieldAt`, `FLOWER_W` 0.7 to 1.25 m wide,
  the card never over the tread (the meadow cards' rule). Drawn as the hope flowers are (`groundcover.js`: the bold
  daisy card of the Valley atlas, half as tall, in the `flowers` layer, `hope` so `MUSH_REPLACE` and the thinning
  leave them), tinted one of `TRIP_HUES` (eight: magenta, violet, blue, teal, lime, yellow, orange, red).
- **Rainbow caps**: each mushroom's hue is one of `TRIP_HUES` by a hash of where it stands (no draw from its stream);
  the small ones' caps are pale (`PALE_CAP`) and take the instance colour times `CAP_HUE` 0.72; the stalk only its
  brightness. Every cap glows a little (`CAP_GLOW` 0.32 of the emissive; kind 2's as before).
- **More**: `MUSH_CELL` 250 to 330, `MUSH_LAYER_CAP` 2200 to 3000 at High, and now scaled by a preset's density
  times the square of its reach over High's (`MUSH_HIGH_REACH` 35.2 m): Low 1200, Medium 2100, Ultra 6094 (before,
  Ultra was held to High's cap and its three layers filled it, 3000 of 3000: whole cells dropped). The `flowers`
  layer's cap 5000 to 5600 times the density (Ultra filled 5857 of 6500, 90%; now 80%). Measured below.

## 4b. The rainbow tread (built)

The owner (2026-12-08, verbatim): "What if the trail was a rainbow?"

- **What it looks like**: the tread in rainbow bands side by side across it (the centre one hue, each edge
  `RAINBOW_ACROSS` 0.3 of a turn of the spectrum on, so about two thirds of the spectrum across the 1.6 m tread), the
  whole pattern drifting through the spectrum along the trail once every `RAINBOW_PERIOD` 40 m of z (at 20 mph about
  every 3 s). Smooth (a cosine palette), a fixed function of where: nothing moves, the same ridden either way. A
  little paler than the pure hue (`RAINBOW_WHITE` 0.1 of white) with the photo's light and dark kept in it
  (`0.4 + 1.2 x` its luminance, 0.55 to 0.9), so the texture of the dirt still shows; and a dark rim (`RAINBOW_RIM`:
  0.8 darker at the edge, gone 0.95 m out) just outside the edge, so the trail reads against the painted ground
  whatever the two hues are. A berm's wall counts as the tread (as in the plain ground) and takes the edge's hue,
  half as bright.
- **Strength**: the ground's own share (`fieldGround`, `rainbowAlong` on the centre line): it comes in with the
  ground before the first mushrooms and fades with it after the exit, after the trees.
- **Code**: `tripplan.js` `treadRainbow(z, across)` (pure, `RAINBOW_PERIOD`, `RAINBOW_PHASE`, `RAINBOW_ACROSS`);
  `terrain.js` `TRIP_GLSL` builds its GLSL from those numbers (across = `vLand.w`, the signed distance, over the
  tread's edge) in the trip's own ground program; `tests/trip.test.mjs` "the tread a rainbow" (smooth, periodic,
  bands across, with the ground's share, the shader's text from the same constants).
- **A look only**: no physics, friction, collider or sound reads it. Not on the meshes laid over the tread. Listed
  over the seven trips to 80 km, gate to e0: every grove crosses its river on a bridge (plain planks, as anywhere);
  a skills feature in three (z 3337, 15677, 77879), a boulder garden in two (15736, 65600), berms in all (their walls
  take the edge's hue, half as bright, with the dark rim at the ribbon's edge), 4 to 24 rocks and roots; no rut
  section, long bridge or split. The great lake follows each trip just after e0.
- **The berm's wall**: `RAINBOW_WALL` 0.5 (half as bright as the ribbon) and the dark rim drawn on it too, along the
  ribbon's edge (first drawn the same as the ribbon: a berm at the exit read as one pale green slab, its edge with the
  tread gone; looked at again at z 3400 and 3010: the ribbon's edge a dark line, the wall a deeper green).
- **Cost**: no draw, triangle or texture: a few more instructions in the trip ground's fragment shader (a cos of a
  vec3, a mix), on the tiles by a trip only. Original's ground program is not touched.

## 5. The look (built)

Phase 2 (design section 1 A). The owner (verbatim): "I am thinking that they ride through the mushroom field and the art
style changes to the low poly one as they ride through"; "You were doing it with the Journey art style before"; and,
after playing the giants, "The giant mushroom areas are fantastic." Nothing here changes the style: `tf-style` is never
read or written (`tests/trip.test.mjs` "the live look"), `__tf.style` stays the launch pick.

**Which styles**: Original only (`forest.tripTurn` = `cover.tripTurn` = `KIT !== 'lowpoly' && !ART`, never the
tutorial). Low-poly is paper already and gets the field, giants and colour only. Cartoon and Pixar (`timeofday.js`
`ART`) keep their own look as Low-poly does: the field, its ground and flowers, the rainbow tread, the rainbow-capped
mushrooms and spores, the giants ('vivid'), the animals and the talk, but no paper trees, twins or paper sky are built
or compiled for them (the owner, 2026-12-12: "Should Cartoon and Pixar also turn Low-poly in the mushroom grove? -
No"; `decisions.md`). (The design's version 1 left Cartoon and Pixar alone; the brief for the live-look phase asked for
every style that is not Low-poly; the owner's answer put it back. Looked at, 2026-12-12, 844 x 390 headless: Pixar at
the gate and in the grove, its round trees and bushes under the vivid giants; Cartoon in the grove.)

**What turns, and how** (the Journey's rule: the look is a function of where, never of time):

| Thing | How | When |
| --- | --- | --- |
| trees, impostors | the trip's set (`forest.js` `buildAlt`): paper trees (`trees.js` `buildPaperPrototype`) and paper giants | per tree, `treeLook` (a hash of where it stands against `tripAt` there; giants by `giantAt`) |
| the field's small mushrooms | twin layers `Pmush0..2` (`mushrooms.js` 'paper': 5-sided caps, 4-sided stalks, flat; the instance's rainbow hue kept) | per mushroom, `groundcover.js` `TWIN`: `hash2i(x, z, TWIN_SEED)` under `tripAt(z)` |
| rocks, stumps, logs | twin layers `Prock0..5`, `Pstump0..1`, `Plog0` (`lowpoly.js` `lowPolyProps`, built at the scans' own extents, `PROP_METRICS`; `paperCoverMaterial` 'solid', flat) | the same, per object |
| sky | a second dome, `env.js` `tripSky` (the low-poly sky: bands, triangle clouds, angular ridgelines, from the same `skyFrag` the page's own sky is built by), blended over the page's own by the share (opaque list, `renderOrder` 1000.5: before every transparent thing, so the spores and dust draw over it); in the grove the page's dome is hidden | by the CAMERA's `tripAt` |
| haze, sun, fill | `env.js` `tripLook`: the fog's colour and density, the background, the sun's colour and strength, the hemisphere light's two colours and strength, lerped from this page's to the low-poly's (`paper.js` `TIME_OVERLAY` on this time of day) | by the camera's `tripAt` |
| the ground and the tread | unchanged: the painted ground and the rainbow tread (sections 4a, 4b) are the trip's own and the owner's favourite; no paper ground program | (fades after the trees, as before) |
| grass, ferns, flowers | not twinned: in the field and the grove the mushrooms take their place (`MUSH_REPLACE`); the trip's own bright flowers stay cards | |
| riders, water, cabins, bridges, animals, traffic, dust, signs; the post chain's grade and bloom | not turned (design phase 4; the post chain's text is pinned by `tests/original-shader.test.mjs`) | |

So in the entry band (f0 to f1, 120 m of trail round the gate) the two looks stand side by side, each object in the look
of its own place, and the sky, haze and light cross over as the camera rides through it; in the grove it is all paper;
in the exit band (x0 to x1) the trees, mushrooms, props, sky and light go back together, and the painted ground and
rainbow fade after (to e0 + `GROUND_LEAD`): the owner's order ("I like how the trees came back to "normal" first and then
the ground gradually did.") is kept (`tests/trip.test.mjs` pins it).

**Only uniforms and light colours move at run time**: `tripLook` never makes a material, a define or a `needsUpdate`
(a test reads it). What stays this page's inside the grove: the haze toward the sun (`OW_FOG_SUN`, baked into every
material: the paper sky keeps it at the horizon too, so the far haze meets the sky), Low-poly's stepped haze and cut
paper dapple (chunk patches), the post grade, the image light (`scene.environment`), the water's mirror of the sky
(`water.js` bakes `COLORS.fog`: a river under a grove bridge reflects the page's sky).

**The kit** (stream, use, drop; `main.js` `tripKit`): from `TRIP_LEAD` 1500 m of trail before a trip, in idle slices (one
a frame): the paper trees and giants and their impostor atlas, then the twins (`cover.buildTripTwins`) and the paper sky
(`env.tripSky`); then every program is compiled off the frame (`warmPrograms`, `compileAsync`), and only then is the set
shown (`forest.showAlt`, `cover.showTripTwins`): until then the twins' objects draw in the base layers as launched (none
is in view: the lead is far beyond every range). Dropped whole (`forest.dropAlt`, `cover.dropTripTwins`,
`env.dropTripSky`) once the trip is `TRIP_DROP` 1900 m behind. A boot, Start at or a respawn within the lead builds and
compiles it at once (behind the loading screen or the fade): the boot by one sync `tripKit` before the first frame (before
this phase a boot inside the lead, `?tripgo`, `?start=trip:1`, showed the launch look and built the kit a slice a frame in
view). A rock, stump or log whose twin layer does not exist (the kit built before the props arrived) stays in its base
layer: the base layer gives up only the twins that were shown (`twins.keys`).

**No program compiled at the gate.** three keys a program by where it is drawn: the frame draws the scene into the
post chain's HDR target (linear, no tone mapping; the screen with `?nopost`), and a caster's depth material in the
shadow pass (its own target, no fog, the material's side flipped). The first warm-up (the tree kit) compiled against
the screen and the fogged scene, so every one of its programs was compiled again on the frame the first paper tree
showed (measured: 7 programs at the entry band, and the field's mushrooms and spores, never warmed, at the first
mushrooms). `warmPrograms` now compiles into the post chain's scene target, and each caster with its own depth material
swapped in (the same object: instancing, its attributes) against the scene with its fog taken off, into a target of its
own, on the side the pass gives it. Measured (headless, High, `?z=800`, the kit built and warmed on the ride-in path,
then ridden through both bands to z 3650 rendering every 3 s of riding; `renderer.info.programs` cache keys before and
after): **0 trip programs compiled after the kit was shown** (before: 9: the mushrooms, the spores, 4 paper tree and
2 depth programs, 1 more paper leaf). The ones that remain on that ride are the world's own first sights, the same at
HEAD: a landmark at z 2052, a depth program at 2224 (there with `?trip=0` too), the great lake at 3130. The same ride in
Pixar: 0 trip programs too. Not measured: sunset, Cartoon, the Low and Medium presets, `?nopost`.

Colliders: the cover cells' solids and tops and the forest cells' trunks over z 2700 to 3500, x -168 to 180 (6679
solids) hash the same in this build at the gate, at HEAD, and in Low-poly. The warm-up: 12 programs, 0.9 s of
SwiftShader (a CPU rasteriser; a phone: not measured).

**`?tripgo[=m]`** (dev): start m of z past the first trip's gate (default -100: just before the entry band; e.g. 0 the
gate, 230 the grove, 510 the exit band, 760 out). As `?z=`, it wins over `?start=`.

## 6. The talk (built)

Phase 3 (design section 3). The owner (verbatim): "are all talking about the trip they are on." and "And yes the dialog
never mentions they did drugs, just they are finding it trippy and such." `chatter.js` TRIP section; `main.js` passes
`chatState.trip` (`tripState(sim.z).phase`) and `chatState.tripThick` (its `field`); chatter.js never imports tripplan.js.

- **Events**, one line each a trip, all friend lines (`TRIP_LINES`, one per character and event): `tripField` once the
  field is whole (`tripThick >= 0.9`), `tripColor` on reaching the band, `tripHuge` on reaching the grove (a friend; solo,
  the player says it: the one solo line), `tripAnimals` in the grove only when no trip conversation can be had, `tripOut`
  once the player is back `'out'` past the exit and tail. At most 5 utterances a trip; a later trip says them again.
- **Conversations** 57 to 59 (`CONVOS` 56, 57, 58), zoned `CONVO_ZONE[i] = 'trip'`: only in the grove (6 to 12 s in),
  never anywhere else, and no ordinary conversation starts inside a trip. HowLau and Rootbeer; Pixie, Ranger and Bolt;
  the Mannequin, the Trooper and Rootbeer. Nothing invented about Rootbeer or HowLau. The "my wife" one stays cut.
- **No drugs**: `TRIP_BANNED` (drugs, high, stoned, shrooms, eating or tasting, dose, trip / tripping, magic,
  hallucinate, sober, kick in, take effect, wear off, come down, seeing things, ...); "trippy" is allowed (the owner's
  word). `tests/chatter.test.mjs` scans `TRIP_LINES`, the zoned conversations and every trip line in `voices.json`.
- **Every rider has all five trip lines** (`tests/chatter.test.mjs`). Gent and Michelle had none and one (`tripHuge`)
  at first, their sprites at the then 2,000,000 B cap; the cap is 3,000,000 B since 2026-12-12 (the owner: "Voice caps
  can always be raised.") and their other lines were recorded then, so a solo ride on either hears the giant-mushrooms
  line. Neither is in a trip conversation. The default ride (Rootbeer with HowLau and Gent) hears both friends' lines
  and the HowLau-Rootbeer conversation. Recording: `docs/voices.md` "Mushroom trip talk" and "Gent's and Michelle's trip lines".
- Simulated on the first trip (z 2360 to 3527) at 15 and 25 mph with the recorded lengths: field line about z 2490,
  band z 2840, grove z 2950, conversation z 3010 to 3200, way-out line z 3545. Nobody has heard it.

## 6a. The animals (built)

The owner (2026-12-08, verbatim): "When they are on their trip there should be more animals and they should run along sise of them rather than away from them.  It is a good vibe trip!"

Then (2026-12-08, verbatim): "And it needs like 10x the animals running along with us."

`fauna.js` reads the trip through one adapter, `tripMood(z)` (= `tripAt(z)`): about 10 times the animals (was 3.5),
nothing scary, none frightened or heard; near the player they come to the trail and run along 2 to 4.8 m out on
either side (swinging up to 6 m wider round a berm's wall rather than peeling off), a herd of 12 to 15 on average up to 20 mph
and up to 31 at once beside the riders (was 1 to 2, at most 8), at the player's speed up to the species' real top
speed, and drift off (slow, stop, watch) after a while, as the exit band lets the world go, or when the player
stops. No collider, no sound. Details and measurements: `wildlife.md` "On the mushroom trip"; `tests/tripfauna.test.mjs`.

## 7. Cost

The live look (section 5; headless SwiftShader, High, 844 x 390, the chase camera at `?tripgo=<m>`, one frame after
two synced ones, `renderer.info.render` of that frame; HEAD = the commit before):

| Where (camera z) | Look share | Triangles (HEAD) | Draw calls (HEAD) | Paper twins drawn |
| --- | --- | --- | --- | --- |
| before the band, 2705 | 0 | 0.97 M (0.97 M) | 217 (217) | 0 |
| the gate, 2865 | 0.36 | 0.82 M (1.08 M) | 295 (275) | 3023 |
| the grove, 3094 | 1 | 0.53 M (1.07 M) | 265 (264) | 4944 |
| the exit band, 3374 | 0.56 | 1.02 M (1.21 M) | 323 (299) | 2274 |
| out, 3624 | 0 | 1.14 M (1.15 M) | 253 (255) | 0 |

Up to 24 more draws in the bands (both looks' layers of a kind, and the two skies) and none in the grove; fewer
triangles everywhere in it (a paper mushroom is 36 triangles to 72). Memory while the kit is held (from 1.5 km before a
trip to 1.9 km after): the twins' instance buffers (3 mushroom layers of `MUSH_LAYER_CAP` x 20 floats, about 0.7 MB at
High, and 9 small prop layers) and their geometries, one sky material (the dome's geometry is the page's): about 1 MB
next to the tree kit's. Build: the twins and the sky one slice after the trees (a few ms in node terms; not timed on a
phone).

Colourful (section 4a; the same headless SwiftShader, High, 844 x 390, through `t.view` (a synced present, then one
frame): these counts include the shadow and post passes, so they are not the table below's; HEAD = the commit before):

| Where | Mushrooms in view (busiest layer / cap) | Flowers (of 5000) | Triangles (HEAD) | Draw calls (HEAD) |
| --- | --- | --- | --- | --- |
| entry, z 2420 | 1959 (666 / 3000) | 1880 | 1.25 M | 518 |
| mid-field, z 2600 | 5799 (2003 / 3000, 67%) | 3200 | 1.38 M (1.25 M) | 496 (495) |
| before the gate, z 2810 | 6313 (2120 / 3000, 71%) | 3447 (69%) | 1.37 M | 514 |
| the grove, z 3000 | 5703 (1927 / 3000) | 3222 | 1.89 M (1.76 M) | 581 (579) |
| exit, z 5150 (before the trip was cut to a third: no longer in a trip) | 1376 | 739 | 1.70 M | 621 |
| off the field, z 1000 | 0 | 888 | 1.31 M (1.31 M) | 542 (542) |

Fill at z 2810 by preset (busiest mushroom layer / cap, flowers / cap): Low 546 / 1200, 800 / 2240; Medium 1228 /
2100, 1877 / 3920; High 2120 / 3000 (71%), 3447 / 5600 (62%); Ultra 3546 / 6094 (58%), 5857 / 7280 (80%), 1.86 M
triangles.

About 10% more triangles in the field and one more draw (the flowers' layer, empty there before); the ground's
program costs no draw (the same tiles). Off the field nothing changed (z 1000: the same counts; `tools/imgdiff.mjs`
against HEAD 0.10 mean, noise). Placement (node, mid-field, with a ground height per instance): 1.32 ms a cover cell
for 312 mushrooms and 85 flowers. The ground's colour costs a tile build one `fieldGround` a vertex (tiles by a
field only). Low-poly in the field: 0.68 M triangles; Pixar 1.31 M.

Before (the first all-mushroom field):

The all-mushroom field (2026-12-08, the first field at its own place; headless SwiftShader, High, 844 x 390, one
frame after a synced present; a CPU rasteriser: triangles and draw calls are real, timings are not, and these are
not phone numbers):

| Where | Mushrooms in view (of 3 x 2200) | Triangles | Draw calls |
| --- | --- | --- | --- |
| entry, z 2420 (field 0.39) | 1495 | 0.87 M | 220 |
| mid-field, z 2600 | 4421 | 0.91 M | 212 |
| the same, `?trip=0` (grass, flowers, ferns) | 0 | 0.96 M | 216 |
| before the gate, z 2810 | 4779 | 0.90 M | 235 |
| the grove, z 3000 (giants) | 4343 | 1.00 M | 251 |

The carpet costs fewer triangles than the plants it replaces. Ground-cover cells in the field: 2.0 ms each warm
against 1.5 ms off it (361 cells regenerated in the page: 730 ms against 534 ms). Earlier numbers (the field as an
overlay, 30 tries a cell):

Measured headless (SwiftShader, High, 844 x 390, `renderer.info` of the frame; a CPU rasteriser: triangles and draw
calls are real, timings are not):

| Where (`?trip=1&z=200`, riding at 15 mph) | Mushrooms in view (of 3 x 900) | Triangles | Draw calls |
| --- | --- | --- | --- |
| mid-field, z 286, field off (`?trip=0`) | 0 | 2.04 M | 507 |
| mid-field, z 286, field on | 115 | 1.97 M | 511 |
| past the gate, z 372, off | 0 | 1.79 M | 497 |
| past the gate, z 372, on | 600 | 1.62 M | 503 |
| the real site past the gate (`?start=trip:1`, z 3265) | 543 | 2.51 M | 534 |

The mushrooms add about 43k triangles at the thickest (600 x 72) and 3 to 4 draws (the three kinds and the spores;
an empty layer is not drawn), and the grass, flowers and ferns they take the place of more than pay for them: the
frame has 4 to 10% FEWER triangles in the field. The busiest layer is at 210 of 900 (23%: room for a denser preset
or `?tripscale`). Low-poly in the field: 0.37 M triangles; Pixar 0.74 M. Memory: three small geometries and 3 x
900 instance buffers (about 0.2 MB), the spores 320 points. No download. A trip's layout: 2 to 17 ms in node with
the burns warm (section 3). Frame time on a phone: not measured.

## 8. What was looked at

2026-12-08, the live look (section 5; headless SwiftShader, High, 844 x 390, scratch screenshots, not kept), Original:
before the band (`?tripgo=-160`: smooth rainbow caps, painted ground, the page's sky), the gate (0: the grove ahead
already paper under a warmer, peach-tinted haze; the near mushrooms still smooth, as they stand before the band), the
grove (230: the small mushrooms faceted, still in their rainbow hues, the giants over a magenta floor, the sky peach and
pale blue; side by side with HEAD's shot the change is the mushrooms' facets and the warmer sky and haze, the painted
ground and the rainbow as bright as before), a free view up into the sky from the grove (150: the paper sky behind the
giants), deeper in (380: a paper aspen by the tread, paper giants, faceted mushrooms), the exit band (510: ordinary
trees ahead, the painted ground and the rainbow still there), out (760: plain dirt, grass, the lake), the entry close up
(-40: the band's far side paper, the near side as launched); sunset in the grove (the low sun through the giants, the
bands and the bridge read); Pixar at the gate and in the grove and Cartoon in the grove (each turns: paper giants and
mushrooms over its own ground and riders); Low-poly in the grove (unchanged: nothing to turn, no twins built).
2026-12-12, after the owner's answer (Cartoon and Pixar keep their own look, section 5), 844 x 390: Pixar at the gate
(`?tripgo=0`) and in the grove (230), Cartoon in the grove (230): each its own trees, bushes, sky and light, the
giants 'vivid' (white stalks, smooth pastel caps), the small mushrooms smooth, over the trip's painted ground and the
rainbow tread; nothing faceted, nothing of Low-poly's sky. Coherent: the trip reads as the style's own trip.

2026-12-08, a third as long with the rainbow tread (sections 2, 4b; headless SwiftShader, High, 844 x 390, the chase
camera's own view through `t.view` so the trip's kit is shown; scratch screenshots, not kept): the entry (z 2420: the
rainbow already whole on the tread, teal and violet ground, grass still), mid-field (z 2600 and 2700: the bands read as
a rainbow road; the first try, one hue along 70 m with no bands across, put a teal tread on teal ground and a pink one
on magenta, hence the bands and the dark rim), the grove (z 3050: giants over the rainbow, the rim clear), the exit
band (z 3400: giants going, a berm's wall in the edge's green), past it (z 3470: ordinary trees, the ground still violet
and the tread still a rainbow: trees first, then the ground), out (z 3560: plain dirt, grass), sunset in the grove
(darker but the bands and rim read), Low-poly at z 2600 (flat bands, a wide dark rim each side), Pixar at z 2700,
Cartoon at z 2600 (pastel under its bloom, the bands and the rim read). `renderer.info` (the frame of `t.view`):
z 3050 1.92 M triangles, 612 draws (`?trip=0` there: 2.26 M, 522); z 3010 1.94 M, 587; the exit z 3400 1.75 M, 637.
The rainbow adds no draw or triangle (the same tiles, the same program as section 4a).

2026-12-08, colourful (section 4a; scratch screenshots, not kept): the entry (z 2420: the ground already painted
teal, orange and violet under the last grass, the first caps and flowers), mid-field (z 2600: violet and teal floor,
flower clumps in every colour, rainbow caps; the tread a plain dirt ribbon, the brightest warm thing), the grove
(z 3000: the giants over a teal and violet floor), the exit (z 5150, by the great lake: magenta and violet), sunset
at z 2600 (no blow-out from the caps' glow), Low-poly and Pixar at z 2600 (each painted, the tread clear), Cartoon
at z 2600 (paler, pastel under its bloom; the tread clear).

2026-12-08, the field as its own place (`/tmp` screenshots, not kept): the entry (z 2420: grass still, the first
small caps), mid-field (z 2600: red, tan and violet caps out to the cover range on both sides, no grass, the tread
clear), before the gate and the grove (z 3000: giant violet cones and red caps over a carpet of small ones, the
spores rising). In the page at z 2900: the forest cells' trunks and the cover cells' solids hash the same with
`?trip=1` and `?trip=0` (forest 947971994 over 3107 trunks, cover 539720662 over 1086 solids, 403 and 361 cells).

Earlier (the field as an overlay, before it was a place):

Headless screenshots (software GL, 844 x 390, High; `tools/shotset.cjs`, not kept in the repository):

- Original by day at `?trip=1`: mid-field (few, small, hidden in the meadow grass), past the gate (red, tan and
  violet caps along both verges and out into the field, the tread clear), a low close view at the verge (the
  shapes read: a domed cap on a pale stalk, the violet one's glow); `?time=sunset` past the gate (the caps and the
  glow read in the low sun; no bloom blow-out).
- The zone at the great lake's shore (z 3634) and on the Sidewinder (z 4409): a handful in view (6 to 9), as meant;
  the exit field (z 5482): thick again, red caps and tan boletes along the verges under the pines.
- The real site (`?start=trip:1`, z 3265, past the gate in birch forest): caps all along the verges and under the
  trees, the spores showing as small pale-green motes, the tread the brightest ribbon.
- Low-poly (flat facets, cone caps), Pixar and Cartoon at the same place: each in its own palette.
- `?tripscale=30`: a corridor of giant caps 3 to 6 m tall (a preview only: no collider; the tread stays clear).
- In the page, over the first field (z 3100 to 3600, x -156 to 168): the cover cells' `solids` and `tops` and the
  forest cells' `solids` hash the same with the field on and with `?trip=0` (cover f5579919, forest 633601ea;
  8323 mushrooms on, 0 off).

## 9. Not verified

Section 5: frame rate in the bands on a phone (both looks' layers and two skies drawn there: ask for the FPS readout);
whether iOS Safari compiles the warm-up off the frame (`compileAsync` without `KHR_parallel_shader_compile` waits on
the next frames; headless reports the extension missing), so a hitch 1.5 km before a trip is possible; whether the sky
and light crossing over 120 m of trail reads as a change of world in motion rather than as weather; the paper sky's
look on a real screen.

Sections 2, 4b: whether 1.3 km now feels the right length in play (the owner's call; `TRIP_LEN` is the one number);
how the rainbow reads in motion and at a real phone's brightness (the bands drift by z only, they never animate);
whether the berm walls' single edge hue looks right on a real screen; the trip ground shader's few extra instructions
on a phone GPU (no GPU here).

Section 4a: frame rate in the field on a phone (the cards add overdraw: alpha-tested fill rate not measurable here);
the first-sight compile of the field's ground program on a phone (warmed with the trip's kit; a hitch if the kit is
not ready when the first field tile shows); whether the patches read as trippy rather than garish in motion.

Frame rate on a phone (no GPU here: ask for the pause menu's FPS readout in the field); whether the ramp reads as
"growing" in motion; the spores' look on a real screen; iOS shader compile of the new program on first sight (it
compiles when the first field comes into view: a possible hitch).

## 10. Rules that must not break

- The look (section 5): per object by a hash of where it stands against `tripAt` there, the sky, haze and light by the
  camera's `tripAt`; never by time, never `tf-style`; not in Low-poly, Cartoon, Pixar or the tutorial. `tripLook` moves uniforms and
  light colours only. The kit is compiled as drawn (`warmPrograms`: the post chain's scene target; the shadow pass with
  no fog, the pass's side) before it is shown: no program is compiled at a gate. The ground and the tread stay the
  trip's own painted ones; the trees come back before the ground.
- By z only: `tripAt`, `tripRamp`, `fieldAt` are functions of place; never of time, never `tf-style`.
- No collider: nothing the trip adds goes into `solids` or `tops`; forest and cover colliders are the same with the
  field on and off.
- Off the tread: a cap's edge stays `MUSH_CLEAR` off it at its own size; nothing stands on the tread.
- Never in the tutorial or with an editor section; nothing that lays the world out imports `tripplan.js`. (`fauna.js` reads it for the animals' behaviour only, through `tripMood`: no spawn of `faunaBetween`'s, no collider; `tests/trip.test.mjs` lists it.)
- The field is land.js's place: every picker lays out what it did before (`pickPlaceAt` and the `pick*` lists) and
  only leaves out what would stand in a field (`inMushroomField`); a new picker reads the `pick*` lists, never the
  world's (`tests/trip.test.mjs` "laid out as before and left out of the world").
- Original's materials are not edited; the mushrooms' material is its own program; the field's ground is a variant
  program on its own tiles (`tripTerrainVariant`), never a line in Original's ground text. terrain.js reads
  `fieldGround` and `tripZone` for its colour only (`tests/trip.test.mjs` lists it).
- The tread is coloured only by the rainbow (section 4b): a look, never a physics, collider or sound change; the
  ground's patches stay off the tread (`1 - tread`), the flower cards never reach over it, and the dark rim keeps the
  edge readable.

## CLAUDE.md lines as they were before this feature (2026-12-08, verbatim, for `tools/docs_diff.mjs`)

```text
**Headless-testable core** (tests and autopilot depend on it) must not import three.js or touch the DOM: `{util,controls,adapt,ambulance,health,voiceslice,fpsmeter,course,timeofday,boardstyle,styles,menuflow,menumusic,riderload,padnav,rumble,segments,pileup,chatter,tutorial,sectionload,checkpoints}.js`, `rider/{physics,buddy,idle,dims,ragdoll,stepoff}.js`, `world/{land,fauna,passersby,lakeplan,paper,treemetrics,sidewinder,skillplan,brushplan,slowplan,bermjumps,burnplan,meadowcards,vistaplan,sections,sectioncheck}.js`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Mushroom trip
(the owner: "can you add a mushroom field for them to ride through?  I am thinking that they ride through the mushroom field and the art style changes to the low poly one as they ride through and then they are in the low poly world for the next couple of miles and are all talking about the trip they are on."; "You were doing it with the Journey art style before"; "the mushrooms should be normal size as they enter it and then as it switches to the low poly version they are HUGE mushrooms all around them."; "And yes the dialog never mentions they did drugs, just they are finding it trippy and such.") Phase 1: the field. `world/tripplan.js`, `mushrooms.js`; `trip.test`.
Then "When I said Mushroom fild I meant ALL Mushrooms.  Like a field of mushrooms.  I like the idea of having the mushrooms you have there to start appearing and then there is just a whole field of them.  and I like the floating things coming from the mushrooms." and "I feel like you need a new section for the mushroom field rather than adding it to an existing area?": its own place (`land.js` `'mushroom'`).
Then "The mushroom trip needs to be very colorful.  More mushrooms throughout, none of the grey ground, the ground should be covered with flowers and mushrooms.  Colorful and trippy.": `terrain.js`, `tripFlowers`.
Then "When they are on their trip there should be more animals and they should run along sise of them rather than away from them.  It is a good vibe trip!": `fauna.js` `tripMood`; then "And it needs like 10x the animals running along with us.": a herd (`tripfauna.test`).
Then "Now that is trippy!  Ok, 1. It was too long.  It should be about 1/3 the length.  2. The ground should be those trippy colors through the whole thing until you get through it.  I like how the trees came back to \"normal\" first and then the ground gradually did.  The giant mushroom areas are fantastic.   What if the trail was a rainbow?": `treadRainbow`.
Then "Should Cartoon and Pixar also turn Low-poly in the mushroom grove? - No": `!ART`.
Details: `mushroom-trip.md`.
