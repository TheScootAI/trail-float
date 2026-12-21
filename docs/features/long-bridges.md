# Long bridges

The owner (2026-12-01), of the plank thump on the river bridges (`Sound._planks`, which they had asked
to be made louder twice): "is there a really long bridge to go over?  Because that sound is so satisfying!!!!"

Code: `src/world/land.js` ("Long bridges": `LB_FIRST`, `LB_EVERY`, `longRiver`, `lbTrail`, the river
branch of `makePlace`, `waterAt`, `bridgeOf`, `trailLongBridges`, `longDeckNear`, `trailBridgeSigns`),
`src/world/structures.js` (`buildBridge`: the trestle and rails), `src/world/water.js` (one sheet per
long river), `src/world/signs.js` (the LONG BRIDGE sign), `src/rider/buddy.js` (`deckHold`),
`src/checkpoints.js` (Start at "Long bridge"), `tools/where.mjs` (`longbridge`, `bridgesign`);
`tests/longbridge.test.mjs`.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "is there a really long bridge to go over?  Because that sound is so satisfying!!!!" (the plank sound); then "oh I can just go off the side of bridges.  THe railings do nothing." (solid rails, one geometry).
- **Why the deck never steps** (`onDeck`): the riding surface must never step along the trail (`docs/rules.md`).

## What it is

Every `LB_EVERY` (24) place slots from `LB_FIRST` (36) the river is a broad one, `2 * w` across where the
trail meets it (w 80 to 108 m), and the trail crosses it on a timber trestle: a plank deck 2.5 m wide
(`BRIDGE_HALF_WIDTH`, as every bridge), stringers and kerbs, a pair of posts every 4 m down into the
bed with a cap beam and a tie across under the deck, and a hand rail along each side (a top rail and a
mid rail, a short post in each bay). The water lies `LB_DROP` 1.6 m under the deck. The trail over it
keeps only the wander's long sweeps (`lbTrail`: the short wiggles are ironed out as on a mountain's line,
eased back over `LB_EASE` 60 m), so the deck swings in long S-curves, never tighter than about 38 m.

| z (place s0) | deck, trail parameter | trail length | over |
| --- | --- | --- | --- |
| 18720 | 18613 to 18827 | 240 m | a river 206 m wide, the trail swinging 49 m across it |
| 31200 | 31107 to 31293 | 199 m | a river 180 m wide |
| 43680, 56160, 68640 ... | | 167 to 300 m | (every 12.5 km of z) |

`node tools/where.mjs longbridge --to 80000` lists them (from the place records: no ground sampled);
`node tools/where.mjs bridge` has the exact deck ends.

