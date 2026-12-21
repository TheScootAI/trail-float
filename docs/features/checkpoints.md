# Start at: checkpoints

The owner (2026-11-30): "Also I need a way to start at different checkpoints so i can test different areas. I did not even get to any ruts that time."

Code: `src/checkpoints.js` (pure: no three.js, no DOM), `main.js` (`homeS`, `startPick`, `pickStart`, `resetTo`), `index.html` (`#startPick` in the Settings step); `tests/checkpoints.test.mjs`.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "I need a way to start at different checkpoints so i can test different areas. I did not even get to any ruts that time." (testing areas without riding to them); then "Have an option for the section selection for random so I can start at a random spot"; never a mushroom field at random ("you should never start there."); picking it by hand stays ("Should picking the mushroom checkpoint by hand stay allowed? - Yes").
- **Places come from the pickers only** (no ground sampling): the project-wide rule that everything reads the pickers' place records (`docs/conventions.md`); for checkpoints specifically, reason not recorded.

## What the player sees

The title screen's step 3 (Settings) has a **Start at** row: `‹ Start ›`, and once a kind is picked a
**Next** button. The arrows (or tapping the label) walk the kinds: Start, Ruts, Long steep, Grand hill, Steep drop,
Berm, Berm jump (before its berm; one facing the other way: before the boulder, so ride through, turn round and come back), Pump track, Flow section, Ford, Boulders, Trail split, Brush run, Burnt forest (where it begins to fade in), Skills, Mountain, Vista (its lookout: LEAD before it is on the crest), Sidewinder, Great lake,
Long bridge, Landmark, and round again. **Next** goes to the next one of that kind along the trail ("Ruts 2", ...),
and wraps round to the first after the last one found within 80 km. The step 4 summary adds "from Ruts 2".
They are all buttons, so the controller's focus ring reaches them (padnav collects every shown button).

A pick moves the board at once, behind the usual fade: on the title screen the backdrop is the new
place; while paused it is a fresh ride there (health back to 100, TOP restarts, distance from 0).
"Ride again" on the Ride over screen restarts at the same checkpoint. A respawn after a fall is where
the rider fell, as always.

URL: `?start=ruts` (the first), `?start=ruts:2` (the second; 1-based, as the label says). `?z=<metres
of trail parameter>` still works and wins.

## Where a checkpoint is

`featureAt(kind, n)` lists each kind with the world's own pickers (`trailRutSections`, `trailLongSteeps`,
`trailSteepDrops`, `trailBerms`, `trailPumps`, `trailFords`, `trailBoulders`, `trailSplits`, `trailBrush`, `trailBurns`, `trailVistas`,
`trailSkills`, `trailPlaces` for mountains and Sidewinders, `trailGreatLakes`, `trailLongBridges`, `trailLandmarks`), lazily
in 2 km windows; none of them samples the ground. Where a feature begins: a zone's run-up (`a`, `a0`), a
berm's wall (`w0`), a ford's bank (`s0 - half`), a long bridge's deck (`a`, from the place record), a mountain's or lake's slot (`s0 - half`), a Sidewinder's
head. The start is `LEAD` 80 m of trail before it (`trailAhead`, never `s - 80`), slid back 10 m at a
time while `clearAt` says no (a skills feature within 14 m, a ford within 30 m, a steep drop's face, a
long steep or a rut section). Boulder gardens and splits need nothing: `BoardSim.reset` puts the board in
their corridor (`trailLane`). The board faces along the trail and stands still, like the normal start;
friends are placed with `friends.place(sim)`; the trail traffic is cleared.

On the Sidewinder ride (`?course=sidewinder`) "Start" is the Sidewinder's head, and the n-th checkpoint
counts only features beyond it.

First of each in z 0 to 31200 (2026-11-30): ruts 5371, long steep 5782, steep drop 353, berm 462, pump
track 1298, ford 1551, boulders 4890, split 5255, brush 2716, skills 452 (start 309: slid back past the
steep drop at 353), mountain 790, Sidewinder 4020, great lake 3490, landmark 269; long bridge (2026-12-01) 18543 (the deck at 18613). The first lookup of the
ruts takes about 2 s on a laptop (it builds the rut tables); later ones are instant.

