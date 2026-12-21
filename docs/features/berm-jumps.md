# Berm jumps

The full write-up (its "Features" entry in CLAUDE.md keeps the owner's words and the rules that must not break). Paths are from the repository root.

The owner (2026-12-01): "There should be some spots where there is a boulder at the end of a berm that you can ride off of and get air"; then "you can make some work in the reverse.  I assume at some point i will turn around and run it in reverse."

Code: `src/world/bermjumps.js` (where, the shape, the plain tread beside it), `src/world/land.js` (`groundHeight` adds the shape, `ordinary`'s gates read `jumpHold`, `dirtDistance`, `treadFree`), `src/world/groundcover.js` (the boulder's scan), `src/world/skillplan.js` and `src/world/passersby.js` (keep off), `src/checkpoints.js` (Start at "Berm jump"), `tools/where.mjs bermjump`. Tests: `tests/bermjump.test.mjs`, with `tests/bermjump-ride.mjs` (rides one at any speed, nose first or switch, either way along it).

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "There should be some spots where there is a boulder at the end of a berm that you can ride off of and get air" then "you can make some work in the reverse.  I assume at some point i will turn around and run it in reverse."
- **Why on the outside of the bend, off the tread**: it is a spot you choose (ride the berm's line out of the corner), never something a rider on the tread meets by surprise (`JUMP_IN` 0.9 m keeps it off the 0.8 m tread).
- **One jump per berm at most**: reason not recorded.

## What it is

At the end of some berms, on the **outside** of the bend where the wall dies away, a line of packed
dirt runs on out of the wall, up a ramp and onto a big mossy boulder, and falls away beyond it. A
rider who carves the wall and holds its line out of the corner (1.7 to 2.1 m off the centre line)
rides straight up it and is thrown; a rider on the tread never touches it (nothing of it is within
`JUMP_IN` 0.9 m of the centre line, and the tread is 0.8 m either side). It is a spot you choose
to ride off.

- **Which end.** Most face the way the trail runs (at the berm's exit). About a third face the
  other way (at its entry): for a rider coming back through the corner turned round, or riding
  switch. Each berm's seed picks an end (`JUMP_REVERSE` 1/3 the entry); if that end has no room the
  other is tried; a berm has one jump at most.
- **How many.** Every berm with room for one gets one. In z 0 to 31200 (43.4 km of trail; measured
  2026-12-01 with `node tools/where.mjs bermjump`, after the long splits): **29** of the 150 berms
  (one in five; pump tracks' and Sidewinders' berms never have one, so about one in three of the
  rest), **18 at the exit and 11 at the entry**, 19 to 3648 m of trail parameter apart (mean 1091).
  The first: s 456 (entry), 562 (entry), 698 (exit), 3409, 3961, 4972 (entry), 5467, 6028, 8013,
  8045 (entry), ... (Before the long splits came in: 31, 20 and 11; the ride table below was re-measured on the 29 and is the same within a few centimetres.)
- **Size.** `JUMP_H` 0.7 to 0.95 m above the tread (seeded), the ramp `H (u / L)^1.6` over
  `L = 1.6 H / LIP_SLOPE` (4.1 to 5.6 m of trail), so every lip leaves at `LIP_SLOPE` 0.27 (15
  degrees); the far side falls over `JUMP_BACK` 3.2 m (a smoothstep, 0.33 to 0.45 at its steepest)
  so riding into it the wrong way is a roller, not a wall. Across: full height 0.5 m either side of
  its middle (`JUMP_C` 2.1 m out), easing to nothing over 0.7 m more (`JUMP_TOP`, `JUMP_EASE`).
- **The ground under it.** `jumpGround(s, d)` returns the rise and three weights that fade in and
  out over 6 m of trail at the zone's ends: the tread's level bench is widened on that side out
  past the jump (`bench`), the shoulder's roughness is swept off beyond `JUMP_IN` (`flat`), and the
  line from 10 m before the ramp to `JUMP_LAND` 16 m past the lip is packed dirt (`dirt`: `out.q`
  0.5 and `out.b` as a roller's side, so the physics rides it as tread and the terrain shader paints
  it). So every jump rides the same whatever the hillside does, and the landing is smooth dirt.
- **The tread beside it is plain.** `jumpHold(s)` is 1 over a jump's zone and its fades, easing to 0
  over 12 m beyond; land.js multiplies the roller and kicker gates by 1 less it, and a ledge
  whose lip is in it is not built. So no rollers, kickers or ledges beside a jump (the bench under
  it is the tread's height, and those would be on it too). The tread's rocks and roots stay: they
  never reach the jump's line (the test holds every one 0.5 m short of the ramp's top).
- **The boulder** (`groundcover.js`): one of the three chunky rock scans (rock_a, rock_c, rock_b),
  `BOULDER_L` 3.6 m along, `BOULDER_W` 2.6 m across, its middle `BOULDER_AT` 1 m past the lip, its
  crown `BOULDER_UP` 8 cm over the lip and `BOULDER_SINK` 1 m of it below the tread. Its front is
  buried in the dirt ramp; its back is the far side's fall. Ridden over, so not solid. One more
  instance in the rock layer: no new mesh, no new draw call.

## Where (the picker)

`chunkAt(c)`: for every berm whose apex is in a 256 m chunk (`trailBerms`), `jumpFor` tries its
preferred end, then the other. The ramp's foot is where that end's wall has died down to
`FOOT_WALL` 0.3 m (so the dirt runs on out of the wall), the lip L metres of trail beyond. Refused:

- before `JUMP_START` (400);
- anywhere in a place, a zone or a Sidewinder (`treadFree`: `ordinaryOwn` 1, no brush run, no slow
  area) from 6 m before the dirt to 6 m after the landing;
- where the trail bends tighter than 40 m under the ramp or the landing (the rider flies straight);
- with a wall on its own side from the lip to `WALL_CLEAR` 45 m past the landing (so two jumps on
  one side never overlap, whichever is asked for first; a wall across the tread does not matter);
- within 50 m before a bend tighter than 17 m (a warning sign stands 22.5 to 45 m before a bend of
  16.5 m and tighter, 1.8 m out: right where an entry jump would be);
- where the landing climbs more than 5% (`landLie`);
- where the shoulder is another leg's (the nearest point is not this one), in water's reach (8 m) or
  a cabin's yard (16 m).

**The picker never samples the ground or the trail profile** (both read it back), nor calls a sign,
a bridge, a landmark, a skills feature or anybody's spot: berm tables, curvature, `landLie`,
`treadFree`, water and cabins only. `chunkAt` throws if anything asks for a jump while a chunk is
being laid out. The others keep off by reading the jumps: `skillplan.js` (no timber within 8 m of the
ramp and boulder; a skills sign slides off the line, `makeSign`), `passersby.js` (no post within 30 m, nobody steps onto the
dirt line), `fauna.js` `blocked` and `forest.js` / `groundcover.js` through `dirtDistance` (0 on
the dirt line: no trees, grass, props or animals).

What moved (z 0 to 31200, after the long splits): three skills features fewer (a drop, a seesaw and
a log stood beside a ramp; 22 since the long bridges, kinds 6 / 4 / 5 / 4 / 3; a skills sign whose own side is a jump's line stands across the tread; `tests/skills.test.mjs` takes 19 and more and
a longest stretch without one under 4.9 km), rocks and roots 416 to 431 (measured before the splits) (kicker ramps removed beside the
jumps left room for more), the warning signs, berms, steeps, ruts, brush runs, slow areas and
landmark sites unchanged (two power lines' recorded heights moved a few decimetres: the kickers
under their crossings went).

## How it rides (tests/bermjump.test.mjs, every jump)

Held at speed on the line to the ramp's foot, then hands off (lean 0), forward and switch (switch is
the same flight to the centimetre):

| Speed | Air | Up (over the ground under the board) | Lands on | Impact | Crashes |
| --- | --- | --- | --- | --- | --- |
| 6 m/s (13 mph) | 0.51 to 0.58 s | 0.29 to 0.55 m | 2.5 to 3.3 m | 2.9 to 4.4 m/s | 0 of 29 |
| 10 m/s (22 mph) | 0.63 to 0.74 s | 0.88 to 1.19 m | 5.6 to 6.7 m | 4.3 to 4.9 m/s | 0 |
| 14 m/s (31 mph) | 0.81 to 0.90 s | 1.23 to 1.51 m | 9.2 to 10.8 m | 4.8 to 5.5 m/s | 0 |
| 18 m/s (40 mph) | 0.40 to 1.13 s | 0.47 to 2.00 m | 6.5 to 17 m | 3.3 to 6.3 m/s | 4 of 29 hands off, 0 pulling back |

(18 m/s is past any nosedive: only a runaway down a hill gets there.) Carving the wall from the
apex and holding the line out of it at 8, 10 and 12 m/s: up 0.64 to 0.93, 0.88 to 1.20 and 1.02
to 1.34 m, no crash (at 6 m/s from the apex 0.26 to 0.58 m: a small hop). A held preload let go at
the lip goes 0.15 m and more higher; it lands hard, and hands off 7 of 31 crash at 10 m/s (none at
8); pulling the stick back for the landing (`LAND_PULL`) lands every one. Ridden into the wrong way
(up its far side) at 6 to 14 m/s, forward and switch: no crash. On the centre line past it, either
way, at 5 and 8 m/s: no air, and the ride height is the same to the micrometre as with no jump built
(`jumpShapes.on = false`). The friends (two Buddies with the autopilot at 8 m/s past every exit
jump) never ride up its ramp and never fall there.

## Cost

`jumpGround` is about 0.7 microseconds a sample in Node (a bucket lookup; nothing for samples more
than 11.4 m from the centre line). High preset, software GL, chase camera at the jump at s 698:
205 draw calls and 2.57M triangles in the air against 210 / 2.58M on the plain tread beside it (no
new meshes: one more instance in the rock layer, 1000 to 1400 triangles).

## Not checked

How it feels on a phone, frame rate, the landing's sound: no GPU here. The boulder is seen from the
side and from the chase camera; from the ramp's foot the crest hides it, as a kicker's lip would.
Friends do not use the jumps (decision: they ride the tread). No sign marks a jump.

## Summary moved from CLAUDE.md (2026-12-01, verbatim)

A ramp onto a boulder outside a berm's end, 0.7-0.95 m up; 29 in z 0-31200, 11 facing back (27 since the flow section at 522 took the berms at 582 and 674: `flow-section.md`).

## Rules that must not break (moved from CLAUDE.md)

Must not break: the picker reads records only (berm tables, curvature, `landLie`); nothing within `JUMP_IN` 0.9 m of the centre line; never a step either way; check every jump.

Must not break (moved from CLAUDE.md): the picker reads records only; nothing within `JUMP_IN` 0.9 m of the centre line; never a step either way.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Berm jumps":

```text
(the owner: "There should be some spots where there is a boulder at the end of a berm that you can ride off of and get air"; then "you can make some work in the reverse.  I assume at some point i will turn around and run it in reverse.") `world/bermjumps.js`, `land.js`, `groundcover.js`; `tests/bermjump.test.mjs`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Berm jumps
(the owner: "There should be some spots where there is a boulder at the end of a berm that you can ride off of and get air"; then "you can make some work in the reverse.  I assume at some point i will turn around and run it in reverse.") `world/bermjumps.js`, `land.js`, `groundcover.js`; `bermjump.test`.
Details: `berm-jumps.md`.
