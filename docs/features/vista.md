# Vistas, and how far the trail can be seen

The full write-up (CLAUDE.md's "Vistas" entry keeps the rules that must not break). Paths are from the repository root.

The owner (2026-12-01), with a photo: a rider on the tread at the edge of a grassy slope, open green
meadow hills falling away, a pale tan trail winding in S-curves far down and across the valley, a few
tall pines near the camera, long grass in front, far ridgelines in blue haze behind: "I want to make a
spot like this.  Where you can see the trail curving way off into the distance.  Would we need a bit
less trees and such to increase the draw distance this far?"

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "I want to make a spot like this.  Where you can see the trail curving way off into the distance.  Would we need a bit less trees and such to increase the draw distance this far?" (the trail curving off into the distance); then "it is great. 1. Try another one where you can see it going for a long distance in front of you curling and rolling over the hills like the photo I sent." (long views).
- **Why every third mountain's way down**: that is where the trail can already be seen far off (measured in this doc); clearing the forest there and thinning the haze opens it without new geometry.
- **A look only**: tested both ways.

## The answer: what limits how far the trail can be seen (measured 2026-12-01, High, 844 x 390)

Short version: **not the draw distance, and not "too many trees" in general.** The ground is drawn
520 m out and the camera sees 1600 m; trees only matter where they stand between you and the trail.
Four things hid the trail, in this order of distance:

1. **The ground shader lost the tread on far terrain tiles (fixed, everywhere).** The terrain is a
   quadtree: a vertex every 0.5 m within 30 m of the camera, 1 m to 70 m, 2 m to 160 m, 4 m to 330 m,
   8 m to 520 m (`terrain.js` `SPLIT`, `VIEW`). Each vertex carried *how far* it is from the tread,
   unsigned, and the shader drew the tread where that was under about 0.9 m. Two vertices 4 m apart
   either side of the trail both read 2 m, and so did everything between them: on 2 m tiles the tread
   was already broken into dashes, and past about 160 m it was simply gone (telephoto shots of the
   first mountain's valley at 200 to 500 m: only odd dashes where a vertex happened to fall on the
   trail). Now each vertex also carries the distance *signed* across the trail (`aLand.w`, where it
   is the plain trail's; a split's paths and a pump circuit keep the unsigned one), which interpolates
   through zero on the tread whatever the spacing: the tread is continuous to the end of the terrain.
   Where the nearest point on the trail jumps (the inside of a bend, between a mountain's legs) the
   signed value flips too, but there the unsigned one is 6 m and more and wins (`smoothstep(4.5, 6.5)`
   in the shader). Checked old against new from above at a mountain's hairpins (near and 250 m), a
   Sidewinder hairpin, a trail split and a pump circuit: no stray lines; outside a vista the split
   and the Sidewinder views changed by 0.02 to 0.5 of 255 (`tools/imgdiff.mjs`), the far ones
   because the far tread now shows. Cost: one more float per vertex, no draw call, no texture.
2. **The haze.** Exponential-squared fog, density 0.0062 on High: the ground is 58% fog at 150 m,
   79% at 200 m, 91% at 250 m and 97% at 300 m. On a mountain top it thins (`HAZE_LIFT` 0.42): 40%
   at 200 m, 69% at 300 m, 87% at 400 m. That is what hides where the trees stop (below). It costs
   nothing to change: it is one uniform.
3. **Trees, but only those on the sight line.** From 30 to 40 m up, the trail 300 m off is seen
   about 6 degrees down: over the last 200 m before it, the sight line is lower than a tree, so any
   tree within a few metres of the line there hides it. With the forest at its usual density (and
   every tree within 22 m of the tread kept: `forest.js` `THIN`) a trail through forest cannot be
   seen from above at all, whatever the draw distance. Trees far from the sight lines do not matter,
   and far trees are cheap: past 72 m they are impostors (one quad each), past 340 m (`treeRange` on
   High, 220 on Low) they are not drawn at all, which the haze hides. **So: fewer trees only where the
   view goes (the valley you look down into), not fewer trees everywhere.** Opening up the valley
   made those views cheaper, not dearer (below).
4. **The land itself and pixels.** The trail must be *below* you and the slope between must not
   hide it (a convex brow does: the mountain's terraced face hides its own legs just below the crest).
   And 1.6 m of tread is 1.9 CSS px wide at 300 m, 1.1 px at 500 m (the lens is 352 px per radian
   here): past about 450 m it is a thread whatever else is done.

Also checked and not a limit: the camera's far plane (1600 m); the three far ranges of hills (drawn
in the sky dome, behind everything, for nothing); the shadow map (48 m radius, casters to 180 m
up-sun: irrelevant to far ground, which gets the cheap canopy dapple).

**The cost of simply seeing further.** Raising the terrain's `VIEW` from 520 to 800 m would add about
18 root tiles (8 m vertices, about 2,500 triangles each: one draw call each in the colour pass, none
in the shadow pass), so very roughly +18 calls and +45k triangles, and the land past 340 m would be
bare (no trees drawn there), which is why the haze has to stay thick enough to hide it. It was not
done: the brief said not to raise the global view distance, and in a vista the haze reaches 88% at
520 m anyway.

## Where the trail can already be seen far off: every mountain's way down

A scan of the height field alone (no trees; `groundHeight` sight lines from 2.5 m above the tread to
points of the trail 100 to 650 m ahead) along z 0 to 31200: the best places to see the trail far
ahead are a mountain's first legs down (and the first grand hill's crest). From s0 + 30 to s0 + 140
every mountain sees 20 to 39 of 56 such points, 30 to 40 m above the valley it looks down into; the
first is about 1.4 km of trail in. What hid them was the forest on the lower face and on the valley
floor, and the haze. So a vista **builds no new trail**: the owner's mountain is the hill, its
switchbacks and the valley trail beyond are what you look down on.

## A vista

- **Where** (`src/world/vistaplan.js`): the mountain in every third round of the place rotation, slot
  2 and then every `VISTA_EVERY` 18 slots, unless a Sidewinder took that slot (`isVistaSlot`). In z 0
  to 31200: 3, at slots 2, 20 and 38 (lookouts at z 1040, 10400, 19760; 1.4, 13.7 and 27.4 km of trail
  in), on both courses but the first: **on the Sidewinder course the first vista is slot 20 (z 10400),
  not within 6 km** (its own Sidewinder takes slots 1 and 2). `?start=vista` or `vista:2` (Start at:
  80 m of trail before the lookout, on the crest). `node tools/where.mjs vista`.
- **The record** (`vistaAt(k)`, `trailVistas(s0, s1)`): `{ kind: 'vista', k, s (the lookout, the
  place's s0), a / b (the corridor along z: s - 40 to s + 620), foot (s + 250, the mountain's foot),
  side, top, level, lx / lz, trees }`. It reads the place record and the trail's line only (`placeAt`,
  `trailX`, `trailDX`, `nearestTrail`, `sweepLine`): never the ground, a landmark or a sign.
