# Body collision: the rider hits things too

The owner (2026-12-02): "i can't remember if we fixed this, but i think the collision with objects (rocks,
boulders, trees, etc) is for the board only and not the rider. If either hit things you should fall."

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "i think the collision with objects (rocks, boulders, trees, etc) is for the board only and not the rider. If either hit things you should fall." (the body as well as the board); then "I was able to ride right through all these objects.   All objects like these should be collisions" (every solid drawn collides; the audit in this doc); then "And the collisions with other riders is better, but now a little to forgiving.  I keep running into them and nothing happens.  I also hit a rock and just bounced off.  Not all rocks, there is some condition that causes it" (a rock that bounced the board off, fixed: `CRASH_ROCK` 2.4 m/s applies).
- **`BODY_CRASH` 2.4 m/s**: the same as a boulder's crash speed, about 5.4 mph; reason for the exact value not recorded beyond matching `CRASH_ROCK`.
- **Not added, on purpose**: a long bridge's rails for the body, a short bridge's stub posts (left for the owner), overhead signboards (in this doc).

## What collided before

`BoardSim._advance` (`src/rider/physics.js`) tested one thing against solids: the board's footprint, a
`BOARD_R` (0.2 m) circle at the wheel, with no height, against

- every collider's `collide(x, z, r, out)`: trunks (`forest.js`, kind `tree`), rocks, stumps, fallen logs,
  garden boulders and drop stakes (`groundcover.js`, `rock`), cabin walls (`structures.js`, `cabin`), sign
  posts (`signs.js` / `land.js signCollide`, `sign`), the skills features' sign posts (`skills.js`, `sign`),
  landmark solids (`landmarks.js` / `land.js landmarkCollide`, `landmark`), a great lake's dock, boats,
  benches, fire ring and cabin (`greatlake.js` / `lakeplan.js lakeCollide`, `cabin`);
- the boulder gardens' and splits' boulders (`slowplan.js BOULDERS`, every board's own, `rock`);
- a long bridge's rails (`land.js railCollide`, `_railMove`).

The rider's body was tested only against a sign's panel (`c.panel`), and only as the board's own column
(BOARD_R at the board's x, z, from 0.25 to 1.85 m up). Rocks and roots on the tread (`obstacleAt`) and
skills timber are surface, ridden over by the wheel. So a rider carving with the head and hips hanging
out over the side of the trail went straight through a trunk or a boulder the wheel missed.

## What collides now

The board is unchanged (every test above, as it was). After it, `_bodyHit` places the leaning body
(`bodyPoints`, exported) and tests it against every collider at its own height.

**The body** is four circles (`BODY_PARTS`) along the pose `rider.js` solves, from the sim state alone
(`dims.js`: `BODY_LEGS` 1.226 m feet to pelvis, `BODY_CROUCH` 1.15, `SPINE_LEAN` 0.45, `BODY_CHEST` 0.3,
`BODY_HEAD` 0.62; `rider.js` now reads `SPINE_LEAN` from there):

| part | where | radius |
| --- | --- | --- |
| knee | halfway up the legs | 0.12 |
| pelvis | the legs, tipped by `lean` (and the knock's `wobbleRoll`) | 0.18 |
| chest | 0.3 m up the spine, which tips `SPINE_LEAN` of the lean | 0.2 |
| head | 0.62 m up the spine | 0.13 |

The crouch is the pose's own target (carving, landing, a held preload, a stuck landing's absorb), so a
preloaded rider is lower. In the air it is all at the board's height. Every radius is at most BOARD_R and
upright every part is inside the board's column, so **upright nothing changes** (and the pass is skipped).
At full lean (0.62 rad) the hips are about 0.6 m and the head 0.75 m out on the lean's side, which is the
inside of the turn, forward or switch (tested by riding). The rider stands sideways, so the shoulders and
arms lie along the board, which BOARD_R already stands for; the stance's small terms (hips over the toes,
the forward bend, under 0.1 m and opposite) are left out, so goofy is the same.

**Heights.** A collider may have `collideAbove(x, z, r, y, out)`: `collide` counting only what stands above
world height y. Each part asks it at its own centre's height (a dome's crown counts, so the edge of a
rounded rock is generous by a few centimetres). A collider without it is taller than any rider.

