# Segment timing

The owner (2026-12-01): "Lets add in some timing of segments.  Different parts of the ride and how quickly do i make it through those segments.  Remember the best times etc."

Code: `src/segments.js` (pure: no three.js, no DOM), `src/times.js` (the Times screen), `hud.js` `segment()`,
`main.js` (`stepSegments` in `tick()`, `openTimes` / `closeTimes`, `__tf.segments`), `land.js` `slotType(k)`,
`padnav.js` screen `'times'`, `index.html` (`#seg`, `#timesBtn`, `#times`); `tests/segments.test.mjs`.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "Lets add in some timing of segments.  Different parts of the ride and how quickly do i make it through those segments.  Remember the best times etc." (and remember the best times).
- **Game time, the player only; a fall only costs time**: the rules (CLAUDE.md, this doc); the reason for game time over the wall clock is not recorded.
- **Where the timer sits**: top left, after the owner moved the speed to the top centre (CLAUDE.md).

## The segments

A segment is the trail between two trail parameters a < b (world z, as everywhere in `land.js`): it is
timed from the moment the player's trail parameter (`nearestTrail(sim.x, sim.z).s`) crosses a going
forward to the moment it crosses b. Lengths are metres of trail (`segLength`: `trailLength` in 40 m
pieces), never b - a. Two kinds:

- **Place slots**: every slot k >= 1, z from (k - 1/2) to (k + 1/2) x `PLACE_PERIOD` (520 m of map; 578
  to 1124 m of trail, a mountain the most). Named by type and ordinal from `slotType(k)` (the rotation
  alone, no place built): Meadow, Mountain, Stream, Lake, Cabin, River, Great lake, so "Mountain 2" is
  the second mountain from the trailhead. Key `slot@k`. A Sidewinder's two slots are not slot segments:
  the Sidewinder segment stands for them. Slot 0 (the trailhead) is not timed (every ride starts in it).
- **Features**, from the pickers, with the span each record gives (`FEATURES` in `segments.js`):

| Kind | Picker | Span | Length (z 0 to 31200) | Count |
| --- | --- | --- | --- | --- |
| Long steep | `trailLongSteeps` | its footprint `a..b` (run-up, face, run-out) | 159 to 186 m | 4 |
| Grand hill | `trailGrandHills` | its zone `a..b` | about 322 m | 1 (the second at z 31686) |
| Ruts | `trailRutSections` | its zone `a..b` | 34 to 60 m | 13 |
| Flow section | `trailFlows` | its zone `a..b` | 266 m | 1 (the second at z 44106) |
| Boulders | `trailBoulders` | its garden `a..b` | 81 to 126 m | 6 |
| Trail split | `trailSplits` | its split `a..b` | 200 to 253 m | 10 |
| Long bridge | `trailLongBridges` | about the deck, `a..b` | 198 to 238 m | 2 |
| Sidewinder | `trailPlaces` (type sidewinder) | its `top` to its `bottom` | about 1403 to 1424 m | 3 |
| Burnt forest | `trailBurns` | whole, `a..b` | 400 m | 5 |
| Vista | `trailVistas` (vistaplan.js) | the lookout `s` to the mountain's `foot` | 475 to 547 m | 3 |

  Features are named by the kilometre of map (z) they start at: "Ruts · km 5.4", "Trail split · km 8.1";
  a Sidewinder by its slot's ordinal ("Sidewinder 1"). Key `<kind>@<round(a)>`. Ordinals for features
  ("Ruts 5", as Start at counts them) would need every picker run from z 0, which costs seconds cold
  (measured up to 450 ms per 2 km of long steeps or boulders), so they were left out.
- The Sidewinder runs from its **top**, not its head: the Sidewinder ride starts at the head, and its
  first run must count.
