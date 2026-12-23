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
     `quality.shadowCap` (120, 150, 180, 220 m) and over its last 30% a caster thins to a line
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

## The rule as it stood in CLAUDE.md

**Pop-in: never hard-cut what shows, and pick shadow casters by where their shadow falls.**
Anything entering or leaving a drawn set must dither or thin across a band, with the CPU's set
change outside it. A tree casts if its shadow can reach the disc where shadows are drawn
(`castsInto` in `util.js`, `shadowPlan()` in `env.js`): at sunset that is 6.7 times its height
up-sun, so casters are capped at `quality.shadowCap` and thin away over its last 30% in the
depth pass. Measure with `tools/popmeter.cjs`, day AND sunset, Low AND High. Details:
`docs/features/pop-in.md`.
