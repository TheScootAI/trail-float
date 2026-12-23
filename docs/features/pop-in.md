# Pop-in

The owner: "there is too much pop in, especially from shadows". Measured, not
guessed, with `tools/popmeter.cjs`: it rides the autopilot at 7 m/s and at every 0.25 s step
draws the SAME camera several times, first with every streamed set as it was, then after each
of `present()`'s updates in turn (each called as many times as the game would have in that
time): the shadow box (`env.update`), terrain tiles, the forest's visible LODs, the forest's
shadow casters (split off by putting the old `p.shadow` buffers back), ground cover, places /
signs / landmarks, animals and traffic. A pixel that changes between two of those pictures
changed because a set changed, not because the camera moved; fades done in a shader by
distance are the same in both and do not count. It prints changed pixels (any channel over
10/255) per metre ridden for each stage, the worst events, and with `shots` the before / after
pair of the five worst. Software GL: 3 to 25 s a step, so 12 s of riding is 4 to 25 minutes.
`__tf.env`, `.terrain`, `.structures`, `.traffic` and `.draw()` exist for it.
- **What it found** (844 x 390, 83 m of dense forest from z 660, and the first meadow from z 380;
  changed pixels per metre ridden):

  | | forest LOD swaps | forest shadow casters | everything else |
  | --- | --- | --- | --- |
  | Low, sunset, forest | 1841 | 2730 (single events of 20% of the screen) | 8 |
  | Low, day, forest | 2392 | 177 | 7 |
  | High, sunset, forest | 2265 | 295 | 7 |
  | High, day, forest | 2805 | 26 | 8 |
  | Low, sunset, meadow | 431 | 588 | 82 (animals 68) |
  | High, day, meadow | 241 | 6 | 48 (animals 33) |

  **On High, the owner's preset, the biggest measured pop was the LOD0 to LOD1 swap**, not
  shadows (26 px/m of shadow pop by day, 295 at sunset): a crown changing its leaves reads as
  its light and shade jumping. Shadow pop dominated on Low and at sunset.
  Terrain tile swaps, ground cover (its rank fade works), places, signs and the shadow box's
  own movement were all near nothing. Two causes, both in `forest.js`:
  1. **Shadow casters were "every tree within the mid-LOD ring"** (`p.lod1`, 72 m on High, 40 m
     on Low, under half that for short plants). Shadows are drawn out to 0.95 of
     `shadowRadius`, and a tree's shadow is h / tan(elevation) long: 1.4 times its height by day,
     6.7 times at sunset. So trees further up-sun than the ring cast nothing, and when one
     entered the ring a whole stripe of shade landed on the ground in view at once (and bushes
     popped their shade within 20 to 30 m even by day).
  2. **LOD0 to LOD1 was a hard swap** (`d < p.lod0 ? 0 : 1`): a near tree's whole crown changed
     its leaves at 26 m on High, 15 on Low.
