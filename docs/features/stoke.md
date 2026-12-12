# Stoke: points, the odometer and finds

The owner asked: "How can we add some game elements to this now?  Like points for bonking?  Milage?  Side trails are worth 5x points since they are slower?  Things to find that make sense to the onewheel community?"
Then: "Side trails 5x would be for distance is what I was thinking.  Maybe it should be 10x actually.  Skip the achievements for now.  Skip the lore.  I like the idea of having to find railguard and bumpers that are different colors to unlock those colors in the workshop though!  It gives a reason to go down the side trails.  Maybe behind a cabin and what not as well."
Then: "riding on berms is style points as well"; "you can make 2 standard colors available to start for both rail guards and bumpers and then you find the rest.  have one guard and one bumper like 200m into the trail so people see you can find them."; "make sure the skill obstacles give some good points for riding them end to end".

Code: `src/stoke.js` (pure: the points, the odometer, `readFrame`), `src/world/finds.js` (pure: where each find lies, its id,
colour and hint), `src/world/findmeshes.js` (draws them), `src/boardstyle.js` (starters, unlocks, the gating), `main.js`
(`stepStoke`, the hooks on `onPop` / `onLand` / `onCrash`, pause), `hud.js` `points()`, `workshop.js` (locked swatches),
`audio.js` `pickup()`. Tests: `tests/stoke.test.mjs`, `tests/finds.test.mjs`.

## Design

- **Personal and local.** The player's own points, on this device; never the friends' (they have no Stoke) and never
  compared with them: "Friends, not a race" stands. No leaderboard, no positions.
- **Points only go up.** No combo, no banking, no multiplier that a fall resets. **A fall costs nothing** already earned;
  it only cancels what was waiting to pay (a landing not yet ridden away from, a skills pass not finished).
- **Game time**: `stepStoke` gets the world's dt (`worldDt(dt, SCALE)`), as the sim does. Physics is untouched: Stoke reads
  `sim` (x, z, v, grounded, crashed, onTrail, deck) and the callbacks main.js already had.
- **Only riding the endless trail**: `state === 'riding'`, not the title screen's backdrop, the tutorial, a trail-editor
  section, the Sidewinder course (`findsOn`) or while the ambulance has the ride.

| what | pays | rule |
| --- | --- | --- |
| distance | 1 point / 10 m of trail (`M_PER_POINT`) | new trail only: a `Coverage` of the main trail parameter, in metres (`trailLength`); a stretch pays once a ride, either way (riding switch, turning round). A jump of over `JUMP_S` 12 in a frame (a respawn, a checkpoint, a mountain's other leg) rebases without paying. Only on the tread (`sim.onTrail` > 0.3) and moving (> 0.5 m/s). |
| side trail | x `SIDE_TRAIL_MULT` 10 its own metres | while on its tread (more than 3 m from the main trail, within its half width + 0.35 m); its metres along (`u`) covered once a ride. Change the constant to 5 for the first idea. Entering it toasts "Side trail ×10". |
| bonk | `BONK_POINTS` 10 / 25 / 50 | the HUD's own tiers (Bonk / Bonk! / Max bonk!), on the same toast: "Bonk!  +25". |
| landing | 5 x round((10 + 25 air + 15 drop) / 5) | a jump of 0.35 s and more (wall clock), paid `CLEAN_HOLD` 0.5 s after touchdown with no fall; "drop" if it came down 0.4 m or more below the take-off (a ledge), else "air". |
| berm | `BERM_PER_M` 0.5 a metre at the crest (0.67 of it at `BERM_Q_MIN`) | grounded, 8 mph and more, between 0.35 and 1.05 of the way up a wall (`surfaceHeight` `out.q`) at least 0.35 m tall (`out.b`). Every berm counts: the trail's, a flow section's, a pump track's and its circuit, a berm jump's. `BERM_CAP` 20 a wall a ride (a wall is `round(s / 30)` and its side), so back and forth on one pays no more. A running "+12 berm" toast, its total when the pass ends (0.3 s off the wall). |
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

**HUD**: this ride's points beside the distance in the top-left cluster (`#pts`, accent colour, `--hud-scale` like the
rest; hidden where Stoke is off). The existing distance is unchanged. **Pause**: the line under the steps reads "Paused ·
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
None in a mushroom trip (tested), none on the Sidewinder course, the tutorial field or a section. They run to z 22,900
(about 30 km of trail): 32 would crowd the first 15 km. Clustered where the owner asked: five on the side trail, two behind
each cabin.

