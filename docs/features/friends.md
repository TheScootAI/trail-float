# Friends

The full write-up, moved verbatim from CLAUDE.md (its "Features" entry there keeps the rules that must not break). Paths are from the repository root.

Up to two riders on real `BoardSim`s with rules for throttle and steering: they lead, pace themselves, wait, yield, fall, chase and ponder steep drops.
Code: `rider/buddy.js` (brain), `rider/friends.js` (bodies); `tests/buddy.test.mjs`.

**Friends** (`rider/buddy.js`, pinned by `tests/buddy.test.mjs`). Each friend is a real
`BoardSim` on the same trail with rules for its throttle and steering, stepped in `tick()`
beside the player's; `rider/friends.js` gives it a board, a `Rider` and its own character
instance (a `Skin` drives one body, so `loadRiderSkin(name, who)` builds one per body from a
file downloaded once; friends' files start after the player's own). Things learned:
- **The chase camera hides anything straight ahead on the centre line** behind the player's
  own rider: measured over 6 km, a friend 8 m ahead was clear of them only a quarter of the
  time. So the friends ride close (5 m and 8.5 m), on opposite sides of the tread with a
  slow carve, and the camera rides 0.45 m higher while anyone is along (`chase.lift`,
  `FRIENDS_LIFT` in `main.js`) so they show over the rider's head. Check
  the four-place friends screenshot (`playtest`) before changing leads, sides or the lift.
