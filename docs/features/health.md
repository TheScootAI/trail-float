# Health: falls cost health, and at 0 the ambulance carts you off

The owner (2026-11-30): "And i think we have a "health" meter. The more you fall the more damage you take. Falls at different speeds take more damage. And then the ambulance carts you off when you run out."

There was no health meter before this. Everything below the quote is our design; the owner set only
the three rules in it (more falls, more damage; faster falls, more damage; the ambulance at 0).

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "And i think we have a "health" meter. The more you fall the more damage you take. Falls at different speeds take more damage. And then the ambulance carts you off when you run out."
- **Damage scales with the fall's speed**; a 30 mph+ nosedive is never a knockout alone (the ambulance's 2026-12-01 rule).
- **Healing**: our choice, the owner did not say (this doc, "Healing"); its rates: reason not recorded beyond that section.

## Rules that must not break

- **One path.** Damage is taken in `main.js` `sim.onCrash`, the player's `BoardSim` only, while
  `state === 'riding'` and the ambulance is idle: the same gate as the dispatch, so an empty meter
  always sends the ambulance (`ambulance.crash(cause, v, travel, out)`, reason `'health'`) and the
  rider can never get up at 0. `BoardSim.crash` ignores a second call while crashed, so a fall
  counts once. Friends' falls (their own sims in `friends.js`) and the menu backdrop cost nothing.
