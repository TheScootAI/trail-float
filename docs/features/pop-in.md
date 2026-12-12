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
  1. **The sun-direction caster rule.** A tree casts if its shadow can reach the disc where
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
- **After** (same runs): all changed pixels per metre ridden, before -> after

  | | before | after | what is left |
  | --- | --- | --- | --- |
  | Low, sunset, forest | 4578 | 87 | 65 of it the far casters thinning (`uEye`) |
  | Low, day, forest | 2576 | 23 | terrain tile swaps, a first-step forest rebuild |
  | High, sunset, forest | 2567 | 6 | |
  | High, day, forest | 2839 | 10 | terrain tile swaps |
  | Low, sunset, meadow | 1101 | 221 | animals 62 (they move: not pop), thinning 58, forest 86 |
  | Low, day, meadow | 551 | 84 | animals 28, forest 49 |
  | High, day, meadow | 296 | 50 | animals 33 |

  What is left is spread thin: no event over 2000 px (it was 65,000). Terrain tile swaps
  (no geomorphing) are now the largest real pop by day, a few hundred pixels at a time.
- **Cost** (z 680, solo, software GL; draw calls and triangles with the shadow pass): 

  | | before | after |
  | --- | --- | --- |
  | Low, day | 187 calls, 1.14M (0.37M shadow) | 189, 1.21M (0.42M) |
  | Low, sunset | 187, 1.14M | 189, 1.32M (0.53M shadow) |
  | High, day | 214, 2.94M (1.03M shadow) | 214, 2.78M (0.85M) |
  | High, sunset | 214, 2.94M | 214, 3.07M (1.14M shadow) |

  Mean over the meter's runs (dense forest): Low sunset 1.08M to 1.29M (+19%), Low day 1.08 to
  1.16 (+7%), High sunset 2.87 to 3.08 (+7%), High day 2.87 to 2.73 (-5%); draw calls +0 to +4.
  Casters: Low day 106 to 192, Low sunset 106 to 289, High day 360 to 404, High sunset 360 to
  646 (`forest.stats.shadow`; `stats.shadowFull` counts casters dropped for a full buffer: 0).
  The LOD0 to LOD1 band costs about 23k colour triangles on Low (LOD0 is held to the same
  distance as before; the mid LOD is drawn across the band). The shadow pass is depth only,
  but phones are vertex-bound there. Lowering `shadowCap` below about 120 m to save it brings
  the sliding back (see the cap above): thin the caster geometry (`shadowLeaves`) instead.
  Medium and Ultra were not measured.
- **Rules**: never hard-cut anything that shows: dither or shrink across a band, and put the
  CPU's set change outside the band; pick shadow casters by where their shadow falls, not by
  distance from the camera; casters enter beyond the end of the shadow fade; check day AND
  sunset, Low AND High; a stage's update must run as often as the game runs it, or streaming
  looks better than it is (the first version of the meter ran each once a step).
- Not verified: how it feels on a phone, frame rate on a GPU, how the thinning far shadows read
  while riding (stills cannot show motion; the meter says each step changes a few pixels).

## Drawing in: the bushes (2026-12-12)

The owner, dictated: "There are a lot of pushes that I can see drawing in and it makes me a bit nautious. they need to
come in further out". Read as bushes ("pushes"), and as anything appearing or changing as you ride up to it.

**The pop meter could not see it.** By then the set changes it measures were small (High, z 666 to 716: 27 px per
metre ridden by day). What was left are the fades done in shaders by distance: a plant growing out of the ground at the
edge of its range, a tree dithering from one level of detail into the next. They are the same in the meter's before
and after pictures, so they never count there, yet they are what the eye sees drawing in.

**`tools/fademeter.cjs`** measures them: the camera held still, one category's fade distances moved a metre nearer (as
if each fading thing were a metre closer: an upper bound on what a metre of riding does), and the pixels that change
(any channel over 10/255) counted, so the numbers are px per metre ridden on the pop meter's scale. Categories: each
ground-cover kind (`uRange` scaled), the full mesh into the mid LOD and the mid LOD into the billboard, for small plants
(under 10 m: bushes, the brush, saplings) and trees apart. Note: the first version counted "pixels mid-fade", which
punishes a wider band; do not go back to it.

**Ranked, before** (High, 844 x 390, px per metre ridden; Original style only, by the owner's word that only the
default style matters for now):

| fade | where (m) | day, z 380/660/1400 | sunset, same | the brush run, z 6400 + 660, day |
| --- | --- | --- | --- | --- |
| bushes: full mesh into mid LOD | 6.7 to 11.5 | 616 | 164 | 5257 (13,171 in the brush alone) |
| trees: mid LOD into billboard | 53 to 72 | 411 | 680 | 843 |
| bushes: mid LOD into billboard | 22.4 to 36 | 355 | 484 | 931 |
| grass clumps (scanned, `grass3d`) | 12.8 to 31.4 | 228 | 113 | 66 |
| grass and flower cards | 25.6 to 62.7 | 150 | 109 | 41 |
| ferns | 20.5 to 50.2 | 49 | 45 | 111 |
| trees: full mesh into mid LOD | 15.3 to 24.5 | 47 | 114 | 1606 |
| rocks, stumps, logs, branches | 32 to 94 | 0 to 6 | 0 | 0 to 3 |