## Not remembered

The owner should never land mid-trail by accident, so a pick is never stored in localStorage (an old
`tf-start` there is removed at boot). A change of detail, time or ride reloads the page; just before that
reload the pick is written to sessionStorage `tf-start`, read once at boot and removed (the same pattern
as `tf-menu-step`). A new visit starts at the trailhead.

## Tests

`tests/checkpoints.test.mjs`: the stepper and the saved form; every kind's first two checkpoints exist,
in order, 77 to 220 m of trail before the feature and clear; the ruts match `trailRutSections`; the
autopilot rides from each kind's first checkpoint (and the second and third ruts) into the feature
without a fall.

Not verified here: how it feels on a phone or with a gamepad (no touch, no GPU).


## Rules that must not break (moved from CLAUDE.md)

Must not break: places come from the pickers only (no ground sampling); start `LEAD` 80 m of trail before, slid back off skills, fords, steeps, ruts; never in localStorage (sessionStorage across a reload only); a pick is a fresh ride (health, TOP, distance from there).

Original CLAUDE.md text, before the 2026-12-03 trim (`;the rest in the write-up` boilerplate dropped everywhere):

```
(the owner: "I need a way to start at different checkpoints so i can test different areas. I did not even get to any ruts that time.") Settings step: Start, or ‹ kind › and Next (n-th one); `?start=ruts:2`, `?z=`.
```

The "next one of this kind" button beside the ‹ › kind arrows (`#startMore`) is an icon, `›|`, not the word "Next" (the owner, on seeing it beside the big NEXT step button: "Well try this idea you had.  Make it a ›|"). Same 44 px as the arrows; its aria-label and title say "The next one of these along the trail".

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Start at (checkpoints)":

```text
(the owner: "I need a way to start at different checkpoints so i can test different areas. I did not even get to any ruts that time.") Settings step: Start, or ‹ kind › and Next; `?start=ruts:2`, `?z=`. `src/checkpoints.js`, `main.js` `pickStart` / `resetTo`; `tests/checkpoints.test.mjs`.
```

## Random

The owner (2026-12-12): "Have an option for the section selection for random so I can start at a random spot"

**Random** is the second choice in the stepper, right after Start (`KINDS` id `random`, no list of its own).
Its label reads "Random"; the step 4 summary says which spot was drawn: "from Random (Ruts 2)", and a toast
"Random start: Ruts 2" says it as the board is moved there. **›|** stays shown and draws again ("Another random
spot").

`randomStart(rng, home, avoid)` in `checkpoints.js` (pure; `rng` is injectable, `Math.random` in the game):
a random kind out of `RANDOM_KINDS` (every kind with a list: everything the stepper offers but Start, Random
and the mushroom field), then one of its first `RANDOM_N` 5 beyond `home`, but at most one further than that
kind has been searched so far (`found`): a far occurrence's first lookup is slow (cold in Node: a long steep's
5th about 9 s, a long view's 11 s, a long bridge's 3rd 10 s; the first of a long view or long bridge about 5 s,
as the stepper already pays), so a draw pays for one new occurrence at most and the reach grows ride by ride.
Stepped down to the last there is when a ride has fewer; a kind with none is skipped.

