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

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "there is too much pop in, especially from shadows. Thoughts on how to fix that? Maybe a little less foilage/flowers and trees?"; then "There are a lot of pushes that I can see drawing in and it makes me a bit nautious. they need to come in further out" (it made the owner a bit nauseous: `quality.js` `FAR`, small plants fade in further out).
- **The rule that came of it**: never hard-cut what shows: everything fades or cross-fades; thinning drops whole things, never moves them.
- **Open**: "pushes" was read as pop-in; whether the owner meant foliage pushing aside was asked, not answered (`docs/next.md`).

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

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Pop-in
(the owner: "there is too much pop in, especially from shadows. Thoughts on how to fix that? Maybe a little less foilage/flowers and trees?") `forest.js`, `trees.js`, `env.js` `shadowPlan`; `shadowcast.test`.
Then (dictated): "There are a lot of pushes that I can see drawing in and it makes me a bit nautious. they need to come in further out": `quality.js` `FAR`; `popfar.test`.
Details: `pop-in.md`.