- **A 30 mph+ nosedive is a lot of damage, not a knockout** (the owner, 2026-12-01: "make it so falling
  at max speed just does a lot of damage, not instant kill anymore"; it used to return 100 at `KO_V`).
  `nosediveDamage` = min(table x 1.3, 60 + 3 per mph over 30, 78): up to 30 mph the cap is 60 (so the
  step at 30 never goes down: 20 mph 31, 25 mph 58, 29.9 mph 60), then 30 mph 60, 31 63, 33 69, 35 75,
  36 and up 78. Two in a ride empty the meter and send the ambulance (reason `'health'`, "Out of
  health after a nosedive"); one leaves 22 to 40 and the rider gets up.
- **Whole points.** `damageFor` rounds to whole points, at least 1. The meter shows whole percent,
  never 0 while anything is left (`Health.shown`), so the drop is exactly what the bar
  lost.
- **One ride.** `Health.reset()` runs where a new ride starts (`start()` from the title screen,
  beside `hud.newRide()`, and `freshRide()` for Ride again / Menu). Resume from pause does not reset.
- **The designed arc** is pinned by `tests/health.test.mjs`: 6 falls at 15 mph back to back
  (7 a minute apart), 5 at 20 mph either way, 3 at 25 mph. Change the tables and the test together.

## Damage

`damageFor(cause, speed, extra)` in `src/health.js`. `speed` is |v| (m/s along the way of travel)
as the fall began, the value `onCrash(cause, v)` passes; riding switch counts the same. Where what
was hit has already cut the board's speed in that step, `crash(cause, v)` is handed the speed it hit
at: a rail (`hitV`), a rut crossing's kick (it scrubs up to half; judged after it, a 20 mph rut bail
cost 14 points, not 22; `tests/ruts.test.mjs`). The tables
are read through a monotone cubic (Fritsch-Carlson with the Butland weights): smooth, never falling
as speed rises.

Ordinary falls (factor 1: rock, tree, sign, landmark, cabin, wobble), `SPEED_TABLE`:

| mph | 0 | 3 | 5 | 10 | 12 | 15 | 18 | 20 | 22 | 25 | 28 | 30 | 35 |
| --- | - | - | - | -- | -- | -- | -- | -- | -- | -- | -- | -- | -- |
| points | 3 | 4 | 5 | 10 | 13 | 18 | 21 | 24 | 30 | 45 | 63 | 75 | 100 |

Cause factors (`CAUSE_FACTOR`): water 0.3 (a splash: cold and wet), brush 0.5, rut 0.9, sideways
1.1, nosedive 1.3 but capped as above (20 mph: 31), everything else 1.0. An unknown cause is 1.0.

A **hard landing** goes by its impact, the m/s into the ground that `sim.onLand(impact)` reported
at touchdown (`main.js` keeps it in `lastImpact`; it fires before both of `physics.js`'s
`crash('landing')` paths, the delayed `landWait` one included), `IMPACT_TABLE`: 6.2 m/s
(`CRASH_IMPACT`, the least that throws you) 16, 7.5 m/s 26, 9 m/s 40, 12 m/s 65, 16 m/s 100;
plus a quarter (`LANDING_SPEED_SHARE`) of the speed table. At 10 mph: 6.2 m/s 19, 8 m/s 33,
9 m/s 43.

## Healing (our choice: the owner did not say)

None for `REGEN_DELAY` 15 s after a fall, then 1 point per `REGEN_EVERY` 15 s while riding:
moving faster than 1 m/s, upright (not crashed, not in the fall, not respawning), no ambulance, game
time only (nothing while paused, in a menu, the Workshop or on the Ride over screen), up to 100. A
clean five minutes heals about 19. Nothing heals once the meter is empty.

## What you see

- **The meter** (`index.html` `#hp`, `hud.health(h)` every frame): a heart, a 72 px bar and the
  percent, in the top-left stack. Green, amber (`--accent`) under 50%, red with a slow pulse under
  25%. Hidden with the rest of the HUD in the menus. Where it goes was measured (element rects
  against `#speedPick`, `#pauseBtn`, `#fps`, `#warn` and `#air` with a toast and a long subtitle up,
  and the same views with `?health=off` as the baseline):
  - held sideways (844 x 390): its own row under the battery, ending at x 168, left of where a centred subtitle starts (x 211). To keep the stack above the Redwood
    speed picker (it starts at y 126) the speed digits are a little smaller on a short landscape
    screen (`clamp(48px, 7.6vw, 66px)`, was 76 px at 844) and the rows a little tighter: TOP ends
    at y 122.
  - held upright (390 x 664): on the TOP line (a row of its own pushed TOP into the toast row at
    y 113), its bar 56 px. A crash line there is 11 px so the longest ("Rutted! Slow
    down and ride one groove", once with its damage figure, gone since 2026-12-03) stays on one line. As before, the crash pill lies over the
    battery line.
  - 874 x 292 (Safari's bars showing): the speed picker already covered the left of the stack
    (speed digits and battery) before this; it covers the heart and the bar's left end too. Not fixed here.
- **A fall** (the owner, 2026-12-03: "You can remove the -20 for the health in the top message when you
  crash.  Just put the text message.  However how about we make the health meter show much bigger and the
  health meter goes down and then it returns to the normal size and position so they know it hurt?"):
  the crash line is the text only ("Clipped an obstacle"), and there is no floating number. `hud.hurt(damage)`
  adds `.hpHit` to `#hp`: the meter grows 3.2x (the owner: "have the health bar get even bigger and stay open a smidge longer") from its top-left corner in 0.2 s (a transform only, nothing
  else moves), still showing the value before the fall (`hpHoldUntil`, 230 ms), then the fill drops to the
  new value over 0.6 s while big, holds, and at 1.65 s shrinks back (0.38 s). Wall time (`setTimeout`), so it
  plays the same if the game is paused. Where the corner would put the percent off the right of the screen
  (held upright, the meter ends the TOP line) the origin moves right just enough to keep it 8 px in
  (`_hpPlace`). Big, it would reach into the toasts' and subtitles' band (`#air`, which is when they come:
  measured at 844 x 390 the meter ran to x 316 over a subtitle from x 211), so where it would, it drops below that
  band for the moment (`--hp-dy`: to `#air`'s top + 68 px, room for three subtitle lines) and goes back up as
  it shrinks: 844 x 390 y 162 to 191, 390 x 664 y 183 to 211, clear of `#air`, `#warn`, `#pauseBtn` and the
  jump button (measured with an ambulance knockout and a long subtitle up). `prefers-reduced-motion`: 2x, quicker, 1.1 s in all. Healing never calls `hurt`; a fall that
  empties the meter shows it too (then the ambulance). It covers the TOP line under it for that moment.
  Pinned by `tests/hud.test.mjs`.
- **"Take it easy · 22% health"**: a toast once the rider is back up after the fall that took the
  meter under 25% (held, not dropped, while a friend's subtitle is showing: `hud.toast` returns
  false then); again only after healing above 35%.
- **The knockout**: "Ambulance on the way" (the existing toast), the ambulance, then the Ride over screen: "Out of health after a hard landing. The paramedics have
  you." and six tiles: Distance, Ride time, Top speed, Last fall, Falls, Damage
  taken (points lost this ride; healing does not give them back).
- Friends say nothing new: their existing `otherFall` lines follow each fall as before. No line
  suits a "you look rough" (no new lines were recorded), so there is no low-health comment.
- No new sounds. `sim.onDamage(damage, cause, value)` is called after each fall's damage: `main.js`
  plays the controller rumble `damage` there, scaled by the damage (`rumble.js` `fallFeel`), in place
  of the crash thump (one rumble per fall; `docs/features/controller.md`).

## Testing it

- `tests/health.test.mjs`: the table values, monotonic in speed for every cause both ways, the
  landing by impact, the 30 mph knockout, whole points and never 0 shown, the "Take it easy" once,
  healing (delay, rate, cap, never while not riding or out), reset, `?health=off`, the designed
  arc, main.js's wiring headless (exactly one ambulance, it holds the ride, friends' falls ignored,
  once per crash) and the autopilot riding 150 s clean at 100. `tests/ambulance.test.mjs`: the
  knockout reason and the Ride over numbers.
- `window.__tf.health`: `.value`, `.h` (the `Health`), `damage(cause, mph, impact)` (a fall's damage
  without a fall, so the meter pulses; one that would empty it is a real fall at that speed, which
  sends the ambulance), `set(v)`, `reset()`. `?health=off`: falls cost nothing and the meter is
  hidden (nothing sends the ambulance then; before 2026-12-01 a 30 mph+ nosedive still did).
- Screenshots: the hit is CSS transitions on real time; in a `?frames=N` shot call the fall, wait
  300 ms, draw a frame (`t.run(0.05, …)`: the fill is set in a frame, after the hold), then
  `clearTimeout(t.hud.hitTimers[1])` (it drops `.hpHit` at 2.5 s, which a software-rendered shot
  outlasts), wait about 900 ms and draw again. The low pulse is `.hp.low:not(.hpHit)`, so it comes back
  when the hit is over.

Not checked: how it feels over a real ride on the phone, and the animations' timing at frame rate
(no GPU here).

## Summary moved from CLAUDE.md (2026-12-01, verbatim)

100 per ride; a fall costs `damageFor(cause, speed)` (15 mph 18, 20 mph 24; a hard landing by its impact); healing ours: 1 per 15 s riding, from 15 s after a fall.

From CLAUDE.md (moved 2026-12-02): damage only in `onCrash`, the player's, while riding with no ambulance (the same gate as the dispatch: 0 always sends it, as reason `'health'`). Damage never falls as speed rises; whole points.

## Rules that must not break (moved from CLAUDE.md)

Must not break: damage only in `onCrash`, the player's, while riding with no ambulance (0 always sends it); a 30 mph+ nosedive is 60 + 3 per mph over 30, at most 78 (`nosediveDamage`), never a knockout by itself; 5 to 7 falls at 15 to 20 mph (the test); reset on a new ride, not on Resume; `?health=off`.

Moved from CLAUDE.md 2026-12-03, full text: Must not break: damage only in `onCrash`, the player's, riding, no ambulance (0 always sends it); a 30 mph+ nosedive is 60 + 3 per mph over 30, at most 78 (`nosediveDamage`), never a knockout alone; 5 to 7 falls at 15 to 20 mph; `?health=off`.


Moved from CLAUDE.md 2026-12-03, full text: Must not break: damage only in `onCrash`, the player's, riding, no ambulance; a 30 mph+ nosedive is 60 + 3 per mph over 30, at most 78 (`nosediveDamage`), never a knockout alone.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Health":

```text
(the owner: "And i think we have a "health" meter. The more you fall the more damage you take. Falls at different speeds take more damage. And then the ambulance carts you off when you run out.") `src/health.js`, `hud.js` meter, `main.js` `onCrash`; `tests/health.test.mjs`.
```

## Must not break (moved from CLAUDE.md, 2026-12-10, verbatim)

Must not break: damage only in `onCrash`, the player's; a 30 mph+ nosedive is never a knockout alone.

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Health
(the owner: "And i think we have a "health" meter. The more you fall the more damage you take. Falls at different speeds take more damage. And then the ambulance carts you off when you run out.") `src/health.js`, `hud.js` meter, `main.js` `onCrash`; `health.test`.
Details: `health.md`.
