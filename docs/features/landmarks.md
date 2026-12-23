# Landmarks

The full write-up, moved verbatim from CLAUDE.md (its "Features" entry there keeps the rules that must not break). Paths are from the repository root.

Six kinds of tall built things seen from afar (TV tower, barn, power line, fire lookout, wind turbines, water tower), one per free half slot.
Code: `land.js` `trailLandmarks` / `landmarkAt` / `landmarkCollide`, `world/landmarks.js`; `tests/landmarks.test.mjs`.

**Landmarks** (the owner: "Some more things like a tv tower, etc as well"; `land.js`
`trailLandmarks` / `landmarkAt` / `landmarkCollide`, drawn by `world/landmarks.js`, pinned by
`tests/landmarks.test.mjs`). Six kinds, one in every half slot of the place rotation that has
room (`LANDMARK_PERIOD` = 260 m; even slots are the place itself, odd ones the gap after it):

| Where | What | How far from the tread |
| --- | --- | --- |
| a mountain's crest | **TV tower** (the showpiece): a 140 m guyed lattice mast in orange and white bands with a 14 m antenna, panel antennas, microwave drums, red lights; a fenced gravel compound with a gate and an equipment hut | 17 to 19 m (the fence 9 m) |
| a meadow (every second meadow is a great lake now, so about half as many barns: five in 31 km; four since a grand hill took meadow 13, whose barn is not built) | red gambrel **barn** with white trim, a silo and a rail paddock | 28 to 34 m |
| gap after a stream | **power line**: four lattice pylons 125 m apart, five sagging wires, a cut through the forest | the pylon ahead 21 to 26 m |
| gap after a lake | **fire lookout**: a glazed cab with a green roof on timber legs, stairs zigzagging up inside | 19 to 23 m |
| gap after a cabin | three **wind turbines** (46 m hub, 22 m blades, turning) on an open hillside | 46 to 84 m |
| gap after a river, and at 260 m | old timber **water tower** on six stilts | 19 to 23 m |

The two gaps beside a mountain have no landmark (its zone fills its slot); the one after it
holds the pump track. In z 0 to 31200 (43.4 km of trail; measured 2026-11-29, after the
Sidewinder took two slots; re-measured 2026-12-01 with `node tools/where.mjs landmark`): 51 landmarks
(10 water towers, 4 barns, 7 TV towers, 10 power lines, 10 fire lookouts, 10 turbine groups), one every
851 m of trail on average (249 m at the least,
2543 m at the most). The first of each: water tower s 269, barn 508, TV tower 1003 (its
compound; `?z=985`), power line 1835, fire lookout 2336, turbines 2850.
- **A landmark is a record like a place.** `groundHeight` levels its pad (`lm.pad` = [level
  inside, gone beyond]; the pad ends before the tread, so the riding surface is untouched),
  `treeDensity` clears its yard (`lm.clear`), a power line's cut (`lm.cut`) and the open ground
  toward a tower or the turbines (`lm.field`); `landmarkDistance` keeps trees and ground cover
  off pads and out of walls (`forest.js`, `groundcover.js`); `lm.solids` (circles and turned
  boxes: walls, fences, legs, masts, guy anchors) is what `landmarkCollide` hits, crash cause
  `landmark`. A fire lookout's and a pylon's braced base, a water tower's (and its ladder's foot) are
  solid too (`lmMore`, a non-enumerable `lm.more` that only `landmarkCollide` reads, so the plants and
  whether a landmark is built are as before: `body-collision.md`, "Audit"). Nothing solid is nearer the centre line than `LANDMARK_CLEAR` (3 m), nothing stands
  in water, a cabin's yard, a lookout or before `LANDMARK_START` (z 150: the tutorial stretch is
  untouched, and `landmarkOpen` is 1 there).
- **Siting samples the ground, and the ground reads the landmarks.** While one is being sited
  no other is (`siting` in `land.js`), or each would site the next for ever; its own entry is
  `null` meanwhile, so it is sited on the ground without it. No sited point comes within 180 m of another landmark's pad,
  so the order they are built in cannot matter: the test builds the list backwards in a fresh
  copy of the module and compares.
- **The far-draw rule.** Scene fog has everything by 300 m, so tall steel has its own
  (`farFog` in `landmarks.js`, a `fog_fragment` replacement with a `customProgramCacheKey`): the
  usual haze up to 4 m above the camera's height, easing by 42 m above it to a far thinner one
  (`1 - exp(-(1.25 d / range)^4)`: clear, then gone, nine tenths at `quality.landmarkRange`,
  which is 800 m on Low, 900, 1000, 1100 on Ultra). A mast rises out of the haze over the
  treetops; its foot and anything short fade as the forest does. TV towers and turbines are
  kept to that range, a power line to 600 m, the rest to 330 m. Only the TV tower really shows
  from far: the turbines are white and slim and are seen from their own hillside (the furthest
  of the three, 240 m off, is already pale). Since the third look pass (Original, `LOOK2`) the two heights are
  heights in the view (`RISE`), the curve is cubed and the colour lost to is the sky's: `clear-light.md`, "Third look pass".
