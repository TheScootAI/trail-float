# Stoke: points, the odometer and finds

The owner asked: "How can we add some game elements to this now?  Like points for bonking?  Milage?  Side trails are worth 5x points since they are slower?  Things to find that make sense to the onewheel community?"
Then: "Side trails 5x would be for distance is what I was thinking.  Maybe it should be 10x actually.  Skip the achievements for now.  Skip the lore.  I like the idea of having to find railguard and bumpers that are different colors to unlock those colors in the workshop though!  It gives a reason to go down the side trails.  Maybe behind a cabin and what not as well."
Then: "riding on berms is style points as well"; "you can make 2 standard colors available to start for both rail guards and bumpers and then you find the rest.  have one guard and one bumper like 200m into the trail so people see you can find them."; "make sure the skill obstacles give some good points for riding them end to end".
Then (spread): "don't put two findables behind the same cabin. Want to spread things out more".
Then (2026-12-12): "The lime bumpers came way to close to the first found item. Need to space these finds out so it takes a while to find them all".

Code: `src/stoke.js` (pure: the points, the odometer, `readFrame`), `src/world/finds.js` (pure: where each find lies, its id,
colour and hint), `src/world/findmeshes.js` (draws them), `src/boardstyle.js` (starters, unlocks, the gating), `main.js`
(`stepStoke`, the hooks on `onPop` / `onLand` / `onCrash`, pause), `hud.js` `points()`, `workshop.js` (locked swatches),
`audio.js` `pickup()`. Tests: `tests/stoke.test.mjs`, `tests/finds.test.mjs`.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "Side trails 5x would be for distance is what I was thinking.  Maybe it should be 10x actually.  Skip the achievements for now.  Skip the lore.  I like the idea of having to find railguard and bumpers that are different colors to unlock those colors in the workshop though!  It gives a reason to go down the side trails.  Maybe behind a cabin and what not as well." (10x, finds that unlock Workshop colours, no achievements or lore); "riding on berms is style points as well"; "you can make 2 standard colors available to start for both rail guards and bumpers and then you find the rest.  have one guard and one bumper like 200m into the trail so people see you can find them."; "make sure the skill obstacles give some good points for riding them end to end".
- **Changed by the owner**: finds spread out ("The lime bumpers came way to close to the first found item. Need to space these finds out so it takes a while to find them all"; and one find a cabin); a fall costs points ("Should a fall ever cost points? - Yes": until then points only went up); the readout under the mph ("The points should be up under the mph so you know they are happening.").
- **`FALL_SHARE` 0.1, `FALL_CAP` 250, `ARRIVE_POINTS` 200**: set when the owner said yes (`decisions.md`); reason for the values not recorded.

## Design

- **Personal and local.** The player's own points, on this device; never the friends' (they have no Stoke) and never
  compared with them: "Friends, not a race" stands. No leaderboard, no positions.
