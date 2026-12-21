# Grand hills

The full write-up (CLAUDE.md's "Grand hills" entry keeps the rules that must not break). Paths are from the repository root.

The owner, after the long steeps were rebuilt steep: "And you still are not getting what i mean my a
long steep hill.   Leave what you have, add two more spots though that are like THIS." With it, two
photos: a bare green hillside with one long straight dirt line and its ruts running straight down the
face (a walker at the foot where a flat track crosses), and two onewheelers riding down a long
dry-grass hillside on a dirt line with tyre ruts beside it, a lone tree on the crest. Earlier: "The
steeps you have are ok, but i was thinking of much longer steeps. Like 25 meter long steeps with ruts.
Leave the ones you have though." and "The long steep is not steep at all. It needs to be really steep
and long. The ruts were nice."

So a grand hill is not a chute in the trail but a whole hillside: a crest, a straight face of 250 m
and more of trail at one steady grade, a transition and a run-out at the foot, the grass open and all
but treeless across it, a worn dirt line down it with ruts beside the line. Everything that was there
before stays (the short steep drops, the four long steeps and the thirteen rut sections in 31 km are
exactly where they were: `tests/grandhill.test.mjs`).

Code: `src/world/land.js` "Grand hills" (`HILL_LIST`, `setGrandHills`, `hillLine` / `hillX` / `hillDX`, `grandHill`,
`hillDatum`, `hillTread`, `hillPress`, `hillOpen`, `hillBare`, `hillView`, `hillWorn`, `hillZone`,
`trailGrandHills`, `trailHillSigns`, `inGrandHill`, `grandHillZones`; `rutAt`'s `hill` branch),
`src/world/ruts.js` (its strip, in pieces), `src/world/signs.js` (GRAND HILL), `src/world/forest.js`
(no saplings on it), `src/world/env.js` (`HILL_LIFT`: the haze thins), `src/rider/physics.js`
(`V_HILL`), `src/rider/buddy.js` (`_ponder` rides it at `V_HILL`), `src/world/passersby.js`
(`slowAround`: traffic keeps off), `src/world/fauna.js` (`blocked`), `src/world/skillplan.js` and
`src/world/slowplan.js` (the displaced feature counted, unplaced), `src/checkpoints.js` (Grand hill),
`tools/where.mjs` (`hill`); test `tests/grandhill.test.mjs`.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "And you still are not getting what i mean my a long steep hill.   Leave what you have, add two more spots though that are like THIS." (with two photos): a long, really steep hill, in addition to the long steeps, not instead of them.
- **Tried and changed**: the first was too long and did not feel steep at the top ("the grand hill is actually a bit too long.  It still does not feel steep at the top.  It needs a drop into it I think.  I was not sure why HowLau stopped there.  maybe a few trees near the top to show the angle a bit more?  and the ruts are straght some and should be curvy, not criss crossing curve, but not just straing down.  Water does not take a path straight down.  There should be a clean line down though, even if it turns a bit."): shorter, a plunge into it, trees near the top, a meandering line; then the ruts did not force a line ("grand hill ruts still just run down the sides along the trail.  They don't really force you to find a line.  and it still is not giving me a sense of steep.  Try a few more trees on the left at the top and then a couple near the edge further down to try and show depth?"): grooves across the face, a steeper plunge, more trees for depth. Then hill 13 took the owner's own numbers from the trail editor ("Here are the settings i just tested").
- **Why only two**: the trail is packed (a place every 520 m, landmarks in the gaps); only two spots had room ("Where, and why only those two").
- **Why HowLau stopped**: the steep drops' ponder, which the owner asked for (`steep-drops.md`).
- **Open**: a gentler plunge on hill 13 is proposed, not applied ("Proposal, not applied"; `docs/next.md`).

## Hill 13 takes the owner's numbers from the trail editor (2026-12-10)

The owner reshaped hill 13 in the trail editor, rode it, and sent the section file: "Here are the settings i just tested" (its
`world`: the grand hill at k 13 with grade 0.54, face 141, plunge 0.76, lipR 16, midR 48, outR 49; and a pump circuit edit, scope
all, radius 14, straight 36, rollerHeight 0.52, berm 1.3, which is exactly the world's own since 2026-12-05, so nothing changed
there). Kept as `tests/fixtures/section-grandhill-owner.json`. Hill 61 is exactly as it was.

| number | land.js | hill 13 before | hill 13 now | hill 61 |
| --- | --- | --- | --- | --- |
| face grade | `HILL_LIST[k].grade` | 0.26 | **0.54** | 0.26 |
| face, lip to foot (m of z) | `HILL_LIST[k].face` | 196 | **141** | 188 |
| plunge grade | `HILL_LIST[k].shape.plunge` (was the shared `HILL_PLUNGE`) | 0.48 | **0.76** | 0.48 (`HILL_PLUNGE`) |
| plunge held (m) | `HILL_PLUNGE_HOLD` (shared) | 10 | 10 | 10 |
| lip radius (m) | `HILL_LIST[k].shape.lipR` (was `HILL_LIP_R`) | 25 | **16** | 25 |
| plunge-to-face radius (m) | `HILL_LIST[k].shape.midR` (was `HILL_MID_R`) | 40 | **48** | 40 |
| foot radius (m) | `HILL_LIST[k].shape.outR` (was `HILL_OUT_R`) | 60 | **49** | 60 |

**How.** A `HILL_LIST` row may carry `shape: { plunge, plungeHold, lipR, midR, outR }` (any of them), its own over the shared
constants: `hillOwn(def)` behind both `hillParams` and `grandHillDefaults`, so the editor's "was" values, its Reset and an edit's
diff are all relative to hill 13's new numbers. `hillParamCode(k, q)` names where a number lives (the editor's captions and "Copy
values for Claude": `HILL_LIST[k].shape.plunge` for hill 13; "both hills today" only for a constant both read, now `HILL_PLUNGE_HOLD`).
The baked world with no section is bit for bit the old world with the owner's edit laid (every height, x, list, hill record, groove
and tree, z 0 to 34000).

**What it comes to.** 71.0 m of drop (was 52.1) over 142 m of trail (was 197), the plunge 32.7 m of trail falling 19.2 m (was 30.8 /
11.0), steepest 76 % over 4 m (under `SECTION_GRADE_WARN` 107 %: no `hill-steep` warning; the editor's validator says nothing), the lip
throws a wheel from 28 mph (was 35), the foot at z 6869 (was 6924), a 157 m run-out to the zone's end. 6 grooves (was 7), from 35 to
138 m down (103 m of ruts; was 33 to 193), the ribbon 0.8 m and more throughout; 25 trees (was 24), the left-at-the-top and edge rules
kept. The zone (6706 to 7026), the lip (6728), the GRAND HILL sign, `?start=hill`, every list and place record are where they were.
The land past the hill lies **23.0 m lower** (the fall beyond is 82.6 m, was 59.6): one constant from z 7026 on (ground, the pump
circuits past it, hill 61's `top`), the tread within 5 cm of it over the next mountain's first metres. Hashes re-pinned for that,
each checked to differ only so: `tests/worldedit.test.mjs` (pump circuits: the level), `skills.test.mjs` (both courses: `y0`),
`bigfoot.test.mjs` (two animals at z 6836 and 6842 moved 4 to 11 cm with the meander's end), `taunt.test.mjs` (three friendly
rides past the hill: float rounding; at z 8200 it tips a ponder a step earlier).

**How it rides** (headless autopilot; the player has the tail drag, friends do not):
- With the tail drag (the player): committed (`sim.tailNeed` + 0.15) from 12 mph it never scrapes and peaks at 26 mph (pushback beeps,
  the nosedive is 30+); `tools/tailride.mjs --commit`: clean, 20.6 mph at the foot. Holding it back at 12 or 15 mph **falls to the
  tail** in the plunge; 18 mph holds but scrapes hard (load 0.85); 22 mph clean. Stopped on the plunge: down in 0.93 s; a commit
  within 0.7 s still recovers, at 0.9 s it is too late (hill 61: 1.3 s, recovers at 0.9 s). Redwood full stick, capped at 25 mph,
  scrapes (0.57) but never falls. **Loosened 2026-12-12** (`tail-drag.md` "Loosened"): stopped, down in 1.6 s, a push within 1.35 s
  recovers; Redwood full stick no longer scrapes; pushing forward while steering no longer bails. The autopilot at its own pace (`tools/tailride.mjs`, no commit) falls once to the tail at the lip.
- **The quick stop cannot hold on it** (open for the owner: the step-off rule says a quick stop never falls). From 8 to 20 mph
  anywhere from 6 to 58 m down it slams and slows, then the tail throws you at 0.9 to 9 mph (cause `tail`, never a nosedive; since 2026-12-12 at 0 to 5 mph, from 25 m down it
  comes to a stop first and the tail throws you 0.4 to 0.9 s later);
  on hill 61 and the long steeps it still stands still (`tests/stepoff.test.mjs`).
- Without it (`tests/grandhill.test.mjs` `send`): held 12 / 18 / 22 mph gets down, no air; the 76 % plunge runs a held 12 away to
  17.2 mph for a moment; hands off it peaks at 21.3 mph, just under pushback; full throttle nosedives at 33.5 mph.
- `section_check --ride` (13 mph hold, the editor's own check): through in 75 s, 17.6 mph at most, 0.25 m off the line, no air.
- Friends stop at the crest as before, then the plunge runs their boards to 17.3 mph for a few seconds, back to 12.6 mph by 55 m down
  (`V_HILL` 12 mph on the face below). Nobody wipes out; traffic still keeps off.

## The third version (2026-12-01): grooves that make you find a line, a steeper plunge, more trees

The owner, after the second: "grand hill ruts still just run down the sides along the trail.  They don't really force you to find a
line.  and it still is not giving me a sense of steep.  Try a few more trees on the left at the top and then a couple near the edge
further down to try and show depth?"

- **Grooves that force a line.** The grooves are finite segments now (`HILL_RUT_LEN` 30 to 70 m, deepening and filling in over
  `HILL_RUT_FADE` 6 m), staggered and overlapping down the face either side of the riding line, in a near lane (their wall
  `HILL_RIBBON` 0.8 m plus a few cm from the line) or a far one (`HILL_RUT_LANE` 0.55 m further out), each wandering 4 to 10 cm
  over 30 to 60 m. And the riding line (the trail's centre line, which the autopilot and the friends follow) **weaves within the worn
  tread** (`hillWeave`: 0.7 m over 56 and 52 m), while the worn tread itself only meanders (1.0 / 0.9 m over 76 / 72 m): the dirt
  (`dirtDistance`, the rut strip's colours) is centred on the tread's middle, not on the line. So the grooves cross the tread from
  side to side, some are in the middle, and the clean ribbon is somewhere else at every point: 7 grooves on each hill (lengths 30 to
  70 m; the last runs out at the foot). Measured: the ribbon's half width (line to nearest groove wall) 0.83 m at the least (so 1.66 m
  wide and more), never interrupted from the top of the ruts (33 m down) to their end (193 and 191 m down); the least gap
  between two grooves' walls 0.18 and 0.20 m; every groove inside the worn tread (2.2 m from its middle); the tightest bend of the
  line on either face 64 and 51 m of radius. The ribbon itself lies at the tread (each groove has its own spoil rising to it,
  `rutAt`'s hill branch), and 'in the ruts' (the 15 mph rule) is still only within 0.2 m of a groove. The strip (`ruts.js`) is
  `HILL_HALF` 3.0 m either side now, 0.1 m across, still in 45 m pieces.
- **Steeper**: the plunge is 48 % (`HILL_PLUNGE`), held 10 m: 30.8 m of trail from the lip to the face's grade, falling 11.0 and
  10.9 m; each hill falls 52.1 and 51.6 m in all. Rides as before: 12 / 18 / 22 mph held, no air, no wipe-out; hands off up to about
  15 mph; full throttle beeps 12 to 13 m down and nosedives about 62 m down at 32.9 mph. No camera change (the chase camera's own
  tilt follows the board).
- **More trees**: on top of the 12 to 14 scattered near the crest (`HILL_TREES`), 6 to 10 more on the left (+x, the rider's left
  going down: `HILL_LEFT`, from 10 m before the lip to 60 m down, 7.5 to 18 m out, spaced irregularly down the slope) and 3 to 5 out
  at the hillside's edge further down (`HILL_EDGE`, 25 to 40 m out, from 80 m down to the foot, alternate sides): 24 and 25 trees.
  Every one 4 m and more from the worn dirt and 6 m from the line; they are forest trees (fades, solid trunks).

## The second version (2026-12-01): shorter, a drop into it, a few trees, a meandering line

The owner, after riding the first: "the grand hill is actually a bit too long.  It still does not feel steep at the top.  It needs a
drop into it I think.  I was not sure why HowLau stopped there.  maybe a few trees near the top to show the angle a bit more?  and the
ruts are straght some and should be curvy, not criss crossing curve, but not just straing down.  Water does not take a path straight
down.  There should be a clean line down though, even if it turns a bit." The zones, the snapshots of what they displace and
everything else in the world are as they were; what changed (numbers below this section are the first version's where they differ):

- **Shorter**: the foot of the face is `face` m of z past the lip (`HILL_LIST`): 198 m of trail on the first hill, 195 on the second
  (259 and 252 before). The run-out after it is longer (about 100 m to the zone's end), easing to the lie of the land.
- **A drop into it**: the slope is piecewise linear in metres of trail (`slope` in `grandHill`, integrated): the lip rolls over on
  `HILL_LIP_R` 25 m to the plunge's `HILL_PLUNGE` 45 %, held `HILL_PLUNGE_HOLD` 8 m, then eases on `HILL_MID_R` 40 m to the face's
  26 %. From the lip to the face's grade 26.9 m of trail, falling 8.8 and 8.9 m. Each hill falls 51.2 and 50.5 m in all (the land
  beyond lies 58.6 and 65.1 m lower). No kink and no step (the test: the grade never jumps more than 6 % in half a metre; the
  surface never rises or falls faster than 55 % over any 10 cm of the line or 0.3 m either side).
- **How the drop rides** (both hills, autopilot steering, `tests/grandhill.test.mjs`): held at 12, 18 or 22 mph the wheel never leaves
  the ground (the lip's 25 m radius throws nothing under about 15 m/s), no wipe-out, no 'sideways' (nobody is in the air to land
  crooked); hands off it runs to 14.3 and 14.4 mph; full throttle beeps 12 to 13 m down and nosedives about 65 m down at 32.8 mph
  (the nosedive speed reads the grade, 32 mph past 10 %: the plunge changes nothing there). Friends ride it at `V_HILL`, no wipe-outs.
- **A few trees near the top**: 13 on the first hill, 10 on the second (`HILL_TREES` 10 to 14, seeded), `HILL_TREE_OFF` 7 to 20 m
  either side of the line, from 14 m before the lip to 70 m down, most near the top (10 and 6 of them within 30 m of the lip).
  `land.js` places them (`hillTreesIn`, on the trail's own frame); `forest.js` `_genCell` plants them (pines and an oak) like any other
  tree, so they fade in and out with the forest's LODs (no hard cut) and their trunks are solid. The hillside's forest is still off
  (`treeDensity` 0); the test keeps every tree over 4 m from the dirt line and 6 m from the centre line.
- **A meandering line, curvy ruts**: below the plunge the line itself swings from side to side (`hillMeander` in `hillX` / `hillDX`,
  exact derivative): 1.8 m over 76 m on the first hill, 1.4 m over 72 m on the second, eased in 32 m below the lip and out 8 m above
  the foot. The tightest bend on either face is 48 to 50 m of radius (18 mph rides it). The ruts are laid out from the line, so they
  meander with it, parallel, never crossing: a near groove each side at 1.02 m and the pair's far one at 1.55 m (`HILL_RUT_C`), each
  wandering 1 to 2 cm of its own over 30 to 50 m. Least gap between two grooves' walls along either face 0.18 m; the crown (the clean
  line, 1.6 m wide) is clear of every groove by 0.82 m at the least. The ruts run from below the plunge (29 m) to 4 m above the foot.
  The dirt is worn `HILL_WORN` 1.4 m wider than the tread (about 4.4 m across) and the rut strip is `HILL_HALF` 2.15 m either side,
  still in culled 45 m pieces. The 15 mph rut rule bites only in a groove (the crown's `r` is 0, as before).
- **Why HowLau stopped**: that is the steep drops' ponder (`buddy.js _ponder`; the owner asked for it: "there should be some spots
  where the other riders come to a stop at and contemplate going forward because the drop is so steep. Always a fun time."). A friend
  out in front pulls up 2.6 m short of the lip (`PONDER_HOLD`; the second 3.6 m behind), says a drop-wait line ("Whoa. That is
  steep." / "Uh... after you?"), and follows 0.9 s (the second 2.3 s) after the player rolls in (`PONDER_AFTER`); if the player stops
  too, the first rolls in alone after 6 to 10 s (`PONDER_TIME`). Kept as it is.

## Reshaping one in the editor (2026-12-10)

Each hill's numbers can be changed from the trail editor and test ridden (the owner: "I want to be able to make
the adjustments in the editor, test ride it and then give you the new values though.  That is what the editor is
for"): `grade` (`HILL_LIST[k].grade`), `face` (`HILL_LIST[k].face`), `plunge` (`HILL_PLUNGE`), `plungeHold`
(`HILL_PLUNGE_HOLD`), `lipR` / `midR` / `outR` (`HILL_LIP_R` / `HILL_MID_R` / `HILL_OUT_R`). The constants are
still the world's, under a row's own `shape`; `hillParams(def)` reads them unless `setGrandHillEdits` laid an edit before the world was
sampled. The editor's "Copy values for Claude" names each change in those names: to adopt it for one hill, give its row's
`shape` the number (changing a shared constant moves every hill that reads it). The first adopted: hill 13, above. `docs/features/editor.md` "Reshaping a grand hill".

## Where, and why only those two

(Docpass note, 2026-12-12: this section and the ones after it down to "Not checked" describe the first version (2026-12-01).
The sections above supersede their numbers where they differ; the code now has, for example, `HILL_LIP_R` 25 m, `HILL_WORN` 1.4 m,
`HILL_HALF` 3 m and `HILL_ACROSS` 0.1 m (`land.js`, `ruts.js`, `sections.js`), and hill 13 has the owner's own `shape`.)

- **Measured** (z 0 to 65000): two. The first at meadow 13: crest from z 6706, lip 6728 (8.3 km of
  trail in), 259 m of trail to the bottom at 0.25 (14.0 degrees), falling 61.9 m; the land beyond lies
  62.9 m lower. The second at meadow 61: crest from 31686, lip 31708 (41.5 km of trail in, z 31.7 k),
  252 m at 0.26 (14.6 degrees), falling 62.6 m; the land beyond lies 73.9 m lower. (The first cut was
  0.22 and 0.24: hands off it settled at 13 to 15 mph, and the owner had called 21 to 32 % "not steep at all".) `?start=hill` and
  `?start=hill:2` start 80 m of trail before each lip. `node tools/where.mjs hill --to 65000`.
- **Why there.** The trail is packed: places every 520 m, a landmark in every half slot, a steep drop
  in most slots, ruts, brush runs, slow areas, skills features. A hill needs about 340 m of z with
  nothing on the tread, and the only windows that long between the features the owner asked to keep
  (lakes, cabins, mountains, Sidewinders, fords, brush runs, long steeps, steep drops, rut sections, pump
  tracks) are a meadow's slot before a mountain: z 6664 to 7030 (after a brush run), 31644 to 31990
  (after a steep drop), 37753 to 38089. Nothing in z 20800 to 31200 is longer than 288 m (and that one
  runs into a steep drop), so the second hill is at z 31.7 k, just past the 31.2 km the docs count in:
  the owner asked for one in the first third and one in the last third of that range, which there is no
  room for without moving something they asked to keep.
- **Exactly two** (the owner asked for two spots): `HILL_LIST` is a list of numbers, not a picker, so
  the zone's bounds depend on nothing: `datum(z)` reads them, and anything they read would read the
  datum back. `a` (where the crest begins) is 42 m past the end of the feature before it (the brush
  run's footprint ends at 6664, the steep drop's at 31644), because a tread reads the lie of the land
  40 m ahead (`smoothBase`): nothing about the feature before changes. `e` (the end of the run-out) is
  266 m past the slot's middle, 4 m short of the mountain after it.

- **Snapshots.** `skill` and `slow` in `HILL_LIST` are what stood in each zone (below). A test runs the
  world without the hills (`setGrandHills(false)`, in a process of its own: like `setCourse` it must come
  before anything samples the world) and checks that everything else is the same and that the snapshots
  still match: a change to a picker that moves what stood there fails it, and the snapshots (or `a`, if
  the feature before a hill moved) need looking at again.

## The line

- The wander's wiggles are ironed out: inside the zone the trail eases (quintic ramps of `ramps[0]` and
  `ramps[1]` m of z) from the wander onto `x = line[0] + line[1] u + line[2] u^2` (u = z - the zone's
  middle) and back off it, value and slope, by `e` (the mountain's zone after it starts on the plain
  wander). `hillX` / `hillDX` in `trailX` / `trailDX`, exact derivative.
- The numbers were searched (a grid over the line's offset, slope and curve and the two ramps; the
  script was a scratch file, the method is all there is to it): the face and run-out bend least, the
  crest keeps a bend of the wander's own (the tightest in either zone: 18 m on the first's crest, 25 m on
  the second's; a warning sign is for 16.5 m). The first face is dead straight (2 degrees off z); the
  second sweeps round a long curve, 200 to 340 m of radius, 20 degrees one way to 33 the other, because
  the wander there swings 60 m to one side and back within the window (a straight face would have had a
  10 m hairpin at the crest).

## The land

- **The datum falls with it.** As a Sidewinder's, a hill's fall is part of `datum(z)` (z alone):
  `D(z) = design(z) - (lie(z) - lie(a))` on the face, where `lie` is the hills low-passed along the hill's own line
  (as `smoothBase`, without the datum) and `design` the tread. So the whole hillside goes down with the
  tread, far either side of the trail, and everything beyond lies `fall` lower (every place, pad and
  water level is built on `baseHeight`, which has the datum). `swGround` and a Sidewinder's `level` add
  `hillDatum(m.s0)` to their `swBefore`. On the crest `D` eases from 0 to the land's own lie, so it has
  no kink at `a` (a crease across the world).
- **Pressed to the line** (`hillPress`, added to `wild` in `groundHeight`): across `HILL_BAND` (45 m
  whole, easing back to the land's own by 150 m) the rolling hills are replaced by the line's lie plus
  0.6 of their smallest bumps, so the face falls straight down z, not across it, and the tread lies on
  the hillside (the bench and its 8 m blend do the rest).
- **The tread is the design** (`hillTread` in `rawProfile`): a level crest of `HILL_CREST` 22 m, a lip
  that rolls over on `HILL_LIP_R` 30 m (no air below about 17 m/s), the face at `grade`, a transition
  on `HILL_OUT_R` 60 m, and a run-out of `HILL_TAIL` 40 m of z that eases back to the lie of the land (the
  mountain's foot after it is level as well, so the flat goes on). The design takes over from the tread
  there would have been from `HILL_IN` 35 m before `a` (the climb up to the crest) and hands back over
  the last 15 m. `ordinary()` is 0 from 8 m before `a` (eased over 30 more), so no rollers, kickers,
  ledges, rocks or roots on the way up to the crest or on the hill; no berms (`bermAllowed`).
- The riding surface never steps (sampled every 10 cm along the line and 0.3 m either side in the test:
  never more than 4.5 cm in 10 cm, which is the grade).

## Bare, worn, open

- **No trees** across the face and a good way either side: `hillOpen` (in `treeDensity`) opens
  `HILL_OPEN` 90 m either side (a ragged edge, `nC`), thinning back in by 145 m, by z from 90 m before
  the crest to 45 m past the run-out. `openness` follows, so the ground is the meadow's grass layer and
  the groundcover's grass and flowers (dry gold at sunset). The forest's understory there is a few
  bushes, no saplings (`hillBare`: they were the tall thin conifers right by the line).
- **The barn** of the two meadows is not built (the meadow is the hillside); the boulder garden and
  the skills feature that stood in the first zone, and the skills feature in the second, are gone. So
  that nothing after them moves, `skillplan.js` and `slowplan.js` count each as if it were still there
  (`skill` and `slow` in `HILL_LIST`: their kind, where they were), unplaced and listed nowhere. Three
  berms of the first zone's bends went with the bends.
- **A worn line**: `dirtDistance` takes `HILL_WORN` 0.9 m off either side along the face (`hillWorn`),
  so the ground's dirt colour, and the grass kept off it, make a ribbon about 3.4 m wide, as in the
  photos. The rut strip's own colours follow.
- **The haze** thins out on the hill (`hillView`, `env.js` `HILL_LIFT`, the mountain top's `HAZE_LIFT`
  0.42): at the usual density the far end of a 250 m face was nine tenths haze. Pop-in at the tree draw
  limit with the thinner haze was not measured (`tools/popmeter.cjs` not run on the hills).

## Ruts beside the line

- Three grooves (`rutAt`, kind `'hill'`): a pair on the `side` side at 0.7 and 1.05 m from the centre
  line, one at 0.74 m on the other, 0.28 to 0.34 m wide and 10 to 15 cm deep (`hillRutDep` wobbles them
  15%), swaying together a few centimetres over 40 to 60 m. Only where the line is straight
  (`hillRutStrength`: from `rut0`, the end of the ramp onto the line, about 19 m down, to `rut1`, the start
  of the ramp off it, 239 and 246 m down): the first cut ran them over the lip, where the first hill's
  crest keeps an 18 m S of the wander's own, and a rider held at 22 mph drifted 0.53 m off the line there,
  onto an inner groove's wall. The test holds the line to under 150 m of radius wherever there are ruts. Between them a **crown** about a metre wide down the middle, smooth (the
  test: under 1.2 cm across it), standing as proud as the ruts are deep, like everything between grooves.
- Same physics as every rut ("Ruts" in `physics.js`): drop into a groove and it holds you; climb out of
  one fast and it rocks or throws you. `RUT_HOLD` applies on the whole face (`_g.r > 0` across the tread).
- **Drawn** by `ruts.js` in `HILL_CHUNK` 45 m pieces (5 to a hill) that the camera culls one by one,
  coarser than a long steep's strip (`HILL_ACROSS` 0.08 m, `HILL_ALONG` 0.4 m, `HILL_HALF` 1.6 m):
  about 9k triangles a piece.
- A hill is not in `rutAhead`: the followers ride the crown at `V_HILL`, not the ruts at `V_RUT`. The
  HUD still says "Ruts: slow down, pick a line" on the face (it reads the board's own `rut`).

## How it rides

Measured (`tests/grandhill.test.mjs`, both hills, the autopilot steering, no rocks):

- **Held** at 12, 18 or 22 mph from the lip to the bottom: no wipe-out, the wheel never leaves the
  ground, within 1.6 mph of the held speed at the bottom, under 0.42 m off the centre line where the
  ruts are (the inner grooves' walls begin at about 0.5).
- **Hands off** at the lip (neutral): the unconscious hold (`SLOPE_HOLD`) and the rolling and air drag
  let it run up to 14.0 mph on the 25 % hill and 14.2 on the 26 % one: under pushback, never a nosedive.
  (17 to 18 mph before the crown stopped counting as "in the ruts", below: `RUT_HOLD` gave out there.)
- **The crown is the line, not a ridge**: on a grand hill the ruts' strength `r` is full only within
  about 0.2 m of a groove (`rutAt`), so riding the crown at any speed is riding the line. Down IN a groove
  over 15 mph is a fall, as in every rut (`physics.js` `RUT_RIDE_V`, the owner: "you should not be able
  to ride in a rut over 15mph").
- **Full throttle** from the lip: the pushback beep about 14 m down, the buzz, and the nosedive 63 to
  72 m down at about 33 mph (the downhill nosedive speed is 32 mph past a 10 % descent: `noseSpeed`).
  The test accepts a rut throw as well (a rider pinned that fast who strays into the ruts; the rut
  constants were being retuned at the same time).
  That is a big nosedive (60 to 78 health, 2026-12-01: no longer an ambulance by itself): the hill is
  thrilling at a sane throttle and costs a lot to one who holds it pinned.
- **Friends** (`buddy.js _ponder`, `steepAhead` returns the hill as kind `'hill'` with the fields a
  steep's has): out in front they stop 2 to 8 m short of the lip and look down it, then, alone or after
  the player, ride it at `V_HILL` 5.4 m/s (12 mph); never faster than 6.6 m/s on the face in the test,
  never a wipe-out. The autopilot (menu backdrop, tests) rides it at `V_HILL` too (`steepSpeed`).
- **Trail traffic** keeps off it altogether: `slowAround` (passersby.js) covers the zone, so nobody is
  spawned on it or whose way crosses it, and no ranger post stands on it. **Wildlife** keeps 14 m off
  the line (`inGrandHill` in `blocked`): the open hillside either side is theirs.

## Performance (software GL, High, 844 x 390; before = the same positions with no hills; measured on the first cut, ruts down the whole face)

| View | Draw calls before / after | Triangles before / after |
| --- | --- | --- |
| hill 1, chase camera 50 m down the face | 188 / 168 | 1.39M / 1.30M |
| hill 1, from the crest | 181 / 159 | 1.46M / 1.26M |
| hill 1, from the foot looking up | 195 / 169 | 2.95M / 1.38M |
| hill 2, chase camera 35 m down the face | 187 / 169 | 1.37M / 1.28M |

The trees taken off the hillside more than pay for the rut strip.

## Not checked

- No GPU and no phone here: how the drop feels at speed, the frame rate on the hill, how the ruts
  read with a thumb on the stick. Sound: nothing new (the tyre's grit and the rut thump as anywhere).
- From far to the side (85 m and more), the dirt line does not show on the terrain's coarse tiles; from
  the foot, the crest and the chase camera it does.
- Not built: a lone tree on the crest (photo 2), a flat track crossing at the foot (photo 1).

## The first version's CLAUDE.md entry (verbatim)

(the owner: "And you still are not getting what i mean my a long steep hill.   Leave what you have, add two more spots though that are like THIS.", with two photos.) Two, at meadows 13 and 61 (lips z 6728, 31708): 259 and 252 m of trail at 25 and 26 %, falling 62 and 63 m. `land.js` "Grand hills", `ruts.js`, `signs.js`, `V_HILL`; `tests/grandhill.test.mjs`.
Must not break: `HILL_DEFS` bounds are numbers (`datum` reads them; they read nothing that reads it); the land falls with the tread (datum) and lies lower beyond; a displaced feature is still counted (skillplan, slowplan); traffic off it.

## The second version's CLAUDE.md entry (verbatim)

(the owner: "And you still are not getting what i mean my a long steep hill.   Leave what you have, add two more spots though that are like THIS.", with two photos; then "the grand hill is actually a bit too long.  It still does not feel steep at the top.  It needs a drop into it I think.  I was not sure why HowLau stopped there.  maybe a few trees near the top to show the angle a bit more?  and the ruts are straght some and should be curvy, not criss crossing curve, but not just straing down.  Water does not take a path straight down.  There should be a clean line down though, even if it turns a bit.") Two (lips z 6728, 31708): a 27 m plunge at 45 %, then 198 / 195 m of trail at 26 %; a meandering line, ruts beside it, a few trees at the top. `land.js` "Grand hills", `ruts.js`, `forest.js`, `V_HILL`; `tests/grandhill.test.mjs`.
Must not break: `HILL_LIST` bounds are numbers (`datum` reads them); the land falls with the tread; displaced features stay counted; crown 0.8 m clear of grooves; traffic off it.

## Summary moved from CLAUDE.md (2026-12-01, verbatim)

Two (lips z 6728, 31708).

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Grand hills":

```text
(the owner: "And you still are not getting what i mean my a long steep hill.   Leave what you have, add two more spots though that are like THIS.", with two photos; then "the grand hill is actually a bit too long.  It still does not feel steep at the top.  It needs a drop into it I think.  I was not sure why HowLau stopped there.  maybe a few trees near the top to show the angle a bit more?  and the ruts are straght some and should be curvy, not criss crossing curve, but not just straing down.  Water does not take a path straight down.  There should be a clean line down though, even if it turns a bit."; then "grand hill ruts still just run down the sides along the trail.  They don't really force you to find a line.  and it still is not giving me a sense of steep.  Try a few more trees on the left at the top and then a couple near the edge further down to try and show depth?") `land.js` "Grand hills", `ruts.js`, `forest.js`; `tests/grandhill.test.mjs`.
```

## Proposal, not applied (2026-12-12): a gentler plunge on hill 13

The owner wondered whether hill 13 is "just a bit to steep". Measured after the tail drag was loosened, scratch rides of hill 13
with `shape.plunge` 0.76 (the owner's) / 0.66 / 0.60, everything else the same:

| plunge | stopped on it: down in (push by) | human-like rides surviving (of 120) | turned falls | rut falls |
| --- | --- | --- | --- | --- |
| 0.76 | 1.60 s (0.75 s after the scrape) | 73 (76 with the final `TAIL_TURN_COMMIT`) | 43 | 4 |
| 0.66 | 1.58 s (0.80) | 80 | 38 | 2 |
| 0.60 | 1.76 s (1.00) | 71 | 38 | 11 |

The grade is not what throws most riders (the turn lock is, for one steering the line without pushing forward); 0.66 is a
small gain, 0.60 trades turned falls for rut falls (faster into the grooves). If the owner still finds it too hard after
riding the loosened tail: `HILL_LIST[0].shape.plunge` 0.66, nothing else. His call.


## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Grand hills
(the owner: "And you still are not getting what i mean my a long steep hill.   Leave what you have, add two more spots though that are like THIS.", with two photos; then "the grand hill is actually a bit too long.  It still does not feel steep at the top.  It needs a drop into it I think.  I was not sure why HowLau stopped there.  maybe a few trees near the top to show the angle a bit more?  and the ruts are straght some and should be curvy, not criss crossing curve, but not just straing down.  Water does not take a path straight down.  There should be a clean line down though, even if it turns a bit."; then "grand hill ruts still just run down the sides along the trail.  They don't really force you to find a line.  and it still is not giving me a sense of steep.  Try a few more trees on the left at the top and then a couple near the edge further down to try and show depth?") `land.js` "Grand hills", `ruts.js`, `forest.js`; `grandhill.test`.
Then, from the editor (2026-12-10): "Here are the settings i just tested": hill 13, `grand-hills.md`.
Details: `grand-hills.md`.