So the nearest and biggest fade on screen was the bushes': the small prototypes (`f = clamp(h / 16, 0.45, 1)`) changed
their leaves from the full mesh to the mid LOD 7 to 11 m away and became billboards from 22 m. Through a brush run
(chest-high bushes on both sides) that was 13,000 px per metre, 4% of the screen per metre ridden.

**What was tried** (`?popfar=key:n,...`, z 6400 + 660, day; triangles of the colour pass, `tools/gpucost.cjs`, brush
z 6450 / forest z 120):

| | bushes full into mid | bushes mid into billboard | triangles |
| --- | --- | --- | --- |
| before (`?popfar=0`) | 5257 | 931 | 1.284M / 1.352M |
| small plants' full mesh to 0.75 of lod0 | 1265 | 952 | 1.398M (+9%) / 1.384M (+2%) |
| small plants' mid LOD to 0.75 of lod1 | 5143 | 343 | 1.410M (+10%) / 1.378M (+2%) |
| both 0.75 / 1 | 1195 | 115 | 1.638M (+28%) / 1.461M (+8%) |
| both 1 / 1 (as the trees) | 1403 | 129 | 1.739M (+35%) / 1.491M (+10%) |

**Distance paid; widening was not shown to help.** Widening bands inward (the same meshes, each pixel changing over a
longer stretch) did not lower the meter: with both bands twice as wide (and small plants at 0.6 / 0.75) the trees' full
mesh into mid LOD went from 1364 to 3403 px per metre through the brush (z 6400 and 6500; the bushes' 10,335 only to
6,049), and growing each ground-cover plant over 0.5 to 0.98 of its range instead of 0.8 to 0.98 took the scanned grass
clumps from 86 to 295. A likely reason: the band then starts nearer, where things are big. But this meter cannot judge
width: it counts pixels over a threshold, not how gently each changes, and those runs moved five knobs at once over 2 to
4 samples. So width is untested rather than disproved; moving the handovers further out is what measurably helped.

**Kept** (`quality.js` `FAR`, `treeLod`; `?popfar=0` the old recipe): a small plant keeps its full mesh to 0.75 of
the preset's `lod0` and its mid LOD to 0.75 of `lod1` (was 0.45 of both): on High full meshes to 19.5 m (dithering
over 12.2 to 18 m), billboards from 44 to 54 m. Every tree, band width and the ground cover as before (the band
widths are numbers in `FAR`, so they can be tried from the URL; the ground cover's shader text is untouched, and
`groundcover.js` `coverFadeBand` gives its band to the meter). `tests/popfar.test.mjs`: no band starts nearer than it did, none is a hard cut, the two never overlap,
`?popfar=0` is the old recipe exactly.

**After** (same runs, px per metre ridden; before -> after):

| fade | day, z 380/660/1400 | sunset, same | brush run, day | brush run, sunset |
| --- | --- | --- | --- | --- |
| bushes: full mesh into mid LOD (now 12.2 to 18 m) | 616 -> 200 | 164 -> 202 | 5257 -> 1219 | 4940 -> 1341 |
| bushes: mid LOD into billboard (now 44 to 54 m) | 355 -> 176 | 484 -> 164 | 931 -> 340 | 916 -> 312 |
| trees: mid LOD into billboard (unchanged) | 411 -> 471 | 680 -> 434 | 843 -> 823 | 1611 -> 708 |
| trees: full mesh into mid LOD (unchanged) | 47 -> 153 | 114 -> 156 | 1606 -> 1677 | 2018 -> 1785 |
| ground cover (unchanged) | 427 -> 377 | 267 -> 243 | 218 -> 217 | 181 -> 165 |
| all | 1856 -> 1377 | 1709 -> 1199 | 8855 -> 4276 | 9666 -> 4311 |

The rows not touched move by up to a third from run to run: the meter's spread (it samples 9 frames; which trees
stand in a band at those moments, and what a nearer bush now hides). The day "before" column is from a separate
checkout of the build before (same numbers as `?popfar=0` within that spread); the brush columns are `?popfar=0`
against the default on one server. The bushes' rows in the brush run and by day are well outside the spread (51 to 77% less; at sunset in the
forest the full-mesh row did not move, 164 -> 202, within it); all of drawing-in by fades is about half in a brush run
(proven: same server, A/B) and looks a quarter to a third less in the forest (not proven: the forest "before" is from
the other checkout, and the untouched rows there moved as much as the total).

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

## The rule as it stood in CLAUDE.md

**Pop-in: never hard-cut what shows, and pick shadow casters by where their shadow falls.**
Anything entering or leaving a drawn set must dither or thin across a band, with the CPU's set
change outside it. A tree casts if its shadow can reach the disc where shadows are drawn
(`castsInto` in `util.js`, `shadowPlan()` in `env.js`): at sunset that is 6.7 times its height
up-sun, so casters are capped at `quality.shadowCap` and thin away over its last 30% in the
depth pass. Measure with `tools/popmeter.cjs`, day AND sunset, Low AND High. Details:
`docs/features/pop-in.md`.

## The rock, stump and log casters (2026-12-01, graphics pass)

The ground cover's shadow casters (rocks, stumps, logs) now follow the same rule as the forest's: a
second instanced mesh per layer holds only the cells whose props can throw a shadow into the disc of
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