**Never a mushroom field** (the owner, 2026-12-12: "you should never start there."): the mushroom kind is not
in `RANDOM_KINDS` (the stepper still offers it, as before: the owner, 2026-12-12, "Should picking the mushroom
checkpoint by hand stay allowed? - Yes"; `decisions.md`), and `randomOk(st)` turns down any other kind's
checkpoint whose start is in a field or within `GROUND_LEAD` 60 m of it, or whose feature lies in one
(`tripplan.js` `tripZone`, a0 to e0, from the 'mushroom' place records: z 2360 to 3527, 14840 to 15997, ...
every 12.48 km). Within the first five of each kind that turns down 8: long steep 4, steep drop 3, berm jump 2,
boulders 3, skills 2, great lakes 1, 3 and 5; the draw steps down to an earlier one of that kind, or another kind. The spot is exactly `startFor(kind, n, home)`: the pickers, `LEAD`,
`clearBefore`, never before the course's own start, so nothing new is sampled and the Sidewinder ride and a
section's `home` hold as for any pick. `avoid` (the last draw) is not drawn twice in a row.

When it draws (`main.js`): picking Random (and each ›|) draws and moves the board there behind the fade, so the
title screen's backdrop is the spot the ride will start at; **every fresh ride draws again** (`freshRide`:
Ride again, and Menu then Ride, from the Ride over screen), never the last spot. A respawn after a fall is
still where the rider fell. Boot with `?start=random` (or Random carried over a detail, time or ride reload:
sessionStorage `tf-start` = `random`, never localStorage) draws at boot. The tutorial never draws (Start only).
`?z=` (and `?tripgo`) still win: with them the boot draws nothing and a Random restart keeps their start. The
"Random start" toast comes after `start()`'s Redwood toast; a friend's spoken subtitle still holds it back (`hud.toast`).

The first lookup of a kind is its usual cost (the ruts about 2 s the first time, inside the fade).

Tests: `tests/checkpoints.test.mjs` "Random": its place in the stepper, label and `?start=random` / carried
form; 40 seeded draws are each exactly a `startFor` checkpoint of a listed kind among the first `RANDOM_N`,
never the same twice in a row, spread over at least 10 kinds; same seed, same draws; an rng just under 1;
nothing before the Sidewinder's head on that ride. "Random never starts at a mushroom field": 360 seeded draws
(and fixed rng values) never start within 60 m of a field nor at a feature inside one, and every checkpoint
that would is turned down by `randomOk`. Checked in headless Chromium (software GL, 844 x 390):
`?start=random` boots at a drawn spot, ›| redraws, ‹ › leave and come back, and Ride again / Menu each draw a
new spot. Not verified: feel on a phone or with a gamepad (no GPU, no touch).

## Side trails as starts (2026-12-12)

The owner: "I need side trails as selectable starting points to test them." Two kinds in `KINDS` (`src/checkpoints.js`): **Side trail**
(every side trail, `trailSideTrails`) and **Destination trail** (those with a `dest`, the long ones that end at a clearing with a
find). Each starts on the main trail `LEAD` (80 m) before the fork (`a`); the SIDE TRAIL sign stands 10 m before the fork, so you
turn in yourself. Random can draw them too. `sideTrailInfo` gained `dest` (the destination id or null).

## The list (2026-12-12)

The owner: "For selecting a starting point, if I click on the name it should show me a list of all the short cuts I can just scroll through and select the one I want." Tapping the name in Start at opens `#startSheet` (`index.html`, `main.js` `openStartList`): a scrolling sheet, a row per kind with a button per checkpoint (`startList(home)` in `checkpoints.js`, the first `LIST_MAX` 12 of each, found lazily), Start and Random on top; the current pick is highlighted and scrolled to. Esc, the x or a tap outside closes it. The arrows still step through the kinds and the `›|` button the next of a kind. Not checked here: the look on a phone, a controller on the sheet (it has no pad focus yet).

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Start at (checkpoints)
(the owner: "I need a way to start at different checkpoints so i can test different areas. I did not even get to any ruts that time."; "I need side trails as selectable starting points to test them."; "if I click on the name it should show me a list of all the short cuts I can just scroll through and select the one I want.") `src/checkpoints.js`, `main.js` `pickStart` / `resetTo`; `checkpoints.test`.
Then "Have an option for the section selection for random so I can start at a random spot": Random, a new spot each ride (`randomStart`), never a mushroom field ("you should never start there."). Then "Should picking the mushroom checkpoint by hand stay allowed? - Yes".
Details: `checkpoints.md`.