| solid | height | from |
| --- | --- | --- |
| trunks, cabin walls, sign posts (2.55 m), skills sign posts | tall | no `collideAbove` |
| landmark solids | tall: an approximation (a tower's guy anchors are low), harmless while nothing of a landmark stands within `LANDMARK_CLEAR` 3 m of the centre line | no `collideAbove` |
| garden / split boulders | the crown, `boulderTall(q)` (1.1 to 1.8 radii, 0.7 an island rock's, 0.75 a flank one's) | `slowplan.js`; `groundcover.js` draws with the same function |
| cover rocks (over 0.5 m) | the scan's height at its scale | `groundcover.js` `tops` |
| stumps | the stump scan's height | `groundcover.js` `tops` (`stumpH`) |
| fallen logs | 2 radii (they lie on the ground) | `groundcover.js` `tops` |
| a steep drop's stakes | 1.15 m | `groundcover.js` `tops` |
| dock posts, dock end, buoy post, beached boat, canoe rack, fire ring, benches | as `greatlake.js` draws them | `lakeplan.js` `solid(x, z, r, top)` |

No placement changed (the cover by inspection: the arrays only grow a parallel one, checked in the browser to match `solids` and be finite; the boulders by a hash): `groundcover.js` keeps a `tops` array parallel to `solids` (no draw from any rng), and
`lakeplan.js` adds a field. `tests/bodycollide.test.mjs` hashes every garden and split boulder.

Not in the body pass, on purpose:
- rocks and roots on the tread (`obstacleAt`), drop lips, skills timber: surface the wheel rides;
- a sign's panel: its own rule as before (the board's column at body height; `SIGN_LANE_CLEAR` is sized for that);
- a long bridge's rails (`RAIL_TOP` 1.07 m): a deliberate omission. The board meets the rail first (RAIL_CRASH,
  the scrape); at full lean the knee (0.47 m) and pelvis (0.74 m) are below the top rail, so a body test there
  would add falls to riding along a deck, which the owner did not ask for;
- brush: soft, never solid.

**What happens.** The deepest hit of any part decides. The board is pushed out with the body (it is one
thing). Into it faster than `BODY_CRASH` (2.4 m/s across it, CRASH_ROCK's figure: a shoulder into a trunk
at 5 mph) is a fall: `crash(kind, v, true)`, cause the solid's own kind (`tree`, `rock`, `sign`, `cabin`,
`landmark`), so health (`CAUSE_FACTOR` 1.0), voices and the rest treat it as hitting that thing; `sim.bodyHit`
is true and `rider.js startFall` stops the upper body against it while the legs and the board carry on
(the board keeps half its speed). Slower is a bump, exactly the board's (`onBump`, speed scrubbed or
bounced). `bodyHits` / `bodyBumps` count them; `bodyCollide = false` turns the pass off. Friends ride
real BoardSims and get the same pass (their ford, rut and wobble exemptions are untouched).

## Measured

2026-12-02, with the body pass on and off:

- Headless, the autopilot over the whole of z 0 to 31200 with the stand-ins the tests can build (signs,
  skills signs, landmarks, great lakes, and the boulders every board has): 8 m/s (97 min) and 11 m/s
  (78 min). 0 body falls and 0 body bumps; every fall the same with the pass off (none at 8, the same 81
  speed wobbles at 11). Full lean reached 0.44 and 0.57 rad.
- Headless, the passers-by harness (a player holding 9 or 11 m/s, two friends with their planned falls,
  1500 s each, about 10 km): 0 body falls or bumps for any of the three.