| # | id | part | colour | kind | z | km of trail | the Workshop's hint |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `start:0:rail` | rail guards | Orange | start | 188 | 0.2 | Find it near the start |
| 2 | `start:1:bumper` | bumpers | Lime | start | 196 | 0.2 | Find it near the start |
| 3 | `side:0:rail` | rail guards | Teal | side | 914 | 1.1 | Find it on a side trail |
| 4 | `side:1:bumper` | bumpers | Pink | side | 941 | 1.2 | Find it on a side trail |
| 5 | `side:2:rail` | rail guards | Mint | side | 960 | 1.2 | Find it on a side trail |
| 6 | `side:3:bumper` | bumpers | Sky | side | 999 | 1.3 | Find it on a side trail |
| 7 | `side:4:rail` | rail guards | Purple | side | 1011 | 1.4 | Find it on a side trail |
| 8 | `lake:7:bumper` | bumpers | Blue | lake | 3589 | 4.7 | By a great lake's dock |
| 9 | `cabin:11L:rail` | rail guards | Red | cabin | 5714 | 7.8 | Behind a cabin |
| 10 | `cabin:11R:bumper` | bumpers | Coral | cabin | 5718 | 7.8 | Behind a cabin |
| 11 | `lookout:14:rail` | rail guards | Yellow | lookout | 7276 | 9.4 | At a mountain lookout |
| 12 | ~~`boulders:4:bumper`~~ | bumpers | Orange | boulders | 8546 | 11.3 | After a boulder garden (replaced by `dest:camp`) |
| 13 | `cabin:17L:rail` | rail guards | Copper | cabin | 8829 | 11.5 | Behind a cabin |
| 14 | `cabin:17R:bumper` | bumpers | Teal | cabin | 8832 | 11.5 | Behind a cabin |
| 15 | `lake:19:rail` | rail guards | Blue | lake | 9828 | 12.6 | By a great lake's dock |
| 16 | `lookout:20:bumper` | bumpers | Yellow | lookout | 10398 | 13.7 | At a mountain lookout |
| 17 | ~~`boulders:5:rail`~~ | rail guards | Lime | boulders | 11816 | 15.7 | After a boulder garden (replaced by `dest:pond`) |
| 18 | `cabin:23L:bumper` | bumpers | Purple | cabin | 11982 | 14.9 | Behind a cabin |
| 19 | `cabin:23R:rail` | rail guards | Sky | cabin | 11977 | 14.9 | Behind a cabin |
| 20 | ~~`lookout:26:bumper`~~ | bumpers | Red | lookout | 13523 | 18.0 | At a mountain lookout (replaced by `dest:bear`) |
| 21 | `lake:31:bumper` | bumpers | Plum | lake | 16074 | 22.3 | By a great lake's dock |
| 22 | ~~`boulders:8:rail`~~ | rail guards | Forest | boulders | 17950 | 24.1 | After a boulder garden (replaced by `dest:bigfoot`) |
| 23 | `cabin:35L:bumper` | bumpers | Mint | cabin | 18209 | 24.8 | Behind a cabin |
| 24 | `cabin:35R:rail` | rail guards | Pink | cabin | 18213 | 24.8 | Behind a cabin |
| 25 | `bridge:36a:bumper` | bumpers | Copper | bridge | 18610 | 26.0 | By a long bridge |
| 26 | `bridge:36b:rail` | rail guards | Coral | bridge | 18830 | 24.8 | By a long bridge |
| 27 | `lookout:38:bumper` | bumpers | Forest | lookout | 19761 | 27.4 | At a mountain lookout |
| 28 | ~~`boulders:10:rail`~~ | rail guards | Graphite | boulders | 21024 | 27.8 | After a boulder garden (replaced by `dest:stones`) |
| 29 | `cabin:41L:bumper` | bumpers | Sand | cabin | 21347 | 29.8 | Behind a cabin |
| 30 | `cabin:41R:rail` | rail guards | Plum | cabin | 21343 | 29.8 | Behind a cabin |
| 31 | `lake:43:bumper` | bumpers | Graphite | lake | 22310 | 27.8 | By a great lake's dock |
| 32 | `lookout:44:rail` | rail guards | Sand | lookout | 22877 | 30.2 | At a mountain lookout |
| 33 | `dest:pond` | rail guards | Lime | at | 5946 | | At the pond, down a side trail |
| 34 | `dest:camp` | bumpers | Orange | at | 8346 | | At the kids camp, down a side trail |
| 35 | `dest:stones` | rail guards | Graphite | at | 12131 | | In the stone circle, down a side trail |
| 36 | `dest:bigfoot` | rail guards | Forest | at | 18289 | | At Bigfoot's cave, down a side trail |
| 37 | `dest:bear` | bumpers | Red | at | 20716 | | At the bear's den, down a side trail |

**Destinations replace five SPOTS rows (2026-12-12).** The five destination side trails (`side-trails.md`
"Destinations") each hold a find of a colour SPOTS already gave a find; `finds.js` `dedupe` keeps one find per colour
per part, deterministically: an added (`at`) find stands, the SPOTS one of the same part and colour is dropped (its
`replaced` names the destination's id; it is `gone` and never laid). The rows struck through above stand down; the SPOTS
table itself is untouched, so a branch re-spreading SPOTS merges without counting colours by hand (if it moves those
colours elsewhere, the destinations replace those instead). The dropped rows, as they stand in `SPOTS`:

```js
['boulders', 4, 'bumper', 'Orange', 8546],  // -> dest:camp
['boulders', 5, 'rail', 'Lime', 11816],     // -> dest:pond
['lookout', 26, 'bumper', 'Red', 13523],    // -> dest:bear
['boulders', 8, 'rail', 'Forest', 17950],   // -> dest:bigfoot
['boulders', 10, 'rail', 'Graphite', 21024], // -> dest:stones
```

Arriving in a destination's clearing (within 0.8 of its radius, `sceneAt`) also pays `ARRIVE_POINTS` 200 once a ride
(`Stoke.arrived(id)`), toast "Found the pond  +200".

- **start**: about 200 m of trail in, on the tread 0.35 m either side of the centre line, slid forward off the first rocks
  and tutorial signs (never dropped). The autopilot from the trailhead picks both up.
- **side**: on the side trail's tread (0.22 m off its line; its half width is 0.45) at 22 / 38 / 54 / 70 / 86 % of its
  length, slid along it off rocks (1.6 m) and ledges (4 m). The edges' boulders and trees start 0.3 m off the tread, so
  "1 to 2 m off the line" would have put them in the brush: on the tread, any line down it passes within reach. A
  follower ridden down it at 4 mph picks all five up.
- **cabin**: 5.2 m behind its middle (its back wall is 2.3 m), 2.2 m to either side: in its cleared yard (no tree within 8 m of its middle
  ), about 18 m from the trail, ridden round to.
- **lake**: a great lake's dock foot, 1.6 m back toward the trail and 1.4 m along the shore.
- **boulders**: 4 m of trail past the end of a boulder garden, on the centre line.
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