- **A friend has a pace of its own** ("the other riders match my speed too well. If I slow down they should not slow right down. Fine for them to get ahead of me and then realize it and slow a bit for me to catch up. Or get way ahead and pull over and wait for slow poke ... and have a comment about it"). `PACE` (8.4 and 7.6 m/s, wandering by `PACE_SWING` 1 m/s) is what a leading friend rides at: `want = max(pace, pv - err * 0.55)`, so a slower player is ridden away from and a faster one is kept up with. Once a friend is `EASE_GAP` (34 to 56 m) ahead of a player slower than its pace it either realises and eases off (`easing`: `max(0.8, 0.45 pv)` until the player is within `EASE_UNTIL` 20 m) or, with `P_OBLIVIOUS` 0.4, does not notice; at `WAIT_GAP` (100 to 150 m) it pulls over (`wait` state: stops `WAIT_SIDE` 2.4 m off the centre line; never with a bridge within 40 m ahead, `dryAhead`: one once rolled to a stop off the side of a deck into the river) until the player is within `WAIT_UNTIL` 16 m, and when the player gets within 34 m of it `main.js` raises the chatter event `slowpoke` ("slow poke!"), heard because it is inside `HEAR_DIST`. `TOO_FAR` is now 420 m. The old rule that stopped a friend 22 m ahead is gone; a stopped player (under 0.4 m/s) still stops them. The `slowpoke` lines (two variants per character) are recorded as an extra take with the other new events (see Voices). Pinned by `tests/buddy.test.mjs`; the tests about the centre line skip a friend that was pulled over in the last 8 s (`waitedAt`).
- **Closer at speed** (the owner, of the speed trial: "Also at the higher speed the other friends were closer and that was increasing the feeling as well, a little view blocking but that is ok"). Near things passing close are what makes speed felt (`speed-feel.md`), so the friends come in as the PLAYER's speed rises: `closeness(v)` in `buddy.js` is `smoothstep(CLOSE_FROM 5.4 m/s (12 mph), CLOSE_TO 8.94 m/s (20 mph), |v|)`, smoothed per friend (`buddy.close`, `CLOSE_RATE` 0.5/s). `leadAt(lead, k)` = `lead * (1 - 0.4 k)` (`CLOSE_LEAD` 0.6), never under `CLOSE_FLOOR` 4.0 m (so friend 0: 5 to 4 m, friend 1: 8.5 to 5.1 m) and the pace of a leading friend is capped toward the player's speed as `k` rises (`own + k (min(own, pv) - own)`), or its own 17 to 19 mph pace carries it 15 to 60 m ahead at 15 to 20 mph. Unchanged at or under 12 mph; `V_MAX` 12.2 m/s untouched. Lateral offset (`sideAt`, `CLOSE_SIDE`) is deliberately NOT narrowed or widened: nearer at the same 0.55 m is already nearer the frame's edges; widening by 15% or 35% put a friend off a river bridge at 25 mph (tread 1.6 m, deck 2.5 m). Measured in the headless harness (autopilot player, two friends, `separate`, 120 s after 60 s; gap in m of trail, share of time directly ahead within 15 m and 0.35 m of the player's line): today 10 mph 49 / 54 m ahead (pace carries them away, they wait), 15 mph 36 / 45, 20 mph 17 / 7.3 (11% / 27% on the line), 22 mph 4.1 / 7.2, 25 mph 3.9 / 6.9 (23% / 27%); with the rule 20 mph 2.6 (dips in bends, 4 in the straights) / 4.5 (11% / 24% on the line), 22 mph 2.4 / 4.3, no wipe-outs, nearest 1.25 m. In the game at 19 mph after 23 s: 15 / 8 m before, 6.5 / 4.8 m after (screenshots at z 420, 1000, 2100, 3000 show them at the edges of the frame beside the rider, trail readable). Cost: a friend 4 m ahead is overtaken more often when the player brakes harder than it in a hairpin, and a passed friend cannot slip back through at 0.55 m (`separate`, 1.25 m), so it spends the usual `FOLLOW_GRACE` behind. Pinned by `tests/buddy.test.mjs` ("closer at speed"). Unverified: how it feels on a phone.
- **Friends ease off now and then** ("the other riders should just slow a bit here and there to let me get in front"). Every `YIELD_EVERY` (22 to 55 s of riding, seeded per buddy) a friend that is leading and ahead of a moving player (over 4 m/s) takes the `follow` behaviour on purpose for `YIELD_TIME` (3.2 to 4.8 s): it drops about 3 m/s behind and a few metres back, so you end up in front, and then stays behind and drifts forward after `FOLLOW_GRACE` as usual. About a fifth to a third of the time a friend is behind you. Pinned by `tests/buddy.test.mjs`; the tests that are about something else set `yieldIn = Infinity`.
- **Friends stop at a steep drop to think about it** (`Buddy._ponder`, state `ponder`,
  `buddy.ponder = { drop, phase: 'approach' | 'wait' | 'go', why, ... }`; pinned by
  `tests/steepdrop.test.mjs`). Only a friend who is leading with the player behind: from 70 m of
  `s` before the lip it gets up to `PONDER_AHEAD` 22 m further in front (at most 3 m/s faster, on
  the straights), brakes at 2.4 m/s^2, and stops `PONDER_HOLD` 2.6 m short of the lip at its own
  edge of the tread (`PONDER_SIDE` 0.9 m off the centre line: a solid rock can reach to 1.25 m from the line and a trunk to 1.35, and the headless tests have no colliders, so do not widen it); one who finds a friend already
  there queues `PONDER_QUEUE` 3.6 m behind, on the other side (the queue is by who is in front,
  not by index: the second friend leads by more and gets there first). Then: the player rides
  between them and over the lip, and they follow 0.9 s and 2.3 s later (`why: 'after'`); or nobody
  goes, and after `PONDER_TIME` 6 to 10 s (1.8 times that for the one in eight who loses their
  nerve) the first rolls in alone at `V_ROLL` and waits at the bottom, the second moves up and goes
  at least 2.2 s later (`why: 'alone'`). The player pulling up beside them changes nothing: everybody stands
  and looks. The standing-about is only timed once the player is within `PONDER_SEEN` 25 m (a friend
  with its own pace can be at the lip long before a slow player, and waits there for them); one
  that has pulled over to `wait` for a slow player stays pulled over. Riders are solid
  (`separate`, 1.25 m): riding between two standing friends nudges each about 0.35 m outward. A friend behind the player, chasing or returning never stops, it just rolls the drop.
  No planned falls and no easing off while pondering; its own rng (`prng`) so the fall and yield
  sequences did not move. A standing friend nods its head down the drop (`Rider.peer`). Measured:
  a player at 7 m/s finds them standing 2 to 4 s before arriving; at 10.5 m/s the player catches
  them still braking (they cannot get far enough ahead: `V_MAX`) and they simply follow. `buddy.thinks = false` switches it off
  (the other buddy tests do). `buddy.mates` (set by `friends.js`) is who to queue behind.