- **The open valley** (`vistaOpen(x, z)`, multiplied into `land.js` `treeDensity`, and into
  `hillBare` so the understory is all but gone too): no forest from `a` to `b` across `VISTA_FACE` 150 m
  either side of the line the trail swings about (`sweepLine`: the zigzag swings 95 m either side of
  it), narrowing to `VISTA_VALLEY` 120 m past the foot, the edge wandering 15 m and the forest coming
  back over 45 m; it fades in over 30 m of z before `a` and out over 60 m after `b`. Worst change
  across a metre 0.096 to 0.110 (on the ragged edge; the burnt forest's is 0.115). Each corridor holds
  its mountain, the TV tower on the crest (its pad and yard as before), the pump track and circuit,
  **the stream after the mountain with its ford** (so that stream runs through open meadow: the
  stream reference view at z 1558, `tools/gpucost.cjs`, changed too), and a steep drop at its far end
  (s0 + 615 to 672); the second also a seesaw. No burn and no brush run (tested).
- **Pines framing the view: none for now** (`VISTA_PINES` [0, 0]; Pop-in below). The code is there:
  6 to 9 tall pines (scale 1.12 to 1.42) just uphill of the first leg down (the side away from the
  valley), 9 to 22 m off the centre line, at least 7 m from any leg and 16 m from the lookout,
  `forest.js` planting them like the grand hills' trees and skipping any by a landmark's pad or a sign.
  They framed the shot as in the photo, but one of them popped every time.
- **The ground** (`terrain.js`, `aBerm.w` = how much in a vista's corridor): off the tread the grass
  layer is greener and evener (`* (0.8, 1.05, 0.62)`, a large slow variation instead of the patchy
  one), and no canopy dapple is drawn on it past the shadow map (`owNoCanopy`, env.js: there are no
  trees to cast it; the dapple's blotches had been the same size and paleness as the far tread); the
  tread is 14% paler, and from 150 m to 450 m away its edge widens by up to 0.9 m either side (the worn
  verge reads as part of it far off), so it stays about 2.7 px wide at 450 m instead of 1.3. Nothing
  changes within 150 m.
- **The haze** (`env.js` `VISTA_LIFT` 0.55, `vistaView`): while the camera is on the crest, the face or
  just past the foot, the haze thins to 0.45 of itself: 27% at 200 m, 50% at 300 m, 71% at 400 m, 88% at
  the terrain's end (520 m), so the end of the ground and of the drawn forest (340 m) stay in the haze.
  Eased in and out over time like the mountain's, which it replaces there.
- **Sight lines** (`tests/vista.test.mjs`, from 2.5 m above the tread at s + 40 to s + 90, to the trail
  150 to 550 m ahead, inside the corridor): at best 35, 36 and 29 of 41 points in sight over the land,
  the farthest 532 to 553 m off, from 28 to 41 m above the valley; and wherever such a sight line is
  within 25 m of the ground, more than 30 m from the eye, `treeDensity` there is under 0.02.

## What it changes, and what it does not

- **Nothing in the world moves.** Every list `tools/where.mjs` knows (31 of them, signs included) and
  the ground along the trail and 20 m and 45 m off it every 7.3 m were dumped for z 0 to 31200 on both
  courses before and after: byte for byte the same. The test re-checks it in child processes with
  vistas on and off (`setVistas(false)`). Only `land.js` (`treeDensity`, `hillBare`), the pictures
  (`terrain.js`, `ruts.js`, `forest.js`, `env.js`), Start at and segments import `vistaplan.js`. What
  does change, as with any open land: the forest, the ground cover (grass and flowers where trees were),
  and which animals live there (`fauna.js` `habitat` reads `treeDensity`: deer and rabbits in the
  valley where there were squirrels).
- **Segment**: "Vista · km 1.0", from the lookout to the mountain's foot (`segments.js`), besides the
  slot's own "Mountain 1".
- **Cost** (`tools/gpucost.cjs`, High, day, two friends, after 3 s of autopilot; before / after; frags
  are shaded fragments per screen pixel, ms is SwiftShader's, a relative measure only):

  | view (z) | calls colour + shadow | triangles | frags | ms scene |
  | --- | --- | --- | --- | --- |
  | 1040 crest | 166 + 71 / 159 + 61 | 1.05M / 1.03M | 1.64 / 1.55 | 757 / 672 |
  | 1085 first leg down | 165 + 69 / 154 + 61 | 1.10M / 1.05M | 1.74 / 1.58 | 795 / 751 |
  | 1135 second leg | 160 + 78 / 133 + 59 | 1.10M / 0.96M | 1.61 / 1.29 | 1334 / 623 |
  | 1300 the foot, pump track | 201 + 78 / 158 + 54 | 1.56M / 0.92M | 1.77 / 1.42 | 2281 / 581 |
  | 1558 the stream | 190 + 79 / 156 + 57 | 1.60M / 1.00M | 2.25 / 1.60 | 2364 / 687 |
  | 7325, 7375 (a mountain that is not a vista) | 158 + 69, 175 + 74 / the same | the same | the same | the same |
  | 120, 496 (forest, meadow) | the same | the same | the same | the same |

  A vista is cheaper than the same mountain without one, by a fifth to a half: the forest it removes
  costs more than anything it adds. The terrain shader's vista branch is skipped outside a vista (the
  distance for the verge is only worked out inside one). Nothing is drawn or added outside the corridor.
- **Pop-in** (`tools/popmeter.cjs`, High, day, solo, 7 m/s). With the pines, the first leg down (z 1053
  to 1093) measured 202 changed px per metre against 75 on the same stretch of a mountain that is not a
  vista (z 7290, k 14), nearly all of it one event: at z 1088, 7121 px (2% of the screen) relit at once
  on and around a pine near the camera's right edge, in the forest stage and the caster stage alike
  (the trunk stays drawn; its light and a strip of ground beside it change: a shadow, not the tree
  vanishing). Planted 14 to 26 m out instead it came back at z 1096 (7702 px); a smaller scale did not
  help either. The grand hills' planted trees (the same `forest.js` path) show nothing of the kind over
  the first hill's crest (z 6683 to 6734: 53 px per metre, worst 348), so it is this placement, not
  the planting code; the cause was not found. So the pines are off: without them the stretch measures
  52 changed px per metre from z 1056 down to the hairpin (z 1139), worst single event 664 px: less than the
  plain mountain's 75. Sunset and vistas 2 and 3 were not run through the meter. Left to a follow-up (put the pines back once a pine standing there no longer pops).

## Screenshots (software GL, `?frames=3`, 844 x 390, High; solo)

The first leg down (`?z=1085`, `?z=1120`, 1.5 s at 5 m/s), from the eye on the brow (`t.view` from 2.5 m
above the tread at z 1080 toward the valley), from 75 m up over the first leg (`t.view([60, 75, 1075],
[-10, 2, 1400])`), by day and at sunset, the second leg, vistas 2 and 3. **Against the photo**: from 75 m
up it is the photo's picture: the trail winding away in S-curves down an open green valley between
forest edges into blue haze and far ridges. From the rider's view: the long grass at the edge, the
slope falling away to one side and the far ridges in haze are there; the pines near the camera were,
until they were taken out (Pop-in); the trail is seen
below as a pale thread winding across a green valley: the leg below crossing the slope on the
right-hand side of the shot on the second leg, and from the brow and the first legs the valley trail 160 to 540 m off, about 2 px
wide (vista 2 from its first leg shows it best: a pale thread winding down the middle of the valley). **What is missing**: the legs just below
the crest are hidden by the terrace brow; the far trail is a thin pale line, not the wide ribbon of the
photo (a real trail's worn verge is wider than ours), and fades into the haze by 450 to 500 m, where the
photo's runs to the horizon; the valley is one smooth green, without the photo's rolling folds; at
sunset the valley toward the sun is washed out by the glare in the haze. On the first leg down the
valley lies to the left, under the speed readout and Redwood's speed picker; on the second, to the right.
On Low (trees drawn to 220 m, thicker haze) the valley reads the same nearer in; the bare land beyond the
drawn trees shows faintly at the horizon (one shot). At sunset the valley toward the sun is glare.

## Not verified here

Frame rate (software GL only), the look on a phone's screen (a 2 px line on a real display), the Low
preset beyond one shot, whether this is the spot the owner pictured.

# Long views: the second kind of vista

The owner (2026-12-01), of the first: "it is great. 1. Try another one where you can see it going for a
long distance in front of you curling and rolling over the hills like the photo I sent." The photo: a wide
pale dirt trail curving away over many rolling green hills to the horizon, folds of land, blue haze, a few
framing pines.

## Design: what was measured, what was picked

1. **Real rolling terrain (a height term added to the land in a zone) was evaluated and not built.** A
   prototype added a designed profile R(z) to the tread and the ground (outside `smoothBase`, so no picker
   would see it) and scored sight lines from 2.3 m above the tread to the trail 100 to 1400 m ahead. Two
   findings decided it:
   - The land already rolls along the trail: its lie (`landLie`) climbs and falls 8 to 15 m within a few
     hundred metres, with grades of 0.14 to 0.25 in the windows looked at (cabin 47 to mountain 50, cabin
     23 to mountain 26). Any added swell has to stay under about 0.06 of its own grade or the sum is
     steeper than a mountain's switchbacks.
   - The dry stretches where land may be reshaped are short: water (a stream's or river's reach is about
     115 m of z either side; a lake's 190), cabins, pump tracks, a long steep's footprint and the next
     mountain must be left alone (zero or constant there). Between them, 90 to 420 m. Raising or sinking
     swells in those changed the points seen from a low viewpoint by 0 to 2 of 68.
   - What decides how far the trail is seen is **height above the land**. A scan of the height field alone
     along all of z 0 to 31200 (`groundHeight` sight lines, every 40 m) put every top place on a
     mountain's way down or a Sidewinder's top: from 20 to 200 m past a mountain's lookout, 30 to 43 m
     above the land ahead, the trail shows at 16 to 42 of 53 points 100 to 1400 m ahead, in 3 to 7 runs
     (the faces toward you; the dips behind crests hidden): rolling, out past a kilometre.
2. **So a long view is a look, like the first kind: it changes no ground.** It takes the mountains between
   the first kind's, and opens and draws the land beyond them much further.

## A long view

- **Where** (`src/world/vistaplan.js`): the mountain of slot `ROLL_FIRST` 26 and every `ROLL_EVERY` 18 slots
  after (26, 44, 62, ...; the first kind is 2, 20, 38, ...), unless a Sidewinder took it (`isRollSlot`). In
  z 0 to 31200: two, lookouts at z 13520 and 22880 (k 26, 44), the same on both courses. `?start=longview`
  or `longview:2`; `node tools/where.mjs longview`. Segment "Long view · km 13.5", from the lookout to the
  corridor's end (`b`). Scored with the land alone (`tests/vista.test.mjs`, from s + 40 to s + 200): 22 and
  29 points of the trail 150 to 1400 m ahead in sight, in 6 and 4 runs, the farthest 1270 and 1392 m off.
  (Mountain 62, the third, scored 29 of 53 in the scan.)
- **The record** (`rollAt(k)`, `trailRollVistas`): `{ kind: 'longview', k, s (the lookout), a / b (s - 40
  to s + `ROLL_AFTER` 1450), foot (s + 250), side, top, level, lx / lz }`, from the place record only.
- **The open land** (`vistaOpen`, which multiplies the first kind's and this one's, so `land.js`
  `treeDensity` and `hillBare` are unchanged): no forest from `a` to `b`, `ROLL_FACE` 540 m either side of
  the line the trail swings about down the face and `ROLL_WIDE` 540 m beyond it (the code allows the two to
  differ), edges wandering 25 m, the forest back over 60 m; fading in over 30 m of z and out over 80. Why so
  wide: trees are drawn out to 340 m on High (`treeRange`, 400 on Ultra), and in thin haze a tree coming into
  that range pops in where everyone sees it, and the forest beyond the drawn trees shows as bare land. So
  wherever the haze is thinned, no tree stands within 400 m ahead or to either side of the trail (tested,
  every 10 m, every 15 degrees): from anywhere on the zigzag (95 m either side of the line) the forest is
  beyond the drawn range. Narrower corridors were tried: at 150 down the face a sight line to the lower legs
  passed through trees; at 200 and 300 the chase camera on a leg (the legs run across the slope) looked at a
  strip of forest 100 to 250 m past the hairpin with bare painted land behind it. Each corridor
  holds its mountain and TV tower, the pump track and circuit, the stream (and ford) and the small lake
  after it; no burn, no brush run (tested).
- **Far ground** (`terrain.js`): while the camera is in a long view (`rollFar(z)`: from 260 m of z before the
  lookout, whole from 60 m before it to 380 m before `b`, gone 180 m before `b`) the ground is drawn out to
  `FAR_VIEW` 1500 m instead of 520, grown and shrunk with the camera so the terrain builds the new tiles a
  few at a time (one a frame). The root tiles are now 512 m: one splits into the old 256 m roots within
  `SPLIT[512]` 640 m, so outside a long view the tile set is exactly what it was, and past 640 m a long view
  draws 512 m tiles with 16 m vertices (a quarter of the draw calls 256 m roots would take). Water
  (`water.js`) is built as far ahead and behind (`far` 1500, along z only: across, a stream's far cells were
  200 draw calls for sub-pixel water), so the lake a kilometre off is no dry hole; in a long view its cells
  are built two wet ones a frame and up to 64 in all (thousands of dry far cells at two a frame would have
  taken a minute); elsewhere two a frame as ever.
- **Far meadow and far tread** (`terrain.js`, uniform `uFar` from `env.js` `shared.uFar`: `rollView` at the
  camera, eased like the haze): past 300 to 450 m from the camera all ground is drawn as the corridor's
  meadow (`owLong`: grass layer, even sward, no canopy dapple), so beyond the drawn trees there is green
  rolling land, not bare forest floor; the tread keeps the first kind's widening (0.9 m from 150 to 450 m)
  and then widens by 0.0026 m per metre on (at most 2.2: 3.3 m either side at 1.2 km, under the 4.5 m where
  the shader hands the signed distance over to the unsigned one), and is up to 30% paler from 200 to 600 m.
  The folds: off the tread the slope's lean to the sun (`dot(normal, sun) - sun.y`, clamped to 0.15) is
  shaded 2.2 times harder, so far hills read as hills. None of this applies when `uFar` is 0: the first
  kind and everywhere else are unchanged.
- **The haze** (`env.js` `ROLL_LIFT` 0.85, `rollView`: from 40 m before the lookout, whole from it, to
  `ROLL_HAZE_END` 520 to 400 m before `b`, inside the corridor: the forest beyond `b` comes into Ultra's
  400 m tree range only once the haze is back): on High 0.0062 becomes 0.00093: 27% at 600 m, 58% at 1000 m, 86% at the end of the ground
  (1500 m). The ground reaches its far view before the haze thins and shrinks back only once the haze is
  back (tested: wherever `rollView` is over 0.05, `rollFar` is over 0.99).

## What it changes, and what it does not

- **Nothing in the world moves** (but the animals: who lives where follows `treeDensity`, so the open land
  has deer and rabbits instead of squirrels, and two more bears in z 0 to 25500, 21 instead of 19, both on the
  second long view's open land: `tests/fauna.test.mjs`'s bound went from 0.6 to 0.65 a km): every list `tools/where.mjs` knows (31) and the ground along the trail and
  20 m and 45 m off it every 7.3 m, z 0 to 31200 on both courses, before and after: byte for byte the same.
  The test re-checks it with vistas on and off (lists now to z 25000, past the second long view, and 1.6 km of
  each long view's ground, 45 m and 160 m off). Pictures only: forest, ground cover, animals' habitats (they read `treeDensity`), haze, far ground.
- **Cost** (`tools/gpucost.cjs`, day, two friends, 3 s of autopilot at 7 m/s from that z; before / after;
  frags are shaded fragments per screen pixel, ms SwiftShader's, a relative measure only):

  | view (z), High | calls colour + shadow | triangles | frags | ms scene |
  | --- | --- | --- | --- | --- |
  | 13560 the crest of the first | 162 + 67 / 176 + 54 | 1.11M / 1.08M | 1.43 / 1.35 | 779 / 691 |
  | 13650 first leg down | 171 + 77 / 164 + 56 | 1.43M / 1.04M | 2.77 / 1.33 | 2212 / 818 |
  | 14050 the valley, by the stream | 195 + 78 / 187 + 55 | 1.73M / 1.04M | 2.37 / 1.31 | 2685 / 780 |
  | 22920 the crest of the second | 167 + 68 / 175 + 55 | 1.11M / 1.09M | 1.63 / 1.35 | 919 / 1171 |
  | 23400 its valley | 187 + 79 / 183 + 57 | 1.72M / 1.03M | 1.84 / 1.32 | 2695 / 780 |
  | 120, 1040 (forest, the first vista) | the same | the same | the same | the same |
  | sunset, 13560 / 13650 / 14050 | 163 + 69 / 177 + 54, 172 + 78 / 165 + 57, 196 + 78 / 188 + 57 | 1.11M / 1.08M, 1.42M / 1.04M, 1.73M / 1.04M | 1.43 / 1.35, 2.77 / 1.32, 2.37 / 1.30 | 912 / 672, 3196 / 731, 2887 / 672 |
  | sunset, 22920 / 23400 | 168 + 73 / 176 + 55, 188 + 79 / 184 + 57 | 1.10M / 1.09M, 1.72M / 1.03M | 1.63 / 1.35, 1.85 / 1.32 | 1355 / 679, 3066 / 755 |

  | view (z), Low | calls colour + shadow | triangles | frags |
  | --- | --- | --- | --- |
  | 13560 | 150 + 60 / 169 + 51 | 0.46M / 0.49M | 1.26 / 1.14 |
  | 22920 | 155 + 65 / 170 + 52 | 0.48M / 0.48M | 1.35 / 1.18 |
  | 14050 | 179 + 76 / 185 + 52 | 0.67M / 0.50M | 1.60 / 1.19 |

  At the crests the far ground costs 8 to 19 more colour-pass calls (the 512 m tiles and the 256 m ones from
  520 to 640 m in the frustum, a few lake cells) and the shadow pass 9 to 13 fewer (no forest); everywhere
  below, the open land makes it cheaper than the same mountain was. Before the far water was limited to
  ahead (the first try built it 1500 m across too: a stream's cells off to the side) the crests cost 55 to
  66 more calls. (Measured again with the final 540 m by 1450 m corridor: the same calls, fewer impostors.)
  Pop-in (`tools/popmeter.cjs`, High, day, solo, 7 m/s): over the crest and first leg (z 13561 to 13577,
  56 m of trail) 54 changed px per metre, all terrain tile swaps (worst 1181 px), against 52 on the first
  kind's way down and 75 on a plain mountain; from z 14383 to 14476 (toward where the haze comes back)
  forest 0, cover 0, terrain 15 px per metre (the 274 of "movers" there are people and animals). CPU: 512 m tiles build in the same time as any tile (35 x 35 samples), one a frame; the far
  water's dry cells cost nine `waterAt` calls each, 64 a frame.

## Screenshots (software GL, `?frames=3`, 844 x 390, High unless said; solo)

From 2.5 m above the tread 100 m past each lookout looking along the trail 800 m ahead (day, sunset, Low),
75 m up over the first leg, 200 m up over the valley looking back across the bends 600 to 1000 m off, the
chase camera on the first leg (day, sunset), in the valley 520 m on and past the corridor's end.
- **From the way down** it is the photo's picture: open green land rolling away in folds to a blue haze, the
  trail a pale line curling across it, over one rise, out of sight in the dip behind, back on the next; a
  few pines at the edge of the shot (the forest's edge on the far side of the face). From 75 m up: the whole
  valley rolling away to the horizon with the trail winding through it, which reads best of all.
- **From 200 m up over the bends**: the tread continuous out to a kilometre, no stray lines where the
  signed distance flips (the widened half width stays under 4.5 m).
- **In the valley** (chase camera): the trail climbing the next rise ahead between meadow and flowers.
- **Past the end**: back in the forest, the haze back (the far ground shrinks behind it).
- **Sunset**: the meadow gold, the valley toward the sun washed out by glare, as in the first kind.
- **Low**: the same picture with fewer plants; the haze is thicker (0.0085 x 0.15).
- **Elsewhere nothing changed**: free-camera shots at z 120, 496, 1558, 7325, 10450 and 19800 (a vista of
  the first kind) old against new (`tools/imgdiff.mjs`): 0.00 to 2.4 of 255 mean, the same pictures (the
  differences are LOD dither and wind, as two runs of one build give); 7325 read 14.6 because the run had
  moved the rider a metre: the same trees, plants and light.

## Not like the photo yet

- The far trail is a 2 to 3 px thread, not the photo's wide ribbon; widening it more would need more than
  the shader's 4.5 m signed-distance handover allows on far tiles, and would look like a road near by.
- No framing pines close to the camera (the first kind's pop is still unexplained: left off).
- The rolling is the land's own (8 to 15 m swells over a few hundred metres): gentler than the photo's.
- The haze is thinner but still hides the land past about 1.2 km: the photo runs to the horizon.
- On the face the view lies to one side or the other of each leg: from the chase camera the long view is
  ahead only on the stretch after a hairpin that faces down the valley.

## Not verified here

Frame rate on a phone (software GL only: the extra far tiles and water cells are draw calls a phone pays
for); how the 2 to 3 px far ribbon reads on a real screen; sound, touch.


## Rules that must not break (moved from CLAUDE.md)

Must not break: a look only (tested with and without); terrain's signed trail distance (`aLand.w`) keeps the far tread; far ground before thin haze (`rollFar`).

## The CLAUDE.md entry in full

Moved here word for word on 2026-12-03 to make room in CLAUDE.md (the owner's quotes stay there too).

Long views (then "it is great. 1. Try another one where you can see it going for a long distance in front of you curling and rolling over the hills like the photo I sent."): mountains 26, 44, ...: open, thin haze, ground to 1500 m.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Vistas":

```text
(the owner, with a photo: "I want to make a spot like this.  Where you can see the trail curving way off into the distance.  Would we need a bit less trees and such to increase the draw distance this far?") Every third mountain's way down: no forest, less haze. `world/vistaplan.js`; `tests/vista.test.mjs`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Vistas
(the owner, with a photo: "I want to make a spot like this.  Where you can see the trail curving way off into the distance.  Would we need a bit less trees and such to increase the draw distance this far?") Every third mountain's way down: no forest, less haze. `world/vistaplan.js`; `vista.test`.
Long views (then "it is great. 1. Try another one where you can see it going for a long distance in front of you curling and rolling over the hills like the photo I sent.").
Details: `vista.md`.
