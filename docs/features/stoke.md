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
| 12 | `boulders:4:bumper` | bumpers | Orange | boulders | 8546 | 11.3 | After a boulder garden |
| 13 | `cabin:17L:rail` | rail guards | Copper | cabin | 8829 | 11.5 | Behind a cabin |
| 14 | `cabin:17R:bumper` | bumpers | Teal | cabin | 8832 | 11.5 | Behind a cabin |
| 15 | `lake:19:rail` | rail guards | Blue | lake | 9828 | 12.6 | By a great lake's dock |
| 16 | `lookout:20:bumper` | bumpers | Yellow | lookout | 10398 | 13.7 | At a mountain lookout |
| 17 | `boulders:5:rail` | rail guards | Lime | boulders | 11816 | 15.7 | After a boulder garden |
| 18 | `cabin:23L:bumper` | bumpers | Purple | cabin | 11982 | 14.9 | Behind a cabin |
| 19 | `cabin:23R:rail` | rail guards | Sky | cabin | 11977 | 14.9 | Behind a cabin |
| 20 | `lookout:26:bumper` | bumpers | Red | lookout | 13523 | 18.0 | At a mountain lookout |
| 21 | `lake:31:bumper` | bumpers | Plum | lake | 16074 | 22.3 | By a great lake's dock |
| 22 | `boulders:8:rail` | rail guards | Forest | boulders | 17950 | 24.1 | After a boulder garden |
| 23 | `cabin:35L:bumper` | bumpers | Mint | cabin | 18209 | 24.8 | Behind a cabin |
| 24 | `cabin:35R:rail` | rail guards | Pink | cabin | 18213 | 24.8 | Behind a cabin |
| 25 | `bridge:36a:bumper` | bumpers | Copper | bridge | 18610 | 26.0 | By a long bridge |
| 26 | `bridge:36b:rail` | rail guards | Coral | bridge | 18830 | 24.8 | By a long bridge |
| 27 | `lookout:38:bumper` | bumpers | Forest | lookout | 19761 | 27.4 | At a mountain lookout |
| 28 | `boulders:10:rail` | rail guards | Graphite | boulders | 21024 | 27.8 | After a boulder garden |
| 29 | `cabin:41L:bumper` | bumpers | Sand | cabin | 21347 | 29.8 | Behind a cabin |
| 30 | `cabin:41R:rail` | rail guards | Plum | cabin | 21343 | 29.8 | Behind a cabin |
| 31 | `lake:43:bumper` | bumpers | Graphite | lake | 22310 | 27.8 | By a great lake's dock |
| 32 | `lookout:44:rail` | rail guards | Sand | lookout | 22877 | 30.2 | At a mountain lookout |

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

A colour may have more than one find (any of them unlocks it); the Workshop's hint is the first one's. Add the new one to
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