- **Levels of detail.** Lattice member by member inside 95 m (`LOD_LATTICE`: at 150 m a 24 cm
  angle is half a pixel and the white bands vanished against the sky); fences, huts, dishes,
  stairs and guy wires inside 240 m; beyond 95 m solid boxes of the same outline (`?look=0`; with `LOOK2` the one becomes the other
  over 124 to 80 m: below). Beyond 170 m
  (`FAT`) the far mast is drawn wider in proportion to distance, so it holds about 4 px at
  844 x 390 all the way out: a real 2.8 m mast is one pixel at 500 m, which is no landmark.
  Its far white bands are grey (`FAR_WHITE`): lit white is the colour of the haze and the mast
  read as dashes. Wires are GL lines (a pixel wide at any distance).
- **From boxes to lattice, never in one frame** (`LOOK2`; TV towers and pylons). Riding in, the lattice comes in round the solid
  boxes (`LATTICE_IN`, 124 to 102 m), and only then the boxes go (`BOXES_OUT`, 102 to 80 m), so the mast is never see-through. Each
  level has its own blended steel while it is between (`_steelFade`, `_show`), opaque steel before and after. Opacity and not the
  forest's coverage in samples: a mast stands alone before a plain sky, where four samples are four small pops. Still in one frame:
  the fences, dishes and guy wires at `LOD_NEAR` 240 m.
- **Lights** are points that never shrink below 6 px (1/65 of the picture's height), never
  quite go out (so a still frame shows them) and dim with distance by themselves. The beacon on
  the antenna flashes every 2.4 s; the pairs down the mast are nearly steady.
- **Where the tower is seen from.** It stands 17 m off the tread near the crest of every
  mountain. From the meadow before (the first: s 400 to 600, 620 to 470 m away) it stands over
  the treetops dead ahead; in the forest between there are only glimpses up the trail; on the
  climb it shows over the open hillside from about 120 m, guys and all. **The forest hides
  anything beside the trail until you are under it**: a 19 m tower 12 m off the tread was legs
  only, the cab out of the top of the picture. That is why the fire lookout and the water tower
  stand 20 m back in open ground running 60 m up and down the trail (`lm.field`), the turbines
  on a cleared hillside, and the power line crosses at a slant (the line is laid through the
  crossing and a pylon standing beside the trail 40 m further on).
- **Drawing.** `Kit` collects stretched unit shapes; `bake` turns them into one mesh per
  material and level of detail (they were instanced meshes per shape first: a water tower was
  seven draws, fourteen with shadows). Timber is a copy of the Structures' material with vertex
  colours (same texture objects, so the planks arrive in both); steel is one Lambert material
  with the far fog, and the short landmarks' roofs, glass and paint use the same without it
  (`paint`), or a lookout's roof would outlast its legs in the haze. Lattices cast no shadows. The rotors are one instanced
  mesh of three, the only thing updated per frame (three matrices).
- Cost (draw calls, triangles, microseconds; software GL): `docs/measurements.md`, "Landmarks".
- Checked in screenshots, not on a phone: `t.landmarks.near` is what is drawn,
  `t.landmarks.group.visible = false` gives the before picture, and `t.sim.reset(s);
  t.chase.snap(t.sim)` moves the rider (see `playtest`).

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "Some more things like a tv tower, etc as well": tall built things seen from afar.
- **One per half slot that has room** (`LANDMARK_PERIOD` 260 m: even slots are the places themselves, odd ones the gap after): why that spacing, reason not recorded.
- **The six kinds and their distances**: reason not recorded beyond the table in this doc (each must be seen from the trail and stay clear of the tread).

## Rules that must not break (moved from CLAUDE.md)

Moved from CLAUDE.md 2026-12-03, full text: Must not break: a landmark is a record like a place (pad, clearing, solids); while one is sited no other is (`siting`), and no sited point is within 180 m of another's pad, so build order cannot matter; nothing solid within `LANDMARK_CLEAR` 3 m of the centre line.

Must not break: a landmark is a record like a place; build order cannot matter (`siting`, 180 m apart); nothing solid within `LANDMARK_CLEAR` 3 m of the centre line.

Original CLAUDE.md text, before the 2026-12-03 trim (`;the rest in the write-up` boilerplate dropped everywhere):

```
Must not break: a landmark is a record like a place; build order cannot matter; nothing solid within `LANDMARK_CLEAR` 3 m of the centre line; the rest in the write-up.
```

Must not break (moved from CLAUDE.md): a landmark is a record like a place; build order cannot matter; nothing solid within `LANDMARK_CLEAR` 3 m of the centre line.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Landmarks":

```text
(the owner: "Some more things like a tv tower, etc as well".) `land.js` `trailLandmarks` / `landmarkAt` / `landmarkCollide`, `world/landmarks.js`; `tests/landmarks.test.mjs`.
```
