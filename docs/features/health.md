# Health: falls cost health, and at 0 the ambulance carts you off

The owner (2026-11-30): "And i think we have a "health" meter. The more you fall the more damage you take. Falls at different speeds take more damage. And then the ambulance carts you off when you run out."

There was no health meter before this. Everything below the quote is our design; the owner set only
the three rules in it (more falls, more damage; faster falls, more damage; the ambulance at 0).

## Rules that must not break

- **One path.** Damage is taken in `main.js` `sim.onCrash`, the player's `BoardSim` only, while
  `state === 'riding'` and the ambulance is idle: the same gate as the dispatch, so an empty meter
  always sends the ambulance (`ambulance.crash(cause, v, travel, out)`, reason `'health'`) and the
  rider can never get up at 0. `BoardSim.crash` ignores a second call while crashed, so a fall
  counts once. Friends' falls (their own sims in `friends.js`) and the menu backdrop cost nothing.
- **A 30 mph+ nosedive is a knockout** (`damageFor` returns 100 at `KO_V`, which is `V_NOSE`,
  the ambulance's `AMBULANCE_V`). That ambulance keeps its own reason, `'nosedive'`, and its screen.
- **Whole points.** `damageFor` rounds to whole points, at least 1. The meter shows whole percent,
  never 0 while anything is left (`Health.shown`), so the floating number is exactly what the bar
  lost.
- **One ride.** `Health.reset()` runs where a new ride starts (`start()` from the title screen,
  beside `hud.newRide()`, and `freshRide()` for Ride again / Menu). Resume from pause does not reset.
- **The designed arc** is pinned by `tests/health.test.mjs`: 6 falls at 15 mph back to back
  (7 a minute apart), 5 at 20 mph either way, 3 at 25 mph. Change the tables and the test together.

## Damage

`damageFor(cause, speed, extra)` in `src/health.js`. `speed` is |v| (m/s along the way of travel)
as the fall began, the value `onCrash(cause, v)` passes; riding switch counts the same. The tables
are read through a monotone cubic (Fritsch-Carlson with the Butland weights): smooth, never falling
as speed rises.

Ordinary falls (factor 1: rock, tree, sign, landmark, cabin, wobble), `SPEED_TABLE`:

| mph | 0 | 3 | 5 | 10 | 12 | 15 | 18 | 20 | 22 | 25 | 28 | 30 | 35 |
| --- | - | - | - | -- | -- | -- | -- | -- | -- | -- | -- | -- | -- |
| points | 3 | 4 | 5 | 10 | 13 | 18 | 21 | 24 | 30 | 45 | 63 | 75 | 100 |

Cause factors (`CAUSE_FACTOR`): water 0.3 (a splash: cold and wet), brush 0.5, rut 0.9, sideways
1.1, nosedive 1.3 (20 mph: 31; 29.9 mph: 97), everything else 1.0. An unknown cause is 1.0.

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
  - held sideways (844 x 390): its own row under the battery, ending at x 168 (the "−18" at 164 to
    about 200), left of where a centred subtitle starts (x 211). To keep the stack above the Redwood
    speed picker (it starts at y 126) the speed digits are a little smaller on a short landscape
    screen (`clamp(48px, 7.6vw, 66px)`, was 76 px at 844) and the rows a little tighter: TOP ends
    at y 122.
  - held upright (390 x 664): on the TOP line (a row of its own pushed TOP into the toast row at
    y 113), its bar 56 px. A crash line there is 11 px so the longest with its figure ("Rutted! Slow
    down and ride one groove −16") stays on one line. As before, the crash pill lies over the
    battery line.
  - 874 x 292 (Safari's bars showing): the speed picker already covered the left of the stack
    (speed digits and battery) before this; it covers the heart and the bar's left end too. Not fixed here.
- **A fall**: `hud.hurt(damage)` pulses the bar once and floats "−18" beside the percent for 1.2 s;
  the crash line adds the number ("Clipped an obstacle  −18").
- **"Take it easy · 22% health"**: a toast once the rider is back up after the fall that took the
  meter under 25% (held, not dropped, while a friend's subtitle is showing: `hud.toast` returns
  false then); again only after healing above 35%.
- **The knockout**: "Ambulance on the way" (the existing toast), the ambulance as for a big
  nosedive, then the Ride over screen: "Out of health after a hard landing. The paramedics have
  you." and six tiles: Distance, Ride time, Top speed, Last fall (or Nosedive at), Falls, Damage
  taken (points lost this ride; healing does not give them back).
- Friends say nothing new: their existing `otherFall` lines follow each fall as before. No line
  suits a "you look rough" (no new lines were recorded), so there is no low-health comment.
- No new sounds. `sim.onDamage(damage, cause, value)` is called after each fall's damage: the hook
  for a controller rumble ('damage', scaled by the damage) once `rumble.js` exists; nothing sets it yet.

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
  hidden (a 30 mph+ nosedive still brings the ambulance).
- Screenshots: the bar's pulse and the floating number are CSS animations on real time; in a
  `?frames=N` shot `clearTimeout(t.hud.hitTimers[1])` (it drops `.hit` after 1.25 s, which a
  software-rendered shot outlasts) and pause the number with `animation-delay: -0.4s;
  animation-play-state: paused`. `hud.hurt` drops `.hit` by timers (0.55 s, 1.25 s), so the low pulse
  (`.hp.low:not(.hit)`) comes back after a fall: checked with `getComputedStyle(...).animationName`
  after a real fall to 17%.

Not checked: how it feels over a real ride on the phone, and the animations' timing at frame rate
(no GPU here).