- **A fall costs a share of the points** (the owner, 2026-12-12: "Should a fall ever cost points? - Yes"; until then
  points only went up and a fall cost nothing already earned). No combo, no banking, no multiplier that a fall resets.
  A fall (the player's `onCrash` while the points count: any cause, a pile-up too) takes `fallCost(points)`:
  `FALL_SHARE` 0.1 of this ride's points, rounded, at most `FALL_CAP` 250 a fall, never more than there are (so never
  below zero; under 5 points a fall costs nothing). 37 from 370, 250 from 2,500 and up. It also cancels what was waiting
  to pay, as before (a landing not yet ridden away from, a skills pass not finished). `stoke.lost` / `stoke.falls` count
  them. Shown beside the points under the speed: "-37 pts" (red), the number dipping red. The best ride is the ride's
  points as they stand (`Odometer.bestWith`: the best before this ride, or this ride's points now), so a fall after a
  peak takes its cost off the record too; the pause line's "best" reads the same.
- **Game time**: `stepStoke` gets the world's dt (`worldDt(dt, SCALE)`), as the sim does. Physics is untouched: Stoke reads
  `sim` (x, z, v, grounded, crashed, onTrail, deck) and the callbacks main.js already had.
- **Only riding the endless trail**: `state === 'riding'`, not the title screen's backdrop, the tutorial, a trail-editor
  section, the Sidewinder course (`findsOn`) or while the ambulance has the ride.

| what | pays | rule |
| --- | --- | --- |
| distance | 1 point / 10 m of trail (`M_PER_POINT`) | new trail only: a `Coverage` of the main trail parameter, in metres (`trailLength`); a stretch pays once a ride, either way (riding switch, turning round). A jump of over `JUMP_S` 12 in a frame (a respawn, a checkpoint, a mountain's other leg) rebases without paying. Only on the tread (`sim.onTrail` > 0.3) and moving (> 0.5 m/s). |
| side trail | x `SIDE_TRAIL_MULT` 10 its own metres | while on its tread (more than 3 m from the main trail, within its half width + 0.35 m); its metres along (`u`) covered once a ride. Change the constant to 5 for the first idea. Entering it toasts "Side trail ×10". |
| bonk | `BONK_POINTS` 10 / 25 / 50 | the HUD's own tiers (Bonk / Bonk! / Max bonk!) on the bonk's toast; "+25 bonk" beside the points. |
| landing | 5 x round((10 + 25 air + 15 drop) / 5) | a jump of 0.35 s and more (wall clock), paid `CLEAN_HOLD` 0.5 s after touchdown with no fall; "drop" if it came down 0.4 m or more below the take-off (a ledge), else "air". |
| berm | `BERM_PER_M` 0.5 a metre at the crest (0.67 of it at `BERM_Q_MIN`) | grounded, 8 mph and more, between 0.35 and 1.05 of the way up a wall (`surfaceHeight` `out.q`) at least 0.35 m tall (`out.b`). Every berm counts: the trail's, a flow section's, a pump track's and its circuit, a berm jump's. `BERM_CAP` 20 a wall a ride (a wall is `round(s / 30)` and its side), so back and forth on one pays no more. A running "+12 berm" beside the points, its total when the pass ends (0.3 s off the wall). |
| skills feature | `SKILL_POINTS` by kind | on its timber (`sim.deck`) from within `SKILL_END` 1.2 m of one end to within it of the other, never off it longer than 0.4 s, no fall, then 0.5 s ridden away; once a pass (back and forth on it without leaving pays once); at any speed. |

Skills features, end to end:

| kind | points | why |
| --- | --- | --- |
| log ride | 250 | the narrowest timber (0.25 m) and round |
| seesaw | 200 | it tips under you at the pivot |
| skinny | 200 | 0.3 m, ramps up to 0.5 m |
| ladder drop | 150 | up the ladder, off the end |
| split's beam (11 m) | 150 | |
| wave | 100 | the widest, pumped like rollers |
| split's short beam (7.5 m) | 100 | |

The brief asked for "roughly 5 to 10x the distance points the same stretch would pay, e.g. 100 to 300 points": the two
do not agree (a 10 m feature is 1 distance point), so the example numbers were used. For scale, a kilometre of trail is
100, a clean pass of the flow section's nine walls about 35, a big bonk 25.

Measured (`tests/stoke.test.mjs`): the flow section at z 522 ridden wall to wall at 15 mph: 35 berm points, its centre
line 0; every kind and both beams ridden at 7 and 12 mph pay once; veering off half way pays nothing; 25 m down the side
trail: 24 points (2.5 m of main trail would have paid none).

## The odometer

`Odometer` (`tf-odometer`, JSON `{ total, side, best }`: metres ridden in all, of it on side trails, the most points in one
ride). Every read and write in try / catch; saved every 20 s riding, on pause, on a new ride and when the page is hidden.
This ride's distance is every metre moved (`rideM`, both ways), unlike the points.

**HUD**: this ride's points on a line of their own right under the speed, top centre (the owner, 2026-12-12: "The
points should be up under the mph so you know they are happening."; before that they sat beside the distance in the
top-left cluster): `#pts` inside `.speed` (`index.html`), accent colour, 14 px times `--hud-scale`, hidden where Stoke is
off. A rise pops the number (`hud.js` `points`: `PTS_POP` 5 or more at once a big pop, less, the distance's point every
10 m, a small tick), a fall's cost dips it red; every change is named beside it for a moment (`#ptsAdd`,
`hud.pointsDelta`): "+25 bonk", "+150 beam", "+40 air", "+12 berm", "-37 pts" (red). Those used to be centre toasts
(`hud.toast`), which a subtitle held back; the bonk keeps its own "Bonk!" toast. CSS animations only; with reduced
motion a glow. It sits between the speed and the warn line (`#warn` starts 26 px under the digits), clear of the pause
button (top right) and the TOP / BEST line (top left); checked at 844 x 390, 874 x 292 and 390 x 664. The distance is
unchanged. **Pause**: the line under the steps reads "Paused ·
128 pts · 1.42 mi (side trail 0.12 mi) · lifetime 54.30 mi · best 2,310 pts" (units follow `tf-units`).

