# Warning signs and tutorial signs

The full write-up, moved verbatim from CLAUDE.md (its "Features" entry there keeps the rules that must not break). Paths are from the repository root.

Brown park-style signs before every bend too sharp to hold at pushback speed, and six tutorial signs at the start.
Code: `land.js` `trailBends` / `trailSigns` / `tutorialSigns` / `signCollide`, `world/signs.js`; `tests/signs.test.mjs`.

**Warning signs** ("when there is a sharp corner add a trail sign so I know to slow down";
`land.js` `trailBends` / `trailSigns` / `signCollide`, drawn by `world/signs.js`, pinned by
`tests/signs.test.mjs`). One shape, in `land.js`: where the bends are, where each sign stands,
which way its arrow points and the post the board can hit all come from there; `signs.js`
only draws the ones within 170 m.
- **A sharp bend** is one the tyre cannot hold at the board's own limit: 6 m/s^2 of grip
  (`A_LAT_TRAIL`) at pushback speed (22 mph) is a 16.1 m circle, so `SIGN_RADIUS = 16.5` m,
  measured as the mean over 6 m of trail. Under `HAIRPIN_RADIUS = 12` m it is a hairpin: a
  U-turn arrow and a board of chevrons instead of a curved arrow. The test holds
  `SIGN_RADIUS` to the two physics constants.
- **Where they are.** Every mountain hairpin (five or six a mountain), every Sidewinder
  switchback, and only the very tightest bends of the ordinary trail, whose bends are 15 m and
  wider. In z 0 to 31200 (measured 2026-11-29): 83 signs, 38 on seven mountains, 35 on three
  Sidewinders (33 hairpins, 2 sharp) and 10 on everything else (8 on ordinary trail at s 645,
  5977, 8397, 14077, 15709, 18129, 25251, 28947, and 2 in the one pump track whose bends the
  wander left under 16.5 m, s 23138); the first at 645 m, then 790 m at the foot of the first
  mountain. Measured:
  the autopilot holds every ordinary bend flat out within 0.7 m of the centre line. `trailSpeed` (what the autopilot and friends slow for) was not
  used as the definition: it is infinite on all ordinary trail and has braking distance
  folded in. To sign more of the ordinary trail raise `SIGN_RADIUS` (20.8 m is what cannot
  be held at 25 mph, the old flat-out speed: the board now reaches 30; an estimate from the spread of bend radii is one sign every
  250 m or so, not measured).
- One sign a corner, `SIGN_LEAD` = 30 m of trail before it begins (bends closer together
  than 35 m share one), `SIGN_OFFSET` = 1.8 m from the centre line on the outside of the
  bend, facing back down the trail. A spot in water, on a bridge, in a cabin's yard or on a
  lookout slides along the trail, then across it (`signSpot`); it is never dropped.
  Trees, bushes and ground cover keep clear of the post (`signDistance` in `forest.js` and
  `groundcover.js`).