Why not earlier: every river before slot 36 has a short steep drop (the owner: "Leave the ones you have
though"), a brush run or a rut section within 200 m of it, and a long bridge's zone pushes those away
(it took the rut section at 9.5 km and moved the brush run before it 3 km on, which broke the ruts' count
and the brush tests; at slots 12, 24, 30, 42, 48 and 54 it took a short steep drop). At 36 and 60 nothing
moved but a skills feature by 2 m and two brush runs by 6 and 28 m. The checkpoint (Start at: Long bridge)
is how to get there quickly.

## How it is built: a river place with other numbers

A long bridge is a `river` place (`makePlace`) with `p.long`, no jitter (`s0 = k * PLACE_PERIOD`), a wide
level run (`flat = [w + LB_BANK, LB_RAMP]`: 16 m of level tread beyond the water, then 90 m back to the lie
of the land), its level the mean of the land at the two ends of the ramps, and `p.xr`, how far the trail
strays across the river from `x0` while over it. Everything that keeps clear of a place's level tread
(`ordinary`, steep drops, long steeps, rut sections, skills, brush runs, slow areas, berms, obstacles,
drops) reads `p.flat`, so they keep clear of it with no code of their own. Its reach stays inside the slot
(`w + amp + WATER_REACH` at most 202 m, `flat[0] + flat[1]` at most 214 m, both under 260).

`waterAt`: the river is its full width out to `p.xr + LB_WIDE` from `x0` and narrows to an ordinary river's
`LB_NARROW` 6 m over the next `LB_TAPER` 200 m; its level is held flat out to `p.xr + 30` (an ordinary
river's follows the land from 30 m off its crossing). `bridgeOf` finds the deck as for any river, scanning
`p.half + 20` either side (about 120 ms once per long bridge, against 55 ms for a short one; it runs when
something first asks for the bridge, about 1 km before it). `surfaceHeight` and `onDeck` are unchanged:
the deck is the tread's own height, eased into the ground over `BRIDGE_RAMP` at each end.

## The water

A river 200 m wide in 32 m cells (`water.js`) would be 100 and more meshes in view. Instead the block of
whole cells about the broad water (`sheetRect`: the river's width in z, `p.xr + LB_WIDE + LB_TAPER` either
side of `x0`) is ONE mesh at 2 m (`SHEET_STEP`): about 20 x 8 cells, 34k to 42k triangles, one draw,
built in about 13 ms when the first of its cells comes into range and dropped when all are out of range.
Beyond the block the river is narrow and in ordinary cells.

## The sound

Nothing in `audio.js` changed: `_planks` plays a thump per `PLANK_PITCH` 0.42 m while `onDeck`, which is
true along the whole deck (tested every 0.5 m at 0, ±0.6 and ±1.1 m). At 5 m/s that is 12 a second, at
13 m/s 31 a second, for 20 to 45 s; at most 3 a frame, so it never bursts. Each thump is five short-lived
nodes (a noise source, its filter and gain, an oscillator and its gain), so the bridge costs nothing that stays. Not heard here (no audio in the container): whether 30 to
40 s of it is still "satisfying" or wants thinning is the owner's call.

## Friends, traffic, animals

- Friends ride it single file down the middle (`deckHold` in `buddy.js`, from 20 m before the deck to 8 m
  after: the side offset clamped to `BRUSH_LANE` like a brush run), and nobody passes on it: a friend just
  ahead of a quicker player keeps ahead, one behind stays behind. Before this, a friend shoved aside by
  `separate` as the player passed went over the edge (cause `landing`, then `water`). They never pull over
  on it (`dryAhead`), and going back to a player who fell in they ride back along the deck.
- Trail traffic never starts an encounter whose way crosses a bridge (`passersby.js` `PATH_CHECK`), so
  nobody is met on the deck; tested riding the first one with the director busy.
- Animals: `fauna.js` `blocked` refuses water, so none stands on the deck or beside it over the river.

## The sign

LONG BRIDGE (`kind: 'bridge'`), `LB_SIGN_LEAD` 30 m of trail before the deck on dry ground, on a side of its
own seed, its post solid (`signCollide`, `signDistance`). Painted in the LAST cell of the atlas's third row
(`BRIDGE_COL` 6, so the slow areas' row can grow from the left): a trestle over wavy water, LONG over BRIDGE,
then STAY ON THE DECK and THUMP THUMP THUMP.

## Riding

Nothing forces a speed: ride it at anything. The hand rails are solid (below), so there is no getting off
the side: you scrape along a rail or go down on the planks. The autopilot crosses at 5 and 12 m/s within
0.85 m of the centre line and never touches a rail.

## Solid rails (2026-12-01)

The owner: "oh I can just go off the side of bridges.  THe railings do nothing." Until then the rails were
only drawn, and steering off the side was the river (cause `water`; the tests held that).

**One geometry.** `land.js` owns it: `RAIL_D` (1.31 m, `BRIDGE_HALF_WIDTH` + 0.06) from the centre line to
each rail's line, `RAIL_POST` 0.08 (half a post), `RAIL_TOP` 1.07 m over the deck, and `bridgeRails(br)`, the
span: the deck proper, `sA` to `sB`, exactly where `onDeck` is true. `structures.js` draws the posts, the
top and mid rails on those lines over that span (the planks still run 0.4 m further at each end), and
`railCollide(x, z, radius, out, px, pz)` is what a board and a body run into: the posts' inner faces at
1.23 m form a wall along each side (a board's footprint, 0.2 m, keeps its centre within 1.03 m of the
centre line, still on the planks, which are 1.25 either side), and the span's ends are posts (circles). The ramps at both ends stay
open: a board rides on from the trail as before, diagonally too (tested at both ends from either edge of
the tread). Which side of a rail a board is on comes from where it was the step before, so it cannot
tunnel through, and one beside the bridgehead meets the rail's outside. The ragdoll has no last
position: anything within `RAIL_BAND` 1.2 m outside a rail's line counts as come from the deck. The
rail is a wall at any height (`UP_MAX` gives about 1.35 m of air over level ground at the very most,
and the planks sit 1.6 m over the water): nobody jumps it.

**A board meeting a rail** (`physics.js` `_railMove`, every board's own, as the boulders are, so a
`BoardSim([])` in a test has them): the closing speed across the rail decides.

- Under `RAIL_CRASH` (= `CRASH_TREE`, 3.2 m/s, about 7 mph straight in): a scrape. The part of the speed
  across the rail is gone, `RAIL_SCRUB` 0.35 of what is left goes per unit of the angle's sine, the nose
  is turned along the rail and `RAIL_TURN` 0.04 rad off it, and a knock's wobble of `RAIL_WOB` 0.45 per
  m/s (at most 1.5) rocks the board. `onBump(vn, 'rail')` above 1 m/s (a knock on the controller).
  Drifting into it at a shallow angle (steer 0.02 to 0.3) grinds along it with closing speeds of 0.15 to
  0.4 m/s: tested at 5, 9 and 12 m/s, no fall, never under 60% of the speed.
- Over it: a fall, cause `'rail'` ("Into the rail"; health as a tree, `CAUSE_FACTOR.rail` 1.0, judged at
  the speed it hit at: `crash(cause, v)` now takes the speed, because the board's own has been turned
  along the rail first). The board and the body's launch go on ALONG the deck at the part of the speed
  that was along the rail, the body pitched toward the deck (`rider.js`, `sim.railSide`), and the ragdoll
  runs into the rails too, so the rider goes down on the planks, never over. Square at 12 m/s: tested,
  every joint ends between the rails on the planks.
- Full lock from the centre line: the closing speed it can build in the 1 m of room is about
  sqrt(2 * A_LAT_TRAIL * 1 m), 3.3 to 3.6 m/s at any speed, right at `RAIL_CRASH`. So it is a fall or a
  hard scrape depending on which way the deck is bending (on the first bridge: a fall both ways at 5 m/s,
  one way at 9 and 12 m/s; the other way grinds down to about 5 m/s). The tests hold only that it ends on
  the deck, never in the river.

**The ragdoll lies on the deck.** `ragdoll.js` floored every joint at the ground, which under a bridge is
the river bed: a fall on any bridge's planks (short ones too) sank the body through them. It now floors
at `deckHeight(x, z)` on a deck proper (`land.js`, the deck part of `surfaceHeight`).

**Friends** never touch a rail (tested, `sim.railHits`): single file down the middle as before; turning
round on the deck to come back to a fallen player they slow to `V_DECK_TURN` 0.7 m/s (`buddy.js`), or the
turn (about 1 m across at walking pace) reached a rail. **Riding switch** is the same (tested both ways).
A **short river bridge** has kerbs and low posts but no rails: off its side is still the river.

Not checked here (no GPU, no phone): how a scrape looks and feels at speed, and whether 3.2 m/s is the
right line between a scrape and a fall.

## Measured (High, 844 x 390, chase camera; `renderer.info` after `info.reset()`)

See `docs/measurements.md` ("Long bridges").

## Summary moved from CLAUDE.md (2026-12-01, verbatim)

A broad river every 24 slots from slot 36 (z 18720, 31200, ...), crossed on a railed timber trestle, 199 to 240 m of trail of plank thumps.

## CLAUDE.md's rule line before 2026-12-02 (kept verbatim; tightened there to make room)

Must not break: a river place with a wide `flat` (everything keeps clear by reading it), its reach inside the slot; the deck never steps, `onDeck` end to end; friends single file and nobody passes on it (side by side, `separate` pushed one off); an earlier river would move a short steep drop; solid rails: one geometry (`railCollide`) for mesh, boards and bodies, deck proper only.

## Rules that must not break (moved from CLAUDE.md)

Must not break: a river place with a wide `flat` (all keep clear by reading it), reach inside the slot; the deck never steps (`onDeck` end to end); friends single file, nobody passes on it; an earlier river would move a short steep drop; rails are one geometry (`railCollide`) for mesh, boards and bodies, deck proper only.

Moved from CLAUDE.md 2026-12-03, full text: Must not break: a river place with a wide `flat`, reach inside the slot; the deck never steps (`onDeck`); friends single file, nobody passes on it; rails are one geometry (`railCollide`), deck proper only; more in the write-up.


Moved from CLAUDE.md 2026-12-03, full text: Must not break: a river place with a wide `flat`; the deck never steps (`onDeck`); friends single file, nobody passes; rails are one geometry (`railCollide`).

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Long bridges":

```text
(the owner: "is there a really long bridge to go over?  Because that sound is so satisfying!!!!"; then "oh I can just go off the side of bridges.  THe railings do nothing.") `land.js` "Long bridges", `structures.js`, `water.js` (one sheet), `buddy.js` `deckHold`; `tests/longbridge.test.mjs`.
Details: `docs/features/long-bridges.md`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Long bridges
(the owner: "is there a really long bridge to go over?  Because that sound is so satisfying!!!!"; then "oh I can just go off the side of bridges.  THe railings do nothing.") `land.js` "Long bridges", `structures.js`, `buddy.js` `deckHold`; `longbridge.test`.
Details: `long-bridges.md`.