- **The fixes** (no density was thinned):
  1. **The sun-direction caster rule.** (Since 2026-12-23 not the disc but what the camera sees of it, further out: "Shade further ahead".) A tree casts if its shadow can reach the disc where
     shadows are drawn: `castsInto` in `util.js` (pinned by `tests/shadowcast.test.mjs`): the
     segment from its foot, down-sun, `(top - low) / tanElev` long (top of the tree, `low` the
     lowest ground in the disc less a metre, sampled at nine points), widened by its crown,
     against the disc of `fade[1] + CULL_MOVE` round the camera (`shadowPlan()` in `env.js`).
     **Casters must be added outside the zone where shadows are visible**: a caster whose
     shadow cannot reach the end of the shadow-to-dapple fade changes nothing on screen, so it
     can come and go. Cells beyond the near ring that can cast are looked at tree by tree
     (`ring` in `Forest.update`).
  2. **The cap, never a hard cut.** At sunset that reaches 200 m up-sun, so casters are kept to
     `quality.shadowCap` (120, 150, 180, 220 m; since the golden-hour work 1.5 times that at a
     sunset, `casterCap(quality)` in `env.js`: with sun between the trees the thinning showed, see
     `time-of-day.md`, "Golden hour") and over its last 30% a caster thins to a line
     about its trunk in the depth pass (`uShadowCap`, `uEye` in `trees.js`), so its shadow
     narrows away. The thinning is continuous, but it is still change the camera did not
     cause, and the meter counts it under "shadow box" (where `uEye` moves). **The cap decides
     how much of it there is, not the way the caster shrinks**: on Low at sunset, sinking the
     caster into the ground gave 64 px/m with the cap at 120 m and 549 with it at 100; thinning
     it gave 65 at 120 and about 1200 at 100 (a 26 m probe). Below about 120 m the thinning zone
     holds the trees whose long shadows fall right round the camera. Thinning was kept because
     a sinking tree's 150 m shadow draws back several metres per metre ridden, where a thinning
     one narrows by centimetres. Starting the thinning at half the cap moved more trees at once
     and was worse (7491 px for one step against 8 at 70%). The light stands `shadowCap +
     shadowRadius + 40` m up-sun so no caster is behind its near plane; the bias is scaled to
     keep it the same in metres as with the old 419 m depth range.
  3. **LOD0 to LOD1 cross-fade** with complementary dither (see "LOD cross-fade" in `CLAUDE.md`).
  4. **Cheaper casters**: `shadowLeaves` is a sixth of the cards at 2.35 times the size (was a
     quarter at 1.9; about the same cover), because the rule picks many more trees at sunset.
  5. **A darker dapple on forest ground at a low sun** (`DAPPLE_DEEPEN` in `env.js`, 0 by day so
     the day's shader text is unchanged; `owOpen`, set by the terrain from its openness, so
     meadows keep the day's dapple). With the new casters real sunset shade covers nearly all
     of the forest floor near the camera, and the old dapple beyond the shadow fade showed as a
     lit band 25 to 45 m out (seen from 6 m up looking 45 m ahead, `t.view`): the meter cannot
     see it, it is a fade by distance, not a set change.
- **Mountain climb** (Low, sunset, z 930): 914 -> 615 px/m, but 552 of the 615 is the far casters
  thinning (`uEye`): up-sun trees stand high above the trail there, so more of them are in the
  thinning zone. No single event over 3300 px, edges of long shadows narrowing; before, the
  forest's hard pops reached 17,000.
- **After** (px per metre ridden, `?popfar=0` -> default on one server, so each pair is a real A/B; the sunset forest
column's "before" is from the other checkout and only indicative):

| fade | forest, day, z 380/660/1400 | forest, sunset (indicative) | brush run, day | brush run, sunset |
| --- | --- | --- | --- | --- |
| bushes: full mesh into mid LOD (now 12.2 to 18 m) | 109 -> 372 | 164 -> 202 | 5257 -> 1219 | 4940 -> 1341 |
| bushes: mid LOD into billboard (now 44 to 54 m) | 512 -> 180 | 484 -> 164 | 931 -> 340 | 916 -> 312 |
| trees: mid LOD into billboard (unchanged) | 483 -> 465 | 680 -> 434 | 843 -> 823 | 1611 -> 708 |
| trees: full mesh into mid LOD (unchanged) | 193 -> 199 | 114 -> 156 | 1606 -> 1677 | 2018 -> 1785 |
| ground cover (unchanged) | 301 -> 293 | 267 -> 243 | 218 -> 217 | 181 -> 165 |
| all | 1598 -> 1509 | 1709 -> 1199 | 8855 -> 4276 | 9666 -> 4311 |

Read honestly: **in a brush run** all of drawing-in by fades is half (the bushes' rows 64 to 77% less, well outside the
meter's spread). **In the ordinary forest by day it is about the same in total (-6%)**: the bushes' billboard handover
is two thirds less, but their full-mesh handover, now at 12 to 18 m, changes more pixels than it did at 7 to 11 m
(109 -> 372; at 7 to 11 m most bushes beside a forest trail are below or beside the view, at 12 to 18 m they are in
it). What did change everywhere is where it happens: nothing small now changes nearer than 12 m, nor turns into a
billboard nearer than 44 m, which is what the owner asked ("they need to come in further out"). An earlier day column
here (616 -> 200), taken against the other checkout, was wrong and is replaced by this A/B; the untouched rows move by
up to a third between runs (9 frames sampled).

**Cost** (`tools/gpucost.cjs`, High, 844 x 390, software GL; colour-pass triangles, `?popfar=0` -> default, the same
by day and at sunset; the shadow pass is unchanged, the casters do not depend on the LODs):

| view | triangles | draw calls |
| --- | --- | --- |
| forest z 120 | 1.354M -> 1.410M (+4.1%; +3.1% with the shadow pass) | 187 -> 191 |
| meadow z 496 | 0.792M -> 0.831M (+4.9%; +3.9%) | 149 -> 153 |
| mountain z 1040 | 0.787M -> 0.789M | 149 -> 153 |
| stream z 1558 | 0.720M -> 0.721M | 156 -> 154 |
| brush run z 6450 | 1.292M -> 1.519M (+17.6%; +13%) | 174 -> 174 |

**Instance buffers** (a full one drops trees: a hard cut). Riding each of the four brush runs (z 6370, 9060, 18260,
21460) on High and Low, `forest.update` from the rider every 0.5 s (at the first, from 12 headings at each step): the
brush's full-mesh buffer peaks at 136 to 138 of 160 on High (85 to 86%; 87 with `?popfar=0`), 60 to 64 of 80 on Low
(75 to 80%), 175 of 240 on Ultra; its mid LOD 42 to 44% of cap1; every other prototype under 6%. Never full, but the
brush's `cap0` has 14 to 20% headroom left: a denser brush run needs `quality.js` `cap0` raised. The pop meter
there (High, day, z 6404 to 6420, set changes): 30 px per metre against 32 with `?popfar=0`, forest 2 against 4.

The brush run is the one place it costs much (four of them in 43 km), and it is where the worst of it was;
`adapt.js` sheds load there if a phone cannot hold it. Medium, Low and Ultra take the same shares of their own
distances (not measured).

**Not done, and why.** The trees' mid LOD into billboard (53 to 72 m) is now the largest: pushing `lod1` out costs mid
LOD meshes (about 4,500 triangles each) on a ring that grows with the square of the distance; at 90 m about +200k
triangles (+15%) on High. Making the billboard match the mesh better is the other lever (the meter's pictures show the
change as speckle across whole crowns: leaf cards against a baked crown). The scanned grass clumps (`grass3d`, from
12.8 m: the nearest ground cover) could reach further at about the square of the reach in instances.

**Also fixed**: `tools/popmeter.cjs` put back the shadow casters' matrices and count but not `green` (how many have
leaves, burnplan.js), so at a sunset its forest and forestShadow stages showed the same large false changes (568 px
per metre each, single events of 9,868 px). With it fixed: High, sunset, z 666 to 698, 15 px per metre for
everything, forest 1, the same with `?popfar=0` (the set changes are not what moved here).

Not verified: how any of it feels on a phone (no GPU here: frame rate, nausea and smoothness cannot be judged; the
numbers are pixels changed per metre in still frames, an upper bound, and SwiftShader triangle counts).

## Coloured things first (2026-12-23)

The owner: "I still feel like we could have way less grass objects and then not have any of them pop in.  Still seeing flowers and
bushes pop in.  Thoughts?"; offered fewer plants plus longer distances: "Or we could try to change the pop in distance first and
then i can do a play test". Then, told the lupines are the purple flowers: "Ah yes, if those were further out then it would help
tremendously.  Since they have color they are really noticible when they appear"; and as a rule: "Anything that has color that pops
pulls your eyes to them when they appear".

**Distances only**: no density, `grassKeep` or placement changed (the cells' plants, trees and colliders hash the same with
`?drawin=0` and without). One table, `COVER_FAR` in `quality.js`, read by the GLSL, the TSL (`src/gpu/foliage.js`) and the CPU cull;
`?drawin=0` is `COVER_WAS` / `FAR_WAS`, where things came into view until now, and `?drawin=lupine:1,near:0.8` tries other numbers.

A plant's own range runs from `near` (0.5, now 0.85) of its layer's reach to all of it, by its rank, and it grows over the last fifth of
that. So the nearest it can start is 0.8 x `near` x reach. Cost goes as reach squared x (near^2 + near + 1) / 3: raising `near` is the
cheaper way out, and what reach is spent goes to what has a colour (a flower card is 4 triangles, a lupine 532, a grass clump about 300, a fern 600 to 1,100).

| High, metres from the camera | drawn to | the nearest is whole / gone at |
| --- | --- | --- |
| flower cards (every flower but the lupines; a burn's hope flowers, a mushroom field's too) | 64 -> 96 | 26 / 31 -> 65 / 80 |
| lupines | 28 -> 83 | 11 / 13 -> 57 / 69 |
| the trip's mushrooms | 35 -> 45 | 14 / 17 -> 30 / 37 |
| grass cards | 64 (unchanged) | 26 / 31 -> 44 / 53 |
| ferns | 51 (unchanged) | 20 / 25 -> 35 / 43 |
| grass clumps | 32 -> 40 | 13 / 16 -> 27 / 33 |
| bushes, saplings: mid LOD into billboard | | 44 to 54 -> 62 to 72 |
| bushes, saplings: full mesh into mid LOD | | 12 to 18 -> 18 to 24 |
| the brush run's bush: into billboard | | 44 to 54 -> 62 to 72 |
| the brush run's bush: full mesh into mid LOD | | 12 to 18 (unchanged) |

Medium, Low and Ultra take the same shares of their own `coverRange`, `lod0` and `lod1` (the flowers' 65 m is 53, 41 and 75).

**Two more things made a colour appear, whatever the reach** (found by drawing one plant from 90 m to 10):
- **Flower cards lost their petals in the small mips.** Under the alpha cut, by mip 4 (about 22 m on a 390-line screen, 33 m at the phone's
  pixel ratio) 45% of the flower kinds had no more than a quarter of their petals left, by mip 5 70%: they came out of nothing there. `PETAL_GROW`
  0.05 raises the cut-out's alpha with the mip, as the ferns' and clumps' does: none at mip 4, 25% at mip 5, and the
  mean area holds. So the finest few still thin out from about 44 m (66 m at the phone's pixel ratio), short of their 65 m. On screen,
  eight flowers of the z 496 meadow, with `?drawin=petal:0` and as it is, the same in both renderers: 6 of 8 showed no petal at 50 m, now 1; 2 at 32 m, now 0 or 1.
- **Lupines took the canopy dapple.** Past the real shadows (34 to 46 m) whatever is not told it stands in the open is shaded as if under
  trees, so a lupine in a meadow went from dim violet to bright pink over that stretch, which its old 28 m reach hid. It has `aSite` now, as
  the cards beside it: ten of them in the z 496 meadow, on screen (red green blue, 0 to 255): 131 133 135 at 50 m and 174 167 152 at 34 without it, 168 164 155 and
  174 167 152 with it.
  (One in ten still read dark at 46 and 42 m in that run: a tree stood in front of it. With the trees hidden it is steady.)
The cards' own blend toward the ground's colour (`CARD2.fade`, 9 to 36 m) is a slow one and takes only the leaves, not the petals, in both renderers.

**Cost** (`tools/gpucost.cjs`, High, 844 x 390, day; the same on the new renderer and the classic, and at sunset; colour-pass triangles, `?drawin=0` -> now):

| view | triangles | with the shadow pass | draw calls |
| --- | --- | --- | --- |
| forest z 120 | 1.190M -> 1.305M (+10%) | +7% | 189 -> 189 |
| meadow z 496 | 0.662M -> 0.775M (+17%) | +13% | 154 -> 154 |
| mountain z 1040 | 0.610M -> 0.697M (+14%) | +11% | 155 -> 157 |
| stream z 1558 | 0.743M -> 0.836M (+13%) | +9% | 159 -> 165 |
| brush run z 6450 | 1.360M -> 1.545M (+14%) | +10% | 174 -> 178 |
| a mushroom field (`?trip=1`) | 0.779M -> 1.060M (+36%; still under a plain forest) | +26% | 176 -> 178 |

Fragments drawn hardly change (cards 0.33 -> 0.35 of the screen in the meadow). **Traded**: grass clumps stop at 40 m (at 48 about another
+10% in a meadow, by the formula) and ferns only had `near` raised, so the flowers could go to 96 and 83 m. The brush run's own bush keeps its full
mesh where it was: at 0.9 of `lod0` it would be about +25% there instead of +14%.

**Fades** (`tools/fademeter.cjs`, day, changed pixels per metre ridden, z 380 / 660 / 1400, before the two colour fixes): lupines 24 -> 2, flowers
5 -> 2, grass 39 -> 25, clumps 36 -> 16, ferns 6 -> 14; bushes into billboards 338 -> 268, bushes' full mesh 666 -> 778 (further out, but more of
them in view there, as "After" above found), trees' full mesh 306 -> 0 (the 14 m broadleaves), trees into billboards 1045 -> 1193. The trees' and bushes'
handovers are the largest left: a conifer sapling's billboard is denser and darker than its mesh, and shows it at 62 to 72 m now.

**Instance buffers** (what each layer asks for, at eight headings a second along the ride, against its cap): flowers 1,269 of 12,000 in the
meadows, 6,865 (57%) in a mushroom field, 10,691 of 15,600 (69%) there on Ultra (the cap was 5,600 x density); lupines 61 of 256 (it was 128);
mushrooms 69% (57% on Ultra); grass clumps 51% (64% on Ultra); grass 27%, ferns 28%. The brush bush's full mesh wants 137 on High and 113 on
Medium, where the cap was 120: `cap0` is now 100 / 150 / 200 / 240 (it was 80 / 120 / 160 / 240); its mid LOD 65% at most. `tools/cullcheck.cjs`:
nothing on screen missing in the meadow and in the brush run.

**Other coloured things and where they appear** (not changed): a find (the glowing rail or bumper and its beam) at once, 160 m off along z;
animals at once at 135 m; people and riders at once, 75 m off at least; signs 170 m, orange skill pegs 230 m, landmarks and
destinations 330 m and more; the mushroom field's glowing spores fade in from 26 to 16 m (the nearest). A bush in the open can still go from
dapple to sun as it comes within 46 to 34 m: one of about forty measured did (its brightness 98 -> 173 of 255), a golden one seen the most
striking; nearly all the others drift. The fix is the lupines' (tell it that it stands in the open), but it takes a number per tree in both levels and the billboards.

Not verified: a real GPU or phone, and how it feels in motion.

## Shade further ahead (2026-12-23)

The owner, after "Coloured things first" (above): "ok much better.  Now there is another thing that is distracting and noticble when you are
entering into a shady area especially.  You can see the ground appearing in front of you, like the shadows and the detail.  Can we try to
extend that draw distance out a bit or any other tricks there?"

**What it was, measured.** 60 patches of ground (1.4 m squares on the tread and 2 and 4 m either side of it) followed from 85 m to 5 m as a
camera rides up to them, only the ground drawn, everything still casting; brightness 0 to 255 against the same frames with real shadows all the way
(`shadowRadius` 130, a 4096 map), High by day, z 90 / 745 / 1690, rms by distance:

| cause | 25 to 30 m | 40 to 46 | 46 to 52 | 60 to 70 |
| --- | --- | --- | --- | --- |
| **real shadows hand over to the canopy dapple** (33.6 to 45.6 m) | 1 / 1 / 1 | **29 / 15 / 16** | **31 / 27 / 24** | **27 / 24 / 16** |
| the ground's bumps go flat (`GROUND2.flat`, 6 to 55 m; against never) | 3 / 1 / 1 | 10 / 1 / 1 | 5 / 1 / 1 | 9 / 1 / 1 |
| the photos' small mips (4 taps of anisotropy; against 16) | 0 | 0 | 0 | 0 |
| terrain tiles changing level (`popmeter.cjs`, z 745 to 782) | 8 px a metre ridden: nothing | | | |

So "the detail" was the shadows too: the far ground had a made-up dapple in the forest, too bright here and too dark there, and none at all where the land
counts as open (a treeline is), and the real pattern faded in over 12 m, 34 m ahead: 1.7 s at 7 m/s. The bumps' own fade is 49 m long and small beside it: left as it is.

**The fix: use the shadow map we already draw.** Its box is centred half a radius ahead of the camera and lies slantwise on the ground along the sun,
so on level ground it reaches 72 m straight ahead at the least on High and over 100 along the sun; a ring at 45.6 m threw that away. Now
(`env.js` `SHADOW_FADE`, `SHADOW_EDGE`; the same in `gpu/lights.js`) real shadows go over 1.5 to 2.2 radii, or over the last 0.7 to 0.98 of the box's half width
where that comes first. The map, its size, its texels (4.7 cm on High) and its blur are the same, so near shadows are: the lower third of the picture does not change by a pixel.

| | real shadows whole to / gone at, before | now |
| --- | --- | --- |
| High | 33.6 / 45.6 m | 72 / 105.6 m |
| Low, Medium, Ultra | 21 / 28.5, 28 / 38, 41 / 55 | 45 / 66, 60 / 88, 87 / 128 |
| riding square to the sun, High | 33.6 / 45.6 | 58 / 71 straight ahead (the box's side) |

**After**: the same patches are within 1 of the real thing out to 60 m (13 at 70 to 85 at z 745), and their change per metre ridden is the same as with real shadows all the way.
`tools/fademeter.cjs only=shadows backend=fallback` (pixels that change by more than 10 of 255 per metre ridden, z 90, 640, 745, 1690): by day 652 -> 18, at sunset 644 -> 90.
What is left is new in kind: the box's side swings when the camera turns, which the old ring did not do. In a turn at sunset, z 640 (the one place measured this way), 2.2 m of riding changes 4960 -> 1394 pixels, sunlit crowns 35 to 47 m off to the right where the box's side slides over them
(`popmeter.cjs` books that as "shadowBox", 917 px/m; the old ring it cannot see at all, so its old 0 there is no comparison). A longer `casterCap` did nothing for it.
(The meter was wrong until this change: only its first frame was presented, so culls and shadow box stood still while the camera rode on: seen on `backend=fallback`, and `run()` skips `present()` the same way on every backend. Its rows in older notes are from then: suspect.)

**What pays for it: casters only for what the camera sees** (`util.js` `ShadeView`, for the forest and the rocks alike). The caster set was the whole disc round the camera; now a shadow has to land
in view (the picture's four corners over the ground, plus the turn and the step the buffers allow for), inside the box, and one shorter than 3.6 m (a rock's, a bush's
by day: under a pixel tall out there) only within 1.25 radii. Checked against every caster in the disc at 25 views (day and sunset; along the trail, 69 degrees either side, looking back, and 5.4 degrees and 1.4 m
short of the next refill), and at 30 more on the steepest descents (z 1140, 4645, 6735) against a set picked as if shadows were twice as long: no more than 9 pixels of 329,160 differ in any, for a third of the casters or fewer. `tests/shadowcast.test.mjs` throws 160,000 random trees at 400 random views.

**Cost** (High, triangles, `?shadefar=0` -> now; the colour pass is unchanged):

| view | day, colour + shadow | total | sunset, shadow | total |
| --- | --- | --- | --- | --- |
| forest z 60 | 1.283M + 0.562M -> 0.465M | -5% | 0.674M -> 0.602M | -4% |
| forest z 123 | 1.204M + 0.407M -> 0.310M | -6% | 0.499M -> 0.452M | -3% |
| meadow z 499 | 0.680M + 0.148M -> 0.151M | 0% | 0.261M -> 0.346M | +9% |
| z 640 (the worst) | 0.946M + 0.352M -> 0.475M | +9.5% | 0.570M -> 0.698M | +8% |
| into the forest z 763 | 1.234M + 0.508M -> 0.591M | +5% | 0.949M -> 0.830M | -5% |
| forest z 860 | 1.384M + 0.659M -> 0.560M | -5% | 0.781M -> 0.705M | -4% |
| mountain z 1043 | 0.616M + 0.123M -> 0.100M | -3% | 0.145M -> 0.165M | +3% |
| forest z 1700 | 1.102M + 0.273M -> 0.335M | +5% | 0.439M -> 0.549M | +7% |
| brush run z 6453 | 1.406M + 0.391M -> 0.367M | -1% | 0.440M -> 0.600M | +9% |

These are without friends; z 640 by day with two of them, by `gpucost.cjs`, is +10.3%. The mean is -1% by day and +2% at sunset; shadow-pass draw calls change by 9 at most. Low by day -5 to +9% (+13% at sunset in the brush run at z 9090), Ultra by day -7 to +8%.

Texture reads: ground, leaves and cards between 45.6 and 105.6 m now read the shadow map (five taps on ground and bark, one on leaves and cards) in place of two noises: 0 to 2% of the
screen is ground there, up to 8% leaves (`gpucost.cjs`, "near"). No new target, map or program; caster buffers never full (Low, High, Ultra, the brush runs, both times).

**Trees too**: a crown now keeps its real shade until it turns into a billboard (62 to 72 m) instead of changing to the dapple at 34 to 46 m and to the billboard after. Whether mesh and billboard
match any worse was checked (trees at 47 to 62 m drawn both ways, brightness in 12 px blocks, day, z 60 / 96 / 640 / 745): 12 / 13 / 16 / 12 apart before, 13 / 12 / 14 / 11 now. At sunset (z 60 / 640) 7 / 11 before, 10 / 10 now.

`?shadefar=0` is what it was, all of it (the shader's text to the byte, the caster rule); `?shadefar=1.25,1.9` other radii (that one, gone at 91 m: z 640 +6%, the mean -3% by day, +1% at sunset, z 499, 1700 and 6453 still +6 to 7% there; its look was not compared).
**Not done**: a shade map baked from the trees' own shadows for past 105 m (a texture round the camera filled on the CPU): the dapple there is still made up, behind 35% haze.
Not verified: a real GPU, a phone, and how it feels in motion.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "there is too much pop in, especially from shadows. Thoughts on how to fix that? Maybe a little less foilage/flowers and trees?"; then "There are a lot of pushes that I can see drawing in and it makes me a bit nautious. they need to come in further out" (it made the owner a bit nauseous: `quality.js` `FAR`, small plants fade in further out).
- **The rule that came of it**: never hard-cut what shows: everything fades or cross-fades; thinning drops whole things, never moves them.
- **Open**: "pushes" was read as pop-in; whether the owner meant foliage pushing aside was asked, not answered (`docs/next.md`).

## The rule as it stood in CLAUDE.md

**Pop-in: never hard-cut what shows, and pick shadow casters by where their shadow falls.**
Anything entering or leaving a drawn set must dither or thin across a band, with the CPU's set
change outside it. A tree casts if its shadow can reach the ground in view where shadows are drawn (`ShadeView`; until 2026-12-23 the whole disc)
(`castsInto` in `util.js`, `shadowPlan()` in `env.js`): at sunset that is 6.7 times its height
up-sun, so casters are capped at `quality.shadowCap` and thin away over its last 30% in the
depth pass. Measure with `tools/popmeter.cjs`, day AND sunset, Low AND High. Details:
`docs/features/pop-in.md`.

## The rock, stump and log casters (2026-12-01, graphics pass)

The ground cover's shadow casters (rocks, stumps, logs) now follow the same rule as the forest's: a
second instanced mesh per layer holds only the cells whose props can throw a shadow into view (`ShadeView`), within the reach of
real shadows (`shadowPlan().fade[1]` round the camera, plus the cell, 2.5 m of prop height at the sun's
slope, and `CULL_MOVE`); before, every one in view out to 140 m was drawn into the shadow map. The set
changes beyond where its shadows could show, so it adds no pop. The forest is also thinned beyond 22 m
from the trail (`forest.js` `THIN`). Popmeter, z 663 to 731, before (`ecddb61`) -> after:
| run | before | after | after, `?thin=0` |
| --- | --- | --- | --- |
| High, sunset | 94 | 65 | |
| High, day | 62 | 70 | 40 |
| Low, sunset | 327 | 131 | |
| Low, day | 108, 147 | 168, 148 | 28 |

(changed pixels per metre ridden, `tools/popmeter.cjs`, z 663 to 731, 12 s.) **The meter's own spread is
large**: the same baseline build measured 108 and 147 on Low by day, the difference one forest event at
z 719.7 (a tree crossing the LOD band) of 4,600 px in one run and 10,500 in the other; with the trees
unchanged (`?thin=0`) the after build measured 28 and 40. So High by day 62 -> 70 and Low by day are
within that spread; at sunset, where the long shadows made most of the pop, both presets went down
(High 94 -> 65: the forest stage 74 -> 46; Low 327 -> 131: shadow box 146 -> 101, forest 173 -> 22). No
new kind of pop, and no stage but the forest's and the shadow box's moved.

## What the meter cannot see: things fixed to the camera (2026-12-01)

The owner, at sunset: "The lighting looks great at sunset but causes the branches to "pop in".  It is
like they pop out of the sunbeams .  The beams are really what i had hoped for." The cause was the sun
fans: depth-tested sheets a fixed distance from the camera, so everything the camera rode past crossed
one at once (9,440 px per metre ridden at the 9 m sheet on High, against about 65 for everything this
meter measures). The meter draws one camera before and after each set update, so anything that moves
with the camera is invisible to it; `node tools/popmeter.cjs fans time=sunset` moves the sheets
instead. **Rule: a depth-tested surface a fixed distance from the camera is a hard cut through the
scene; give it a depth band** (the fix and its numbers: `time-of-day.md`, "Branches popping out of the
beams").

## The TV mast (2026-12-23)

At about 91 m (rider near z 976) the mast turned from a solid striped pole into an open lattice in one frame. With `LOOK2` it is
blended over 124 to 80 m, lattice in first and pole out after: `landmarks.md`, "From boxes to lattice". Pylons use the same switch.

## Rules that must not break (moved from CLAUDE.md)

Must not break: casters are picked by where their shadow falls (up-sun), and enter beyond the end of the shadow-to-dapple fade; no hard LOD swap; the light stands far enough up-sun for every caster (`sunDistance`).


Moved from CLAUDE.md 2026-12-03, full text: Must not break: casters are picked by where their shadow falls (up-sun); no hard LOD swap; the light stands far enough up-sun for every caster (`sunDistance`).

Must not break (moved from CLAUDE.md): casters are picked by where their shadow falls (up-sun); no hard LOD swap.

## The CLAUDE.md entry in full

Moved here word for word on 2026-12-03 to make room in CLAUDE.md (the owner's quotes stay there too).

(the owner: "there is too much pop in, especially from shadows. Thoughts on how to fix that? Maybe a little less foilage/flowers and trees?") `tools/popmeter.cjs`, `forest.js` (caster rule, LOD0/LOD1 fade), `trees.js` (`uFadeIn`, `uShadowCap`, `uEye`), `env.js` `shadowPlan`, `util.js` `castsInto`; `tests/shadowcast.test.mjs`.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Pop-in":

```text
(the owner: "there is too much pop in, especially from shadows. Thoughts on how to fix that? Maybe a little less foilage/flowers and trees?") `forest.js`, `trees.js`, `env.js` `shadowPlan`; `tests/shadowcast.test.mjs`.
```

## Moved from CLAUDE.md (2026-12-23, verbatim)

(the owner: "there is too much pop in, especially from shadows. Thoughts on how to fix that? Maybe a little less foilage/flowers and trees?") `forest.js`, `trees.js`, `env.js` `shadowPlan`; `shadowcast.test`.