- **Left and right were tested, not reasoned**: the test rides the autopilot through each
  signed bend and requires `dir === 'right'` exactly where its steering input is positive.
  (Heading +z, +x is on the rider's LEFT.) The painted arrow was checked in screenshots.
- Bends are found a 520 m chunk at a time on a fixed grid of the trail parameter and a bend
  belongs to the chunk it begins in, so a list never depends on how it was asked for.
- **Tutorial signs** (the owner: "add signs at the start of the trail like that to intro the
  controls and then one by a rock to show how to bonk"; they replaced four showcase signs).
  `TUTORIAL_SIGNS` / `tutorialSigns()` / `tutorialRock()` in `land.js`: LEAN ("UP = GO",
  "DOWN = BRAKE", "L STICK · W S"), STEER ("LEFT / RIGHT", "R STICK · A D"), JUMP ("TAP TO HOP",
  "BUTTON · SPACE") and BONK ("HOLD JUMP", "LET GO AS YOU", "HIT A ROCK": it said "PRESS JUMP" until the release became the jump, see `controls.md`), alternating sides
  (LEAN on the rider's right). Each is placed by metres of trail *before the fourth rock on the
  tread* (`TUTORIAL_ROCK`; `before` 109.5, 77.5, 45.5, 13.5: 32 m apart. The owner: "have the signs
  be much further apart", then "spread out some more": the first version was 6.5 m apart, then
  18 m), so they follow the obstacles if those change: today that rock is at s 114.9 (12 cm; the
  root mat at 25.8 is not a rock, and rocks at 36, 61 and 74 come first) and the signs stand at
  s 9.7, 41.0, 71.3 and 101.7.
  **The shoulder buttons** (2026-12-03; the owner: "will need signs spaced out at the start to explaing the L1 and R1
  buttons too"): two more past the rock (a negative `before` is metres of trail after it): LOOK ("BEHIND YOU",
  "HOLD R1 / RB", "KEY B"; an eye over a back arrow) at s 134.1 (`before` -21, rider's right, 34.6 m of trail after BONK,
  between the rocks at 115 and 159) and TAUNT ("FRIENDS RACE", "L1 / LB · G", "AGAIN TO STOP"; a speech bubble with a "!")
  at s 205.5 (`before` -99, rider's left, 78 m on, 13.5 m past the ledge at 192 and 16.5 m before the rock at 222), all
  before the traffic's `START` 400 and the first warning sign (645). No touch line: neither has a touch control. They
  are painted in the atlas's two free cells (`TUT_EXTRA` in `signs.js`: the last of the second row, the sixth of the
  third), so the picture does not grow. JUMP now reads "TAP TO HOP", "R2 / A · SPACE", "OR THE BUTTON" (it said
  "BUTTON · SPACE"; RB / R1 is look behind since 2026-12-02). Placed through `signSpot` like the warnings, 1.8 m off the centre line; not in
  `trailSigns` / `trailBends`; posts are hittable (`signCollide`) and plants keep clear
  (`signDistance`), both behind a cheap `z < tutorialReach` test. Drawn from the second row of
  the same atlas (never mirrored) on a panel `TUT_SCALE` 1.2 times the warning signs' (1.2 x
  1.68 m, 1.0 to 2.68 m up) so the lettering reads; title in an 800-weight system sans,
  captions shrunk to fit. Legibility at 844 x 390 (software GL, Low): the title word reads from
  about 10 m, the caption lines only from about 5 to 6 m (as the chase camera passes). Keep
  captions to about 12 characters. `tests/signs.test.mjs` checks order, spots, posts and that
  BONK stands 8 to 16 m of trail before the real rock on the tread and the signs are over 28 m apart.
- **Look** ("make the trail signs look like hiking trail signs. Brown and white"): a US
  park-service panel, 1.0 x 1.4 m portrait (first 0.75 x 1.05, enlarged because brown is hard to see at 28 m), chocolate brown (`BROWN` #633f20) with a bold
  white (`WHITE` #f4f1e8) rounded border, a white rounded-square frame and a fat white arrow in
  it (hairpin: U-turn arrow plus three white chevrons in the lower panel instead of lettering).
  No yellow, no black. One atlas cell per kind (256 x 358 units at `SCALE` 2, the same aspect as
  the quad, so nothing stretches); left is the right drawn mirrored. Panel centre `CENTRE`
  2.0 m, top 2.7 m, post top 2.55 m. It glows a little (`emissive` 0.45). Seen at 844 x 390 (Low,
  software GL): about 12 x 17 px with the white glyph clear at 18 to 20 m; at 27 to 33 m it is a
  hazy 8 px brown rectangle and the arrow does not read. Brown on dark forest is less visible
  at a distance than the yellow diamond was (the haze takes it); the arrow reads from about 15 m.
  The friends riding ahead and low boughs can also hide it. `PANEL_W/H`, `CENTRE`, `BROWN` and
  `SIGN_OFFSET` are the knobs. (Docpass note, 2026-12-12: the panel sizes are now `land.js` `WARN_PANEL` and `TUT_PANEL` `{ w, h, centre }`; `BROWN` is in `signs.js`.)
- Cost (draw calls, triangles, microseconds; software GL): `docs/measurements.md`, "Warning signs and tutorial signs".
- **LONG BRIDGE** (2026-12-01): before each long bridge's deck, 30 m of trail before it (land.js `trailBridgeSigns`, `kind: 'bridge'`), painted in the LAST cell of the third row (`BRIDGE_COL` 6) so the slow areas' row can grow from the left: a trestle over water, LONG over BRIDGE, STAY ON THE DECK, THUMP THUMP THUMP. `docs/features/long-bridges.md`.
- **The panel is solid too** (2026-12-02; the owner: "And if the rider hits a sign and not just the
  sign post they should go down."). Before, only the post (a 0.06 m circle, `SIGN_POST_RADIUS`) was a
  collider; the board and the rider went through the panel. Now:
  - **One geometry.** `land.js` owns every number of a sign: `SIGN_POST` 0.09 (the drawn post's
    section), `SIGN_POST_TOP` 2.55, `SIGN_FACE_Z` 0.057 (the panel stands that far in front of the
    post's axis), and `signPanel(face)`: a warning sign (`sharp-*`, `hairpin-*`) is 1.0 x 1.4 m, 1.3
    to 2.7 m above the foot of its post; every other kind (tutorial, pump, steep, long steep, grand
    hill, trailhead, ford, boulders, split, bridge, skills) 1.2 x 1.68 m, 1.0 to 2.68 m up.
    `signs.js` draws the quad from `signPanel` and stands it with three's matrix from (foot, yaw);
    `signPanelHit(g, ...)` reads the same record and numbers: the plate is centred on the post,
    its width along (cos yaw, -sin yaw), facing (sin yaw, cos yaw), with no thickness.
    `tests/signpanel.test.mjs` composes three's own matrix for every sign and checks the collider
    against the drawn corners, edges and face normal.
  - **Where the panels are.** Every post stands `SIGN_OFFSET` 1.8 m off the centre line (a pump
    track's 2.1 m), and the panel faces back down the trail turned 0.2 rad toward the tread, so half
    of it reaches toward the tread: its inner edge is 1.21 m off the centre line (tutorial-sized) or
    1.31 m (warning signs), 1.51 m for a pump sign; the tread is 0.8 m either side. Measured over
    z 0 to 31200 on both courses (endless: 84 warning, 4 tutorial, 7 pump, 26 steep, 4 long steep,
    1 grand hill, 22 skills, 3 trailhead, 23 slow-area and 2 long bridge signs; Sidewinder-first
    much the same): **no sign stands on the line**; no panel is over the tread anywhere within
    25 m of trail of it (the test sweeps the whole tread with a rider's body). No pump circuit or
    spur passes within 4 m of a pump sign.
  - **Physics** (`physics.js` `_advance`, after the trunks): every collider with a `panel()` method
    (`Signs`, `Skills`) is asked about the rider's body: a circle of `BOARD_R` 0.2 at the board,
    spanning `BODY_LOW` 0.25 to `BODY_TOP` 1.85 m over the ground under it. A panel's lowest edge
    (1.0 or 1.3 m) is below head height, so on level ground nothing passes under one; the height
    test matters in the air and on a side slope, where the post's foot stands above or below the tread. The side of the plate is taken from where the board was a step
    before (railCollide's rule), so a centre that crosses the plate in one step is still pushed back
    the way it came. Faster than `CRASH_TREE` (3.2 m/s, 7.2 mph) into it is a fall, cause `'sign'`
    (as a post), the full-body ragdoll; slower it bounces (`onBump`). A glancing touch counts only its
    speed into the plate. A board after a fall (no rider) rolls under it. The fall is any other fall:
    `onCrash` (health by speed, `CAUSE_FACTOR.sign` 1.0), the calm camera, the crash comments
    (`chatter` crash event), a segment loses only time, the ambulance only on an empty meter.
    The ragdoll's joints meet the panel too, each at its own height (`ragdoll.js` asks `panel()` as well as `collide()`).
  - **Friends** (`buddy.js`): `signLane(s, side)` in `land.js` is how far off the centre line anyone
    may ride beside a sign, its panel's inner edge less `SIGN_LANE_CLEAR` 0.45 m. A friend's aim is
    held inside it from 6 m behind a sign to 16 m ahead, and a board drifting out toward a panel
    (aiming far ahead round a bend cuts toward its inside) is steered back in (`SIGN_DRIFT` 0.15,
    `SIGN_STEER` 3). A friend pulling over to wait by a sign stops on its near side, at the tread's
    edge, not out at WAIT_SIDE 2.4 m through it (forbidding a wait near a sign left a friend 176 m
    ahead on a mountain, whose hairpins all have signs: `tests/mountain.test.mjs`). `signLane` is cached by half metre of trail
    parameter (a few microseconds a call in Node; not measured on a phone). Found by the test: a friend pulling over to
    ponder a long steep rode 1.1 m off the line, straight into the LONG STEEP sign's panel.
  - **Trail traffic** (`passersby.js`): never solid, but `spotFree` now keeps a passer-by 0.35 m
    (`PANEL_CLEAR`) from any panel as well as 0.55 m from a post, and with a sign within 8 m every
    candidate lane is walked to its look-ahead point, the way across included (`laneSignClear`):
    before, an overtaking biker at 1.9 m rode straight through a post (the look-ahead points were
    both past it). The one exception left: squeezed between the player and a sign, never being on
    top of a rider (RIDER_SPACE) wins; the test allows that under 1% of the time.
  - Start at (`checkpoints.js`) and `respawn()` put the rider on the centre line, which no panel
    reaches. Not verifiable here: how it feels on the phone, and whether a hit near the edge looks
    right at speed (the screenshots were taken at 15 mph, software GL).

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: warning: "when there is a sharp corner add a trail sign so I know to slow down"; tutorial: "add signs at the start of the trail like that to intro the controls and then one by a rock to show how to bonk"; the look: "make the trail signs look like hiking trail signs. Brown and white"; solid panels: "And if the rider hits a sign and not just the sign post they should go down."
- **Tried and changed**: the tutorial signs were 6.5 m apart at first, then "have the signs be much further apart" and "spread out some more"; the first warning signs were yellow diamonds, replaced by brown and white park panels, enlarged from 0.75 x 1.05 m to 1.0 x 1.4 m because brown is hard to see at 28 m (measured).
- **`SIGN_RADIUS` 16.5 m follows the physics constants; a sign spot slides, never dropped** (the rules in CLAUDE.md); 16.5 m because a bend the tyre cannot hold at pushback speed (22 mph) on 6 m/s^2 of grip (`A_LAT_TRAIL`) is tighter than a 16.1 m circle ("A sharp bend" in this doc).

## Rules that must not break (moved from CLAUDE.md)

Must not break: `SIGN_RADIUS` 16.5 m follows the physics constants (the test holds it); left and right are tested by riding, not reasoned; a sign spot slides, it is never dropped; post and panel are one geometry in `land.js` for mesh, boards and bodies (friends and traffic keep clear: `signLane`).

Moved from CLAUDE.md 2026-12-03, full text: Must not break: `SIGN_RADIUS` 16.5 m follows the physics constants; left and right are tested by riding; a sign spot slides, never dropped; post and panel are one geometry in `land.js` for mesh, boards and bodies (friends and traffic keep clear: `signLane`).

Must not break: `SIGN_RADIUS` 16.5 m follows the physics constants; left and right tested by riding; a sign spot slides, never dropped; post and panel are one geometry in `land.js` (`signLane`).

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Warning signs and tutorial signs":

```text
("when there is a sharp corner add a trail sign so I know to slow down"; tutorial: "add signs at the start of the trail like that to intro the controls and then one by a rock to show how to bonk", "have the signs be much further apart", then "spread out some more"; look: "make the trail signs look like hiking trail signs. Brown and white"; then "And if the rider hits a sign and not just the sign post they should go down.") `land.js` `trailBends` / `trailSigns` / `tutorialSigns` / `signCollide` / `signPanel`, `world/signs.js`; `tests/signs.test.mjs`, `tests/signpanel.test.mjs`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Warning signs and tutorial signs
("when there is a sharp corner add a trail sign so I know to slow down"; tutorial: "add signs at the start of the trail like that to intro the controls and then one by a rock to show how to bonk", "have the signs be much further apart", then "spread out some more"; look: "make the trail signs look like hiking trail signs. Brown and white"; then "And if the rider hits a sign and not just the sign post they should go down.") `land.js` `trailSigns`, `world/signs.js`; `signs.test`, `signpanel.test`.
Details: `signs.md`.