- On the Sidewinder ride (`?course=sidewinder`) every key starts `sw/` (the world is laid out differently).
- On an editor section (`?section=`) runs are timed but no record is kept or saved (`getSection()` in `_finish`): the trail under the segments is not the trail's own.
- Steep drops, berms, pump tracks, fords, brush runs and skills features are not segments: a few metres
  each, or no clean end (a pump track's circuit is lapped), or covered by a slot already.

Slots never overlap one another, nor do two features of a kind; a feature lies inside a slot (or across
two), and both are timed at once. The HUD shows the shorter running one (the feature).

## The timer (`SegmentTimer`)

- Stepped in `tick()` only while `state === 'riding'`, with the game's dt, so the pause screen, the title
  screen, the Workshop, the Times screen and the Ride over screen never count (and `__tf.run` advances
  it). Start and finish are interpolated within the step. The player only (`riders[0]`), never a friend.
- **A fall is part of the time.** `respawn()` after a fall calls `respawned(s)`: the runs go on, even when
  `sim.respawn()` puts the board `SLOW_BACK` before a boulder garden (behind the start line).
- **Void** (no record, no toast): a ride that begins inside a segment does not time it (`reset(s)` on Ride
  from the title screen, Start at, Ride again: only a start line crossed afterwards starts a run); riding
  more than `BACK_OFF` 3 m back behind the start line (turned round, or riding switch back); the trail
  parameter jumping more than the board's own travel plus `JUMP` 10 m in one step (a teleport, or
  dropping between a mountain's legs); a run in which the board travelled less than `CUT_SHARE` 0.85 of
  the segment's trail length minus 10 m (cut across); the ambulance (`voidAll()` while `ambulance.holds`);
  R (reset) pressed while on the board, not after a fall (`voidAll()`).
- `?auto` rides are timed like any other (it is a debug mode).
- Cost: the pickers are asked about 100 m buckets of start lines (cached, 48 kept), at most 500 m ahead of
  the player (a Sidewinder place; 100 to 200 m for the rest), where the world has already built them.
  Measured headless (`tests/segments.test.mjs` prints it; a physics-only ride from z 7900 to 9960): no
  picker call over 3 ms; a whole step at most 13 ms, usually well under 1 ms. Not measured on a phone.

## Records

localStorage `tf-segment-bests`: `{ "v": 1, "segs": { "<key>": { "label", "kind", "s", "len", "best", "last", "runs" } } }`
(seconds to the millisecond, metres). Read once at boot; an unreadable value, a missing localStorage or a
throwing one leaves the records empty for the visit (nothing breaks). A record whose stored `len` differs
from the segment's length now by more than 2% (the world changed under it) starts its best again on the
next finish. There is no reset control (none was asked for); clearing site data resets them.

## On screen

- **HUD** (`#seg.segbox`, `hud.segment`): the owner (2026-12-01): "get rid of that control thing at the top for left and right and put the timer up in there with a bigger font for the time and then in smaller text the section under it with the best time to beat as well."
  So the old lean bar (`.lean` / `#leanDot`, the left / right steer dot) is gone and the timer took its place, top centre, and then (owner, 2026-12-03: "move the timer to where the speed is now", the speed going top centre) moved to the top left, first in the `.tl` stack with the stats under it: the time big (`#segTime`, 26 px), and under it in 11 px (10 px under 480 px wide) the name and the best to beat
  ("Trail split · km 5.1  ·  best 0:31.4"; no best yet, the name alone). The name is `#segName` and shrinks with an ellipsis on a narrow screen (its box is `50vw - 110px` wide, clear of the centred speed digits);
  `#segBest` never does. Hidden when nothing is running, it keeps its 42 px (`visibility`) so the stats under it never jump. `#warn` and `#air` stand below the centred speed (`#warn` `--spd * 0.9 + 26px`, `#air` `+ 70px`; held upright 120 px / 164 px, under the left stack).
- **Toasts** (`finishText`): a feature always: "Ruts · km 5.4  0:04.3" the first time, "Ruts · km 5.4  0:04.3
  (best 0:04.1)", or "New best Ruts · km 5.4  0:03.9". A place slot (a minute or so of riding, all the time)
  only for a new best that beat an earlier one. A first time anywhere is never "New best" (as TOP's toast).
  2.6 s; if a spoken line's subtitle holds it back it retries for 4 s of game time, then drops it.
- **Times screen** (`#times`, `times.js`; the same panel is the Controls screen, `menu.md`): the **Times** button is the fourth tile of the Ride step's summary
  ("12 bests"), so it is there on the title screen and when paused. A panel over the menu: segment, best,
  last for every record, this course's first, in order along the trail; the list scrolls inside the panel.
  Back, Esc, P, Enter, B or Start close it. By controller: the ring sits on Back, the D-pad scrolls the list
  (padnav screen `'times'`, hints "D-pad Scroll · B Back"). The title screen still fits 390 x 664, 844 x 390
  and 874 x 292 with no scrolling (checked headless).

## Hooks

`__tf.segments`: `.timer` (the SegmentTimer: `.records`, `.runs`, `.current()`, `.table()`), `.current`,
`.open()`, `.close()`.

## Tests

`tests/segments.test.mjs`: the segments over z 0 to 12000 (keys unique, in order, slots exactly 520 m and
contiguous, features of a kind never overlapping, stable names such as `slot@2` "Mountain 1" and
`ruts@5371` "Ruts · km 5.4"; `slotType` equals `placeAt(k).type` for slots 1 to 59); the Sidewinder from
top to bottom, its length the record's; each kind's first Start at checkpoint is before its start line;
the timer (start and stop on the lines, the inner run shown, game time only); every void rule, and a fall
and respawn that only costs time; bests, toasts' wording, the storage round trip, a changed length, bad
or throwing storage; a straight-z cut across a mountain slot is void; the autopilot from the first split's
checkpoint through the split and the ruts after it (both recorded), and a fall in a boulder garden whose
run is still recorded.

Not verified here: frame rate on a phone, touch and gamepad in the Times screen (no GPU, no touch, no pad).

## Moved from CLAUDE.md (2026-12-03, verbatim)

Each place slot ("Mountain 2"), long steep, grand hill, ruts, boulder garden, split, long bridge and Sidewinder (top to bottom); the running one under TOP, a toast at its end (a slot's only for a new best); bests in `tf-segment-bests`; Times on the Ride step.


Moved from CLAUDE.md 2026-12-03, full text: Must not break: game time, the player only; pickers asked only just ahead (cold, 0.5 s); void if the ride began or was reset inside, back over the start, a jump or cut, the ambulance; a fall only costs time (`respawned`).

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Segment timing":

```text
(the owner: "Lets add in some timing of segments.  Different parts of the ride and how quickly do i make it through those segments.  Remember the best times etc.") `src/segments.js`, `src/times.js`; `tests/segments.test.mjs`.
```

## Must not break (moved from CLAUDE.md, 2026-12-10, verbatim)

Must not break: game time, the player only; a fall only costs time (`respawned`).

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Segment timing
(the owner: "Lets add in some timing of segments.  Different parts of the ride and how quickly do i make it through those segments.  Remember the best times etc.") `src/segments.js`, `src/times.js`; `segments.test`.
Details: `segments.md`.