- The real game (`tools/shotset.cjs`, `t.run` on the game's autopilot at 9 m/s, Low, 150 s from each of
  start, boulders, boulders:2, split, split:2, skill, lake, landmark, mountain, brush, bridge, flow,
  sidewinder, hill, burn: about 13 km with the real forest, cover, cabins and signs): 0 body falls and 0
  body bumps for the player and both friends. Two friend falls (cause `sign`, the board's) happen at the
  same places with the pass off.

Trees are not 6 m from the dirt: `forest.js` lets bark stand about 1.35 m from the centre line
(`TRAIL_HALF_WIDTH + 0.55 + 1.6` trunk radii to the centre), and at full lean the head reaches about 0.87 m
from the board, so a trunk out to about 1.7 m is within reach of a rider on the tread's edge. The zero
counts above are a floor: the autopilot rides the middle.

A forced check in the browser (`?z=600`, a real trunk of 0.51 m radius at the board's left, the board 0.12 m
clear of the bark, lean 0.55 rad held, 5.5 m/s): a fall, cause `tree`, `bodyHit` true, the board still 0.54 m
from the bark; the ragdoll settled (calm 1.9 s after 3 s).

Cost: up to four parts times each collider's `collide` per sim per step while leaning (skipped upright);
not measured with `tools/cpuframe.cjs`.

## Audit: every drawn solid, and what it collides with (2026-12-03)

The owner (2026-12-03, at the first mountain's lookout, a Vista at km 1.0, with a photo of its log rail
fence and stone cairn): "I was able to ride right through all these objects.   All objects like these
should be collisions". Every mesh in the world that looks solid, where its collider is, and whether the
leaning body (`collideAbove`, or tall without one) meets it. "Board" is the BOARD_R circle at the wheel
(`_advance`); "body" is `_bodyHit`; the ragdoll uses `collide` for both.

| solid (drawn by) | board | body | collider (owner of the list) | height for the body |
| --- | --- | --- | --- | --- |
| trunks, section trees, burnt trees (`forest.js`) | yes | yes | `Forest.collide` | tall |
| cover rocks over 0.5 m, stumps, fallen logs, drop stakes (`groundcover.js`) | yes | yes | cell `solids` | `tops` |
| garden and split boulders (`groundcover.js` from `slowplan.js`) | yes | yes | `BOULDERS` (every board's own) | `boulderTall` |
| trail signs' posts, panels (`signs.js`) | yes | panel rule | `signCollide`, `signPanelCollide` | post tall |
| skills features' sign posts (`skills.js`) | yes | yes | `Skills.collide` | tall |
| cabin walls (`structures.js` buildCabin, storybook cottage) | yes | yes | **now** `land.js cabinCollide` | tall |
| **cabin chimney, porch posts, wood pile** | **added** | **added** | `cabinParts` / `cabinCollide` (Structures, lakeplan) | chimney tall, posts 2.2 m, pile 0.82 m |
| great lake dock, buoy, boat ashore, canoe rack, fire ring, benches (`greatlake.js`) | yes | yes | `lakeplan.js` `solids` | `top` |
| a great lake's cabin, now with its chimney, porch posts and wood pile | yes (**parts added**) | yes | `lakeCollide` → `cabinCollide` | as a cabin |
| landmark walls, fences, legs, masts, guy anchors (`landmarks.js`) | yes | yes | `land.js lm.solids` / `landmarkCollide` | tall (an approximation: the paddock fence is 1.3 m, an anchor 0.9 m; all 17 m and more off the tread) |
| **fire lookout's braced base and stair foot; water tower's braced base (legs at ring + 0.5 at the ground) and ladder foot; a pylon's lattice base** | **added** | **added** | `land.js lmMore` (`lm.more`, collide only) | tall |
| **a mountain lookout's bench, log rail fence (9 posts, 8 bays), signpost, cairn** (`structures.js` buildLookout) | **added** | **added** | `land.js lookoutPlan` / `LOOKOUTS` (main.js list) | bench 0.9 m, fence 0.94 m to the top rail, signpost 2.45 m, cairn about 1.5 m |
| a long bridge's rails and posts (`structures.js`) | yes | no, on purpose (below) | `railCollide` (every board's own) | `RAIL_TOP` 1.07 |
| a short bridge's stub posts (0.42 m over the deck, at `RAIL_D` 1.31 m) | no | no | none: **open decision** (below) | |
| tread rocks and roots, drop logs and steep-drop lip logs, berm-jump boulders, ford slabs, skills timber | ridden over | no | surface (`obstacleAt`, profile, `skillSurface`, `fordOf`) | |
| cover rocks of 0.5 m and under, branches, ferns, grass, flowers, root mats beside the tread | no | no | none, on purpose: small, ridden over (rocks off the tread are the wobble's) | |
| brush | soft | soft | `physics.js` BRUSH_* | |
| trail traffic, wildlife, the ambulance, friends' boards when up | never solid (owner rule: "never solid, never in the way"; riders up are `separate`) | | | |
| power-line wires, rotors, a fire lookout's cab | overhead (9 m and more) | | | |
| a TV tower's guy wires | not solid: they come down to the anchors (the anchor blocks are solid), 45 to 60 m from the mast, low only within a few metres of a block | | | |

What was missing (now added), all in `land.js` so a headless test sees what the game does:

- **The mountain lookout** (the owner's photo): `lookoutPlan(p)` is the plan `buildLookout` draws, piece
  for piece (the same rng draws: checked equal to the old drawing at all 14 mountains in 60 km, 602 pieces),
  and its `solids`: the bench as one block to the back log's top, each post a circle to its top, each bay
  between two drawn posts a thin wall along the chord to the top rail, the signpost's post, the cairn
  (r 0.5). Only pieces that are drawn (outside `LOOK_CLEAR` 2.6 m) get a solid. Edges are 3.26 m from
  the centre line at the least over every mountain (`LANDMARK_CLEAR` 3 m is tested). `LOOKOUTS` is in
  main.js's list (cause `landmark`, "a landmark"), so friends meet it too; headless rides that pass no
  list are unchanged.
- **Cabins**: `cabinParts(c)` (the walls as before, plus the chimney, the wood pile and the porch posts at
  buildCabin's own numbers), `cabinCollide` used by `Structures.collide`/`collideAbove` and
  `lakeCollide`; `buildCabin` places the chimney, the pile and the posts from the same parts. A trail cabin's
  nearest part is 8 m from the centre line; a great lake's cabins are tested to `LANDMARK_CLEAR`. The storybook cottage collides the
  same footprint (a style is a picture): its chimney and wood pile stand in the same places; it has no porch,
  so its two porch-post solids stand 1 m beyond the bushes by its step.
- **Landmark bases**: `lmMore(lm)` in a non-enumerable `lm.more`, read by `landmarkCollide` only, so
  `landmarkDistance` (where trees and cover grow), `solidClearance`'s veto of a landmark and the records'
  JSON are exactly as before. The nearest is 11.6 m from the centre line.

Not added, on purpose:

- **A long bridge's rails for the body**: as before (the board meets the rail first; a body test would add
  falls riding along a deck).
- **A short bridge's stub posts**: they stand at the deck's edge, 1.31 m from the centre line, inside
  `LANDMARK_CLEAR` and within a leaning rider's reach. The board would meet one only by riding the deck's
  last 0.2 m; the body would not (they are 0.42 m over the deck, under the knee). Left for the owner to
  decide (a fall for clipping one, or not).
- **The signboards over the lookout's signpost** (1.9 to 2.2 m up) and a fire lookout's stair as it rises:
  over a rider's head, or inside a base that is solid already.

Tests: `tests/mountain.test.mjs` (every lookout piece near the ground lies in a solid; clearance; the tread
and a leaning body's reach, 1.6 m, clear round every hairpin; a board ridden into the bench, a post, a bay,
the signpost and the cairn of three mountains from three angles at 6 m/s falls, at 1.5 m/s stays out; a
leaning rider whose board clears the bench, the cairn and the signpost is thrown, `bodyHit`; the whole
first mountain ridden by the autopilot and two friends with LOOKOUTS on, no fall, no body touch),
`tests/bodycollide.test.mjs` (a cabin's chimney, wood pile and porch post from three angles; heights; a lake
cabin), `tests/landmarks.test.mjs` (every face of every fire lookout, water tower and pylon base). Helpers
`rideAt` and `leanInto` in `tests/helpers.mjs`.

## Not verifiable here

Feel: whether a near miss with a trunk now reads as fair at speed, and whether a clipped shoulder should
throw a rider at 5 mph or only bump. The autopilot does not carve like a person: it rides the middle of
the tread, so a person cutting the inside of a bend near a trunk will meet this rule more often than any
measurement here shows.

## Bouncing off a rock (2026-12-08)

The owner: "I also hit a rock and just bounced off.  Not all rocks, there is some condition that causes it".

Two conditions, both in `BoardSim._advance` (`physics.js`), both found only by putting groundcover's colliders in a headless ride:

1. **The list order.** `groundcover.js` keeps a copy of every boulder garden, split and editor-section boulder in its
   `solids` (kind `rock`: for the ragdoll and the near misses), and `main.js` gives the board `cover` as a collider. The
   board met that copy first and judged it at `CRASH_TREE` 3.2 m/s, pushed out of it, and then never touched
   `slowplan.js BOULDERS`, so the boulders' own `CRASH_ROCK` 2.4 (the owner's "i hit a boulder and just bounced off of it.
   Was like 9mph") never applied in the game: square into a boulder at 5.4 to 7.2 mph bounced the board back. Every test
   built `new BoardSim([])` (no groundcover), where it was a fall. Now `BOULDERS` comes first in the board's loop; the
   copy finds the board already pushed out.
2. **Glancing hits.** Only the speed across a solid counted, and anything over 1 m/s of it under the line did
   `v *= -0.25`: a boulder clipped at 45 to 70 degrees at 10 to 20 mph threw the board BACKWARDS at a quarter of its speed,
   no fall, Skyline and Redwood alike. Now riding `CLIP_V` 4.0 m/s (9 mph) or faster, a hit more than `CLIP_VN` 1 m/s
   across a solid of kind `rock` is a fall (cause `rock`); slower it still bounces (a bump you feel, `onBump`). Under
   1 m/s across it is a graze: it took 40% of the speed every step it touched (`v *= 0.6`), so a board or a leaning body
   brushing along a boulder at speed was stopped in a few steps and then bounced back; from `CLIP_V` a graze on a rock
   now keeps `GRAZE_KEEP` 0.98 a step and rides on (slower, the old stop). The same for the leaning body (`_bodyHit`)
   against a rock. Kind `rock` is the
   slow areas' boulders and groundcover's scanned rocks (over 0.5 m), stumps and fallen logs; trunks, cabins, signs,
   landmarks and rails keep their own lines.

By design, unchanged: rocks and root mats ON the tread (`obstacleAt`, 9 to 18 cm) are ridden over with a knock (the
speed loss below), and over 20 mph in Skyline start a speed wobble that throws a rider who holds on (`SW_*`); never in
Redwood ("No rock wobble on redwood."). A bonk (jump released at the rock) is a launch, not a hit. A berm jump's boulder
is the ramp's crest (surface, ridden off), not a solid.

Measured (a board set 2.5 m short of a lone garden boulder, r 0.42 m, holding its speed, steer 0; the angle is between the
way of travel and the line to the boulder's centre at contact; "as in the game" adds groundcover's copy as a collider):

| mph (contact) | square | 15 | 30 | 45 | 60 | 70 degrees |
| --- | --- | --- | --- | --- | --- | --- |
| before, as in the game, 6 (6) | back | back | back | back | back | stop |
| before, as in the game, 8 (7) | back | back | back | back | back | stop |
| before, as in the game, 10 (9) | fall | fall | back | back | back | back |
| before, as in the game, 15 (14) | fall | fall | fall | fall | back | back |
| before, as in the game, 20 (19) | fall | fall | fall | fall | fall | back |
| after, 6 (6) | back | back | back | back | back | stop |
| after, 8 (7) | fall | fall | fall | back | back | back |
| after, 10 (9) | fall | fall | fall | fall | fall | fall |
| after, 15 and 20 | fall | fall | fall | fall | fall | fall |

Headless before (no copy) was the "after" row for square hits and the "before" one for glancing. A split's path boulder
(r 0.49) and a scanned rock (r 0.35) read the same; Redwood the same as Skyline. Tread rocks (the tallest, 18 cm) and roots
(10 cm) at 10, 15, 20 and 24 mph: ridden over, 19 to 14 mph at the fastest, Skyline and Redwood.

Checked: the autopilot through every boulder garden and split at 8 and 16 mph with two friends: no falls before or after
(friends hold `V_BOULDER` 3.6 m/s there, under `CLIP_V`). One thing it changed: the tests' autopilot used to ride into an
editor section's boulder standing in the tread (`tests/fixtures/section-timber.json`, `boulder-1`), bounce off it and
carry on; at 13 mph that is now a fall, so the autopilot (`tests/helpers.mjs autopilotSteer`) rides round it as a friend
does (`land.js sectionRockNear`, the rule in `buddy.js`).

Tests: `tests/slowareas.test.mjs` ("a boulder in the game"): with groundcover's copy in the list, square at 6.5 mph a fall
(fails before), clipped at 45 to 70 degrees at 15 and 20 mph a fall, Skyline and Redwood, a glancing hit at 6 mph a bump.
`tests/bodycollide.test.mjs` ("the leaning body clipping a rock"): carving at 5 m/s, a rock post 0.35 m beyond the hips is
a fall (body); at 6 m/s the same post is a graze ridden past at over 3 m/s (both went backwards before).

Proposed, not done: trunks and the other solids still bounce back from a glancing hit under `CRASH_TREE` at any speed
(the same `v *= -0.25`), and a graze along one still takes 40% a step; the same `CLIP_V` and `GRAZE_KEEP` rules would
cover them too. Under `CLIP_V` a glancing rock hit still bounces the board back (6 to 8 mph at 45 degrees and more).

Moved from CLAUDE.md 2026-12-03, full text: Must not break: upright is as before; heights come from the solid's own source (`boulderTall`, cover `tops`, lake `top`), never a second copy; a collider without `collideAbove` counts as tall; tread rocks, sign panels, bridge rails keep their own rules.

Must not break (moved from CLAUDE.md): upright is as before; heights come from the solid's own source (`boulderTall`, cover `tops`, lake `top`).

Must not break (2026-12-08): the board meets `BOULDERS` before any other collider (groundcover's copies of the boulders judge at `CRASH_TREE`); a rock clipped from `CLIP_V` is a fall, never a bounce back; a graze from `CLIP_V` rides on (`GRAZE_KEEP`).

## The CLAUDE.md entry in full

Moved here word for word on 2026-12-03 to make room in CLAUDE.md (the owner's quotes stay there too).

(the owner: "i think the collision with objects (rocks, boulders, trees, etc) is for the board only and not the rider. If either hit things you should fall.") The leaning body (four parts, `bodyPoints`) is tested at its own height after the board; into a solid over `BODY_CRASH` 2.4 m/s is a fall (`sim.bodyHit`), slower a bump. `physics.js` `_bodyHit`, `dims.js`, `collideAbove` in `groundcover.js` / `slowplan.js` / `lakeplan.js`; `tests/bodycollide.test.mjs`.

Then: "I was able to ride right through all these objects.   All objects like these should be collisions": lookout fence, bench, cairn, cabin chimney and posts, tower bases (`lookoutPlan`, `cabinParts`, `lmMore` in `land.js`; the audit is in `body-collision.md`).

### As CLAUDE.md had it (shortened there 2026-12-04, verbatim)

(the owner: "i think the collision with objects (rocks, boulders, trees, etc) is for the board only and not the rider. If either hit things you should fall.") The body hits solids too: over `BODY_CRASH` 2.4 m/s a fall. `physics.js` `_bodyHit`, `collideAbove`; `tests/bodycollide.test.mjs`.
Then: "I was able to ride right through all these objects.   All objects like these should be collisions": fences, benches, cairns, chimneys, posts, tower bases.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Body collision":

```text
(the owner: "i think the collision with objects (rocks, boulders, trees, etc) is for the board only and not the rider. If either hit things you should fall.") Over `BODY_CRASH` 2.4 m/s a fall. `physics.js` `_bodyHit`, `collideAbove`; `tests/bodycollide.test.mjs`.
Details: `docs/features/body-collision.md`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Body collision
(the owner: "i think the collision with objects (rocks, boulders, trees, etc) is for the board only and not the rider. If either hit things you should fall.") Over `BODY_CRASH` 2.4 m/s a fall. `physics.js` `_bodyHit`, `collideAbove`; `bodycollide.test`.
Then: "I was able to ride right through all these objects.   All objects like these should be collisions".
Then: "And the collisions with other riders is better, but now a little to forgiving.  I keep running into them and nothing happens.  I also hit a rock and just bounced off.  Not all rocks, there is some condition that causes it": `pileups.md`, `body-collision.md`.
Details: `body-collision.md`.