- **Behind has two reasons.** After the buddy's own fall (`mustChase`) it chases hard (`V_CHASE`)
  until back in front. If the player just passed it, it `follow`s 4 / 6 m behind at the
  player's speed and after `FOLLOW_GRACE` (10 s) creeps forward at most `V_DRIFT` (0.8 m/s)
  over the player's speed. `want = pv - err * 0.55` alone would give +5 m/s at 5 m behind.
- Measure distance to a person in metres on the ground. The trail parameter `s` is world z,
  which under-reads on a diagonal: friends "2 m away" by `s` stood 5 m off. On a mountain
  it is worse, so a friend's `gap`, `lead` and `TOO_FAR` are metres of trail (`trailLength`).
- Friends and both autopilots (`autopilot()` in `main.js`, `tests/helpers.mjs`) take bends
  through two pure helpers in `physics.js`: `trailAim(s, v)` (look-ahead in metres of trail,
  shortened in bends tighter than 15 m, because aiming further cuts across a hairpin) and
  `trailSpeed(s)` (speed limit from the bends in the next 40 m; Infinity on ordinary trail,
  so ordinary trail rides exactly as before). In tight bends a friend moves toward the
  centre line.
- **They ride round a skills feature** (it stands on the centre line, `docs/features/skills.md`):
  from 8 m of trail before it to as far after, eased in over 8 m more, a friend keeps to its own
  side at least `hw + f.dev + SKIRT` (0.42 m) off the centre line, in every state but `wait` and
  either way along the trail. The timber is the player's. Pinned by `tests/skills.test.mjs`.
- **Riders are solid to each other** (the owner: "Don't let riders clip through each other"): `separate()` in `buddy.js`, called by `Friends.step` after the friends' steps, pushes a friend's board out to `RIDER_SPACE` (1.25 m on the ground) from the player and from the other friend, at most 0.2 m a step. The player is never moved. A friend pushed sideways is not steered round: it just slides clear. Anything new that rides the trail (trail traffic) must use it too. Not covered: ragdolls against other riders.
- A fallen rider is not where their board stopped. Friends go to `rider.root.position`
  (the `body` argument of `Buddy.step`) and pull up short of it; going to the board had
  them standing on the player.
- A friend gets `ASSIST` on top of its motor up to `V_MAX` (12.2 m/s, 27 mph) and its `overload` is
  cleared every step, or it could never get back in front of a rider who did not wait. The
  player's board goes to 30 mph before the nose drops, so a player holding over 27 mph leaves them.
  Friends ignore tread rocks and roots (`sim.obstacles = false`) and their planned falls
  are a timer (`FALL_EVERY`), never near water; they still hit trees and cabins.
- A friend gets up without a fade: `Rider.endFall(seconds)` eases every joint from where
  the body lay to the riding pose. The player's own reset keeps the fade.
- Steering at a point on the line ahead settles on a circle inside the bend (the heading error
  that holds a turn is smaller than the angle the chord makes): a friend cut a 16 m bend by
  0.9 m at walking pace. `aimOffset()` in `physics.js` moves the aim point outward by what the
  bend's curvature calls for; friends and both autopilots use it.
- Friends' boards cast no shadows (11 draws each saved). Two friends cost about 48 draw
  calls and 62k triangles on Low.