## Finds

Two starter colours for both parts, Black and White (`STARTERS`; the default bumper is Black). Every other palette colour
is locked per part until its find is picked up: the 10 others of the old palette and 6 new (Coral `#ff6f61`, Mint
`#7ce8c4`, Sky `#6cc4ff`, Copper `#b8693d`, Sand `#d8c28f`, Plum `#7a2f6e`): 16 a part, **32 finds**, one per locked
colour per part. The rail guards' **Rider** swatch (the character's own colour, `GUARD_COLORS`) is always open: every
character's default is never locked. Friends' boards keep their characters' colours.

Unlocks: `tf-unlocks`, JSON `{ rail: [hex], bumper: [hex] }` (`parseUnlocks` keeps only real lockable colours). The saved
style (`tf-board`) is read through them: a colour not found yet shows as the default, part by part, but the save itself is
left alone, so an older pick comes back the moment its colour is found (and the board takes it at once). `?unlockall=1`
opens every colour for that page (not saved).

**Picking one up**: the player's board within `REACH` 1.5 m (flat), not falling: the colour unlocks and saves, a chime
(`Sound.pickup()`, three synthesised notes), a light rumble, the toast "Found: Teal rail guards: unlocked in the Workshop"
(retried past a subtitle, as a segment's line is). A colour already found lies there no more.

**Drawn** (`findmeshes.js`): a rail guard pair or a bumper in its colour, emissive, turning slowly and bobbing a little, under a
faint additive column of its colour 2.6 m tall that reads from down the trail. A pool of 4, re-assigned to the finds within
160 m four times a second; no allocation a frame, no shadow, no collider: the world is the same with them and without.

**Where**: laid from the place records the pickers already make, never by sampling the ground for a spot; laid out only
as the board comes within `LAY_AHEAD` 700 m of its z (the boulder gardens' chain costs a second if run ahead of the ride).
None in a mushroom trip (tested), none on the Sidewinder course, the tutorial field or a section. They run to z 36,788
(about 48 km of trail; `FIND_Z_MAX` 38,000). The owner: "don't put two findables behind the same cabin. Want to spread things
out more": **one find a cabin**, and no two finds within 400 m of each other anywhere (tested) except the side trail's two
(and the first bumper against them: the side trail leaves the main trail by it). Then (2026-12-12): "The lime bumpers came
way to close to the first found item. Need to space these finds out so it takes a while to find them all": the start guard
(Orange, z 188) is alone at the start; the first bumper (Lime, kind `early`, z 805, 617 m on, on the main trail) is the
second find in plain sight, the side trail keeps two (Teal and Pink, 147.5 m apart along it), and 28 lie along the main
trail (23 since five went to the destinations, below), **at least 924 m apart** (tested: 900), 1.2 km on average, the kinds mixed (never the same twice running), bumper
and guard alternating, no colour twice in a part. The first is 918 m past Lime. Where the world has nothing to stand at (the
mushroom trips at z 2360, 14840, 27320, 39800 and the Sidewinder's downhill) the gap is longer: 2 km at the most. A far find
costs no more to lay than a near one (steep 60 ms at z 25,000+, cabin 34 ms, ford 6 ms, the rest cached with their place
records; a split, garden or brush anchor looks 400 m either side of its z).

| # | id | part | colour | kind | z | km of trail | the Workshop's hint |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `start:0:rail` | rail guards | Orange | start | 188 | 0.2 | Find it near the start |
| 2 | `early:0:bumper` | bumpers | Lime | early | 805 | 0.9 | Find it on the first stretch of trail |
| 3 | `side:0:rail` | rail guards | Teal | side | 889 | 1.0 | Find it on a side trail |
| 4 | `side:1:bumper` | bumpers | Pink | side | 1011 | 1.4 | Find it on a side trail |
| 5 | `steep:3:rail` | rail guards | Red | steep | 1723 | 2.3 | At the foot of a steep drop |
| 6 | `lake:7:bumper` | bumpers | Yellow | lake | 3589 | 4.6 | By a great lake's dock |
| 7 | `splitpre:2:rail` | rail guards | Blue | splitpre | 4994 | 6.6 | Before a trail split |
| 8 | `steep:11:bumper` | bumpers | Graphite | steep | 6123 | 7.9 | At the foot of a steep drop |
| 9 | ~~`lookout:14:rail`~~ | rail guards | Sky | lookout | 7276 | 9.4 | At a mountain lookout (dropped for `dest:pond`) |
| 10 | ~~`gardenpre:4:bumper`~~ | bumpers | Coral | gardenpre | 8408 | 10.6 | Before a boulder garden (dropped for `dest:camp`) |
| 11 | `lake:19:rail` | rail guards | Purple (was Forest) | lake | 9828 | 12.6 | By a great lake's dock |
| 12 | `ford:21:bumper` | bumpers | Sand | ford | 10941 | 15.2 | Past a stream ford |
| 13 | ~~`cabin:23L:rail`~~ | rail guards | Copper | cabin | 11982 | 15.0 | Behind a cabin (dropped for `dest:stones`) |
| 14 | `steep:24:bumper` | bumpers | Teal | steep | 12906 | 16.2 | At the foot of a steep drop |
| 15 | `ford:27:rail` | rail guards | Pink | ford | 14080 | 18.3 | Past a stream ford |
| 16 | `lake:31:bumper` | bumpers | Mint | lake | 16074 | 22.3 | By a great lake's dock |
| 17 | ~~`splitpre:8:rail`~~ | rail guards | Purple | splitpre | 17418 | 23.9 | Before a trail split (dropped for `dest:bigfoot`) |
| 18 | `brush:4:bumper` | bumpers | Plum | brush | 18574 | 25.5 | After a run of tall brush |
| 19 | `lookout:38:rail` | rail guards | Yellow | lookout | 19761 | 27.5 | At a mountain lookout |
| 20 | ~~`steep:40:bumper`~~ | bumpers | Orange | steep | 21163 | 28.4 | At the foot of a steep drop (dropped for `dest:bear`) |
| 21 | `lake:43:rail` | rail guards | Copper (was Graphite) | lake | 22310 | 27.6 | By a great lake's dock |
| 22 | `ford:45:bumper` | bumpers | Blue | ford | 23401 | 30.5 | Past a stream ford |
| 23 | `cabin:47L:rail` | rail guards | Mint | cabin | 24443 | 32.0 | Behind a cabin |
| 24 | `steep:49:bumper` | bumpers | Copper | steep | 25567 | 31.5 | At the foot of a steep drop |
| 25 | `splitpre:12:rail` | rail guards | Sand | splitpre | 26890 | 37.8 | Before a trail split |
| 26 | `lake:55:bumper` | bumpers | Coral (was Red) | lake | 28551 | 39.2 | By a great lake's dock |
| 27 | `splitpre:14:rail` | rail guards | Plum | splitpre | 29928 | 42.3 | Before a trail split |
| 28 | `bridge:60b:bumper` | bumpers | Sky | bridge | 31297 | 41.3 | By a long bridge |
| 29 | `ford:63:rail` | rail guards | Coral | ford | 32780 | 44.0 | Past a stream ford |
| 30 | `cabin:65L:bumper` | bumpers | Forest | cabin | 33789 | 42.7 | Behind a cabin |
| 31 | `lookout:68:rail` | rail guards | Sky (was Lime) | lookout | 35367 | 45.4 | At a mountain lookout |
| 32 | `steep:70:bumper` | bumpers | Purple | steep | 36788 | 48.1 | At the foot of a steep drop |
| 33 | `dest:pond` | rail guards | Lime | at | 5946 | | At the pond, down a side trail |
| 34 | `dest:camp` | bumpers | Orange | at | 8346 | | At the kids camp, down a side trail |
| 35 | `dest:stones` | rail guards | Graphite | at | 12131 | | In the stone circle, down a side trail |
| 36 | `dest:bigfoot` | rail guards | Forest | at | 18289 | | At Bigfoot's cave, down a side trail |
| 37 | `dest:bear` | bumpers | Red | at | 20716 | | At the bear's den, down a side trail |

**Destinations (2026-12-12).** The five destination side trails (`side-trails.md` "Destinations") each hold a find
(`sidetrailplan.js` `sideDestFinds`, added with `addFinds`). For each, the same-part `SPOTS` row nearest it is dropped
(commented out in `SPOTS`, struck through above) and that row's colour goes to the row that had the destination's, so
the late rows all stand and there is still one find per locked colour per part (16 + 16): Forest guards (Bigfoot) take
`splitpre:8`'s Purple to `lake:19`; Graphite guards (stones; `cabin:23L` was 213 m from them) give `lake:43` Copper; Red
bumpers (bear) take `steep:40` out, and `lake:55` takes the Coral of `gardenpre:4`, dropped for the camp (it stood 94 m
from the camp's clearing); Lime guards (pond) take `lookout:14` out and give `lookout:68` its Sky. 23 finds stand on the
main trail, still 924 m apart at the least; across a dropped row guard and bumper may come twice (three places). A
destination's side trail covers its fork to fork in the gap rule: the longest stretches with no find are beside the pond
and camp trails (6123 to 7950, 1.8 km) and before Bigfoot's (16074 to 18000, 1.9 km), under 2.2 km (tested). `finds.js`
`dedupe` still stands an added find over a `SPOTS` one of the same colour and part (that one `replaced`, never laid); the
test asserts nothing is replaced, so a later re-spread that hands out a destination's colour fails loudly.

Arriving in a destination's clearing (within 0.8 of its radius, `sceneAt`) also pays `ARRIVE_POINTS` 200 once a ride
(`Stoke.arrived(id)`), toast "Found the pond  +200".

- **start**: about 200 m of trail in, on the tread 0.35 m either side of the centre line, slid forward off the first rocks
  and tutorial signs (never dropped). The autopilot from the trailhead picks the guard up. The first bumper (`early`) is the
  same at about 800 m of trail (`START_AT`), on the tread 0.35 m to the side.
- **side**: on the side trail's tread (0.22 m off its line; its half width is 0.45) at 17.5 and 165 m
  of its 187.5 m (`SIDE_U`: its two as far apart as it allows, 147.5 m), slid along it off rocks (1.6 m) and ledges (4 m). The edges' boulders and trees start 0.3 m off the tread, so
  "1 to 2 m off the line" would have put them in the brush: on the tread, any line down it passes within reach. A
  follower ridden down it at 4 mph picks both up.
- **cabin**: 5.2 m behind its middle (its back wall is 2.3 m), 2.2 m to its left (one find a cabin): in its cleared yard (no tree within 8 m of its middle
  ), about 18 m from the trail, ridden round to.
- **lake**: a great lake's dock foot, 1.6 m back toward the trail and 1.4 m along the shore.
- **boulders** (`gardenpre`): a garden's find stands 30 m before its footprint (`BEFORE`), on the centre line ("Before a
  boulder garden"; its far end is too near a cabin to stand at).
- **splitpre**: the same, 30 m before a trail split's footprint ("Before a trail split").
- **steep**: 5 m of trail past the foot of a short steep drop (`FOOT`), on the centre line ("At the foot of a steep drop").
- **brush**: 4 m past the end of a brush run ("After a run of tall brush").
- **ford**: 8 m past a ford's riffle (`FORD_PAST`; "Past a stream ford").
- **lookout**: the hairpin on a mountain's crest (`lx`, `lz`), on the tread.
- **bridge**: 4 m of trail before and after a long bridge's ramps, on the centre line.

### Adding a find (a destination scene, a side trail's end)

The table lives in `src/world/finds.js`: `SPOTS` for the ones laid from place records, and `addFinds(specs)` for anything
else, at import time or before the ride reaches it:

```js
import { addFinds } from './finds.js';
addFinds([{ id: 'pond:1', kind: 'guard', color: 'Teal', z: 12480, across: 18, hint: 'By the pond' }]);
// kind 'guard' | 'bumper'; color a PALETTE name or hex (a locked one); z the main trail parameter and across m to the
// side of its centre line (+ toward +x), or x for a world point (x, z); hint the Workshop's line
```

One find per colour per part stands: an added find replaces a SPOTS find of the same part and colour (`dedupe`, above); between two added ones the first stands. Add the new one to
`tests/finds.test.mjs`'s counts and reachability checks.

## The Workshop

Locked swatches are dimmed, dashed and padlocked (`.locked`, `aria-disabled`, not `disabled`, so a tap or a controller's A
still reaches them): picking one changes nothing and shows "Pink: Find it on a side trail" in that part's label for 3 s.
The grid is 9 across now (18 colours a part): at 844 x 390 and 874 x 292 both grids and the header fit the panel with no
scroll (measured: the panel's scroll height equals its height). Swatches are about 33 px (844 wide) and 28 px (874 x 292).

## What only a hand can judge

How the HUD's points feel while riding (too busy? too quiet?), whether a find reads at a glance at speed (the column) and
is not too loud close up, the chime's level on the phone speaker, whether the point values feel fair (berms vs bonks vs
skills), and the Workshop swatch size by thumb. No GPU here: frame rate, sound, touch and gamepad were not exercised.

## Riding switch scores 1.25x

The owner (2026-12-12): "How about riding switch scores 1.25x multiplier for everything". `SWITCH_MULT` 1.25 in `src/stoke.js`;
`main.js` `stepStoke` sets `stoke.mult` each frame (1.25 while `sim.travelSign < 0`, else 1). It scales every earning: distance
(and side trails), bonks, landings, berm carving (and its per-wall cap, 25 instead of 20), skills and the destination arrival.
Discrete awards are rounded after the multiply (a Max bonk is 63). A fall's cost is still 10% of the points as they stand, so
it is not multiplied. Friends never score, so it is the player only. Test: `tests/stoke.test.mjs` (last test).

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Stoke: points, odometer, finds
(the owner: "Side trails 5x would be for distance is what I was thinking.  Maybe it should be 10x actually.  Skip the achievements for now.  Skip the lore.  I like the idea of having to find railguard and bumpers that are different colors to unlock those colors in the workshop though!  It gives a reason to go down the side trails.  Maybe behind a cabin and what not as well."; "riding on berms is style points as well"; "you can make 2 standard colors available to start for both rail guards and bumpers and then you find the rest.  have one guard and one bumper like 200m into the trail so people see you can find them."; "make sure the skill obstacles give some good points for riding them end to end"; 2026-12-12: "The lime bumpers came way to close to the first found item. Need to space these finds out so it takes a while to find them all": `finds.js` `SPOTS`) `src/stoke.js`, `world/finds.js`, `findmeshes.js`; tests stoke, finds.
Then "Should a fall ever cost points? - Yes": `fallCost`. "The points should be up under the mph so you know they are happening.": `#pts`.
Then "How about riding switch scores 1.25x multiplier for everything": `SWITCH_MULT`.
Details: `stoke.md`.
