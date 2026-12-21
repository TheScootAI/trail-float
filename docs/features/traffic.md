# Trail traffic

The full write-up, moved verbatim from CLAUDE.md (its "Features" entry there keeps the rules that must not break). Paths are from the repository root.

Hikers, mountain bikers, kids, other onewheelers, rangers and a Karen: sparse, seeded encounters, never solid, keeping to their lanes; their lines are recorded.
Code: `world/passersby.js` (logic), `world/folk.js` (models), `world/traffic.js` (drawing); `tests/passersby.test.mjs`, `tests/chatter.test.mjs`.

**Trail traffic** (the owner: "Add mountain bikers randomly on the trail both coming and going.
And then have other onewheelers just sending it full throttle on the track and hooting and hollering
as they go by us. Both coming at us and passing us sometimes." / "Add hikers as well", then kids on
bikes, park rangers and a "Karen" hiker; `world/passersby.js` decides, `world/folk.js` is the models
and poses, `world/traffic.js` draws; pinned by `tests/passersby.test.mjs` with
`tests/passersby-harness.mjs`, and the shouts and greetings by `tests/chatter.test.mjs`). Nothing is
downloaded but their voices (eight sprites, about 0.9 MB, after the title screen: see Voices).
- **Who** (`KINDS`): hikers (1.15 to 1.5 m/s, 1 to 3, packs, three hats, a pole sometimes; a
  quarter of the groups led by a **Karen**, `P_KAREN`: visor or sun hat, fanny pack, arms crossed,
  scolds instead of greeting), mountain bikers (5.5 to 8.5 m/s, 1 or 2), **kids on bikes** (3.2 to
  5.5 m/s, 3 to 5 in a loose bunch with one lagging, drawn at 0.6 to 0.7 the size), other
  **onewheelers** (`ONEWHEEL_SPEED` 14.3 m/s, 32 mph, 1 or 2, flat out: see "Onewheelers hold 32 mph"
  below), and **rangers** standing by the trail.
  Director weights: hikers 0.3, bikers 0.3, onewheelers 0.25, kids 0.15.
- **The director**: every `ENCOUNTER_EVERY` 20 to 70 s of riding (seeded: the same ride gives the
  same traffic), at most `MAX_ALIVE` 2 at once, and its clock only runs once the player is past `START`
  400 m of z. `oncoming` starts 140 m of trail up the trail, `ahead` (a group going your way, only
  if you are 2 m/s faster than it) the same, `overtake` (only if you are 1.5 m/s slower) 85 m
  behind; walked further while within 75 m on the ground of any rider (a switchback's other leg);
  refused if the next 260 m of its way (the way it travels, `_pathOk`) or the 60 m behind its start
  has a bridge or water within 2.6 m of the centre line. (Until 2026-12-03 `_pathOk` walked the 260 m
  the wrong way, away from the player, so an oncoming onewheeler could start 60 m from a long bridge's
  deck with the player on it; at 32 mph it could not stop short and crossed it: `longbridge.test.mjs`.)
  Removed 150 m of trail past the player and 70 m away on the ground, or 320 m away whatever.
  A jump of the player of more than 40 m (respawn, teleport) clears everybody.
- **Standing by the trail** (`postAt(k)`, pure, one per `POST_CELL` 600 m of z at most): a ranger
  (`P_RANGER`, a park truck beside one about half the time, where there is room) or a hiker waiting
  to tell you off (`P_WAITING_KAREN`). 3.5 to 3.8 m off the centre line, facing the trail; never
  before 420, within 25 m of trail of a bridge, within 6 m of water, 20 m of a cabin, 8 m of a
  landmark or in its cut, 2 m of a sign post, 40 m of a lookout, on a slope over 0.5, or where the
  trail bends tighter than 18 m within 25 m, from 45 m before a steep drop to 25 m after it, within 20 m of a pump track or 6 m of its circuit. The owner asked for a third fewer rangers: `P_RANGER` 0.37
  (was 0.55; the code comment says one per 3.8 km); waiting Karens keep their old roll band,
  `KAREN_FROM`. Counted 2026-11-29 with `postsBetween`: in z 0 to 31200 (43.4 km of trail) 10
  rangers (one every 4.3 km, 4 with a truck) and 11 waiting hikers; in z 0 to 100000 (151 km)
  51 rangers, one every 3.0 km. (The earlier "22 rangers in 44 km" was before the cut.) Set up 50 to 210 m ahead, out of sight, and not where a trunk is.
- **Karens keep apart** (the owner, 2026-12-05: "Make sure karins are not to close together.  Had two within 100m of each other"): no two Karens within `KAREN_GAP` 600 m of trail, either kind. Waiting ones: `karenPostKept(k)` (pure, a function of the cells: a waiting Karen goes when an earlier cell's that stays is within the gap; `postAt` itself is untouched, `skillplan.js` reads it; `_posts` sets up only the ones that stay, and not one near a group Karen of this ride). Group ones: `begin()` keeps each Karen's trail s in `karens` (cleared by `newRide`) and, when the `P_KAREN` draw (still made, so nothing else moves) falls within the gap of one of those or of a staying waiting Karen, the group is led by an ordinary hiker (`stats.karenThinned`). A forced `opts.karen` is not thinned. z 0 to 31200: 10 waiting Karens, all stay (the nearest are 760 m apart); to z 100000: 23, 22 stay.
- **Lanes and passing**: everyone is a point (s, d) on the trail moving `dir * v` metres of trail
  (`trailAhead`). Oncoming and overtaking traffic keeps to the player's LEFT (oncoming people keep
  to their own right; overtakers pass on the left), a group being caught to the right; lanes right on the edge of the
  tread (the owner: "the hikers and what not should be right on the edge of the trail"): hikers
  1.25 m (the tread's half width is 0.8), bikers, kids and onewheelers 1.35 to 1.4, overtakers
  1.9 so they clear the player, rangers and waiting hikers 1.9 to 2.3 (`POST_LANE`) (the friends ride at 0.55 +- 0.2). A sideways solver (`_solve`, every
  0.06 s) takes the free d nearest the lane: free of everyone it will meet within 3 s by `CLEAR`
  1.5 m, of water, sign posts, cabins, landmarks, lookout rails and (in the game) trunks, looked
  up 2 + 1.2 v metres ahead. It brakes if nothing is free; the last word is a sideways push to
  `RIDER_SPACE` (buddy.js). Passers-by met earlier have the way (later ones dodge them, never the
  reverse, so nobody dodges in circles). Kids follow their leader's line loosely and close up when
  anyone is within 45 m. On a busy trail one may go round on the other side (measured: a few per
  cent of passes); never closer.
- **Bridges are one at a time**: within 1.5 m of a deck only |d| <= 0.95 is free; anyone moving
  brakes to a stop short of a bridge while any rider is within 70 m (`bridgeAhead`), then crosses
  in the middle. **Bends**: `bendLimit(s, dir, grip, brake)` looks 36 m of trail the way it is
  going (physics.js `trailSpeed` only looks toward +s); a bike is under 6 m/s at every hairpin
  apex, kids slower; onewheelers do not slow for bends at all (`steady`, below). **Steep drops** (`steepLimit`): everyone on wheels rolls the face at 3.2 m/s, down it or up it, braking in time (`steepAhead`). Bikes slow uphill (to 0.45) and ease to 0.8 passing people.
- **Reactions**: a hiker steps out to 2.5 m and stops, facing you, when a rider is within 26 m and
  closing, waves, and walks on when everyone is 8 m past (or 7 s). Greetings at 14 to 22 m (one
  subtitle per encounter, the leader's), a bike bell at 26 m behind you before "On your left!",
  whoops from onewheelers at 22 m. A ranger shouts once within 25 m, a Karen within 16 m (re-armed
  45 m away), points and jabs at you, and turns to watch you go by; nobody chases. A onewheeler's hoot
  starts `HOOT_LEAD` 1.4 s of closing speed before it meets you, 22 m at least and `HOOT_MAX` 36 m at most
  (inside `HEAR_DIST` 40, or main.js plays the stand-in): oncoming at 32 mph you close at up to 27 m/s.
- **Shouts go through chatter.js** (`{ type: 'shout', event: 'ranger' | 'karen', variant, text,
  label, from, dist }`, `STRANGER_EVENTS`, speaker `'stranger'`): one speaker at a time with the
  friends, heard only within `HEAR_DIST` (measured when due), cooldowns 20 s (ranger) and 12 s
  (karen). **Every spoken line is in `SHOUTS` in passersby.js**: the recording step reads those
  exact words. A recording is looked up under its own voice id, `STRANGER_VOICE` (`parkranger.ranger[variant]`,
  `karen.karen[variant]`: not `ranger`, which is a rider character). **They are recorded**
  (`parkranger.mp3`, `karen.mp3`, loaded on every ride: see Voices) and `main.js shout()` plays them
  with `Sound.say` under the subtitle `Park ranger: "..."` / `Hiker: "..."`; while a sprite is not
  decoded (or failed) the line returns `synth: true` and `Sound.passer('shout' | 'scold')` stands in.
  Change a line in `SHOUTS` and its take must be recorded again (`tests/chatter.test.mjs` compares the texts).
  **The greetings and hoots are recorded too** (`LINES` in passersby.js, who says what below; the
  voices in Voices). One line an encounter, the leader's: the `cue` event carries `voice` (one of
  `PASSER_VOICE[kind]`, picked by the leader's `look0`, so no extra rng draw and one voice for the
  group: hikers a woman or a man, kids a girl or a boy), `mode` (the list it came from: a mode with no
  list of its own reads `oncoming`) and `variant`. They cannot wait their turn (gone in a second), so
  they are not queued: `chatter.greet(cue)` returns the recording if that voice has decoded, the
  variant's text matches and nobody is talking, and marks the speaker busy (friends wait, then the
  usual quiet gap); `main.js` plays it with `Sound.say` (within `HEAR_DIST`) under `Hiker: "..."`.
  Otherwise, as before: the synthesised cue and a subtitle only if none is showing. Followers' noises
  and the biker's bell stay synthesised. Who says what is `LINES` in `passersby.js` (a copy in `docs/voices.md`). Change a line in `LINES`
  and both of its kind's voices must be recorded again (`tests/chatter.test.mjs` compares every list).
  The synthesised stand-ins: `Sound.passer` (`whoop`, `yeehaw`, `hey`, `call`, `kid`, `bell`): a
  sawtooth through two vowel band-passes with a rise-fall contour and vibrato, a Doppler ratio from
  the closing speed, panned, low-passed with distance, through `duckBus`, `PASSER_GAP` 1.1 s apart.
  `tools/soundlevel.cjs` (`passers`): from 8 m at 7 m/s every cue lifts the mix from -18.0 to at
  most -17.0 dBFS, peaks 0.42 to 0.52 (the mix alone 0.44); a bell lifts the part over 2 kHz by
  about 4 dB for a moment (`soundlevel.cjs` does not play the recorded shouts). **Nobody has heard any of it.**
- **Models** (`folk.js`, a `FolkKit` on critters.js `Kit` that also records a part per vertex):
  hiker 876 triangles, 19 bones (three hats, a visor, pack, fanny pack, clipboard, pole: scaled
  to nothing when not worn), walk cycle by distance walked (1.45 m a stride), wave, point, arms
  crossed; bike 1416 triangles, wheels and cranks turning by distance, legs solved onto the pedals
  (two-bone IK in the bike's plane, `legTo`); onewheeler 828 triangles: board and a rider in a low
  regular stance, arms out (the friends' full rider is 28 meshes, 7k triangles and 67 draw calls
  with board and shadows: tried first, far too heavy); truck 268 (flat-shaded boxes). Clothes are
  four colours per person written after the bones in the texture row (`aPart` 1 to 4: shirt,
  trousers, hat or helmet, pack or frame). Rangers khaki and green; Karens pastel.
- Cost (draw calls, triangles, microseconds; software GL): `docs/measurements.md`, "Trail traffic".
- `traffic.update` must call `camera.updateMatrixWorld()` before culling (after an unrendered `__tf.run` the camera matrix is stale). Lessons from building it (history): `docs/lessons.md`, "Trail traffic".
- Not verified: anything heard, frame rate on a phone. Screenshots: hikers, bikers and kids both
  ways, onewheelers both ways at the moment of passing, a biker below a mountain hairpin, a ranger
  with his truck, a Karen (see the playtest skill, "Trail traffic").
- **Only some passers-by greet** (the owner: "No need for everyone who we pass to say something."; then
  "The hikers are a bit too quiet now, bump up their chances of saying something a little bit."):
  `PASSER_SPEAK_CHANCE` per kind, hikers and kids 0.375 (was 0.25), bikers and onewheelers 0.25, of encounters speak (decided at `begin` from `Passersby.srng`, its own
  seeded stream, so nothing else moves and the same ride gives the same speakers), never two different
  encounters within `PASSER_GAP` 25 s of riding, and each person greets once (`a.said`). A quiet
  encounter makes no cue at all, except a kid's bell. `force()` (debug hook) speaks unless `speak: false`.
  The rangers' and Karens' scolding shouts are a separate system with their own cooldowns and are
  unchanged. Measured over a 900 s autopilot ride with an encounter every 4 to 10 s: 10 greetings in
  84 encounters (12%; before, every encounter greeted). `tests/passersby.test.mjs`. After the hikers' raise
  (2026-12-02), sixteen 30-minute rides at the real cadence, the player stopping, crawling and at 6.5 to 9 m/s:
  hikers spoke in 19 of 113 encounters before (17%), 18 of 91 after not counting the first hiker of each ride
  (20%), 34 of 91 counting it (37%); kids 13 of 64 (20%) -> 17 of 64 (27%) and 33 with the firsts; bikers and
  onewheelers unchanged at about 23%. The chance is not all that gates it: `PASSER_GAP` 25 s (the firsts
  take it too) and encounters that go before they are met.
- **Onewheelers hold 32 mph** (the owner: "The NPCs that pass by on the onewheel need to maintain like
  32mph even around corners so they take off. I was able to keep up and even get ahead of him and since he
  looks bad, it is not great."). Before, three things let you keep up: their speed (11.2 to 12.4 m/s, 25 to
  28 mph, under the player's 30), `bendLimit` (grip 2.9 to 7.5 m/s^2: about 6 m/s at a hairpin apex, 3.8 to 8.4 m/s
  measured through the first mountain's switchbacks) and a start at 0.95 of it. Now `ONEWHEEL_SPEED` 14.3 m/s
  (32 * 0.44704), `steady: true` (no bend limit: they whip round hairpins; the lean is visual, clamped at 0.5 rad),
  a start at full speed, `accel` 4 (was 2.6) back up after a brake. What still slows one: a steep drop's face
  (`steepLimit` 3.2 m/s, kept: everyone rolls it), a bridge held for a rider, and anyone in its way that it
  cannot get round (the traffic rules). An overtake is now possible while the player is under 12.8 m/s (was
  9.7). Two solver changes, onewheelers only (`steady`; the other kinds are as they were): it also tries the
  other side (-0.6, -1.0, -1.4 m, scored worse), since a berm jump's dirt can shut a lane's whole side
  (`jumpDirtDistance`: with own-side candidates only, an agent there stood still for good, found at z 4972;
  the other kinds still can, a known gap), and it dodges anyone within its braking reach ahead (2 + 0.9 v m,
  `_meets(..., reach)`), not only who it meets within `MEET_TIME`: closing slowly on the friends at 32 mph it
  braked for one in its lane it never tried to go round, and stayed behind the group. A forced one (`force()`
  skips the director's checks) in a brush run still waits behind the riders: only the tread is free there.
  `tests/passersby.test.mjs` ("hold 32 mph"): over the first mountain's hairpins and ordinary bends, both
  ways, never under 14.0 m/s more than 8 m from the player, never within `RIDER_SPACE`, and once by, the gap
  only grows; with the two friends and the player at 25 to 28 mph it gets by all three within 25 s and is
  not caught again.
- **The first of each kind speaks** (the owner: "The first Karin, Hiker, ranger, etc should all say something
  the first time. that way people playing for the first time know there are voices."). `FIRST_KINDS` hiker,
  biker, kids, onewheel, ranger, karen (a Karen-led group counts as karen, not hiker): the first encounter
  of each in a ride whose recording is loaded (`Passersby.voiced(key, voice)`, main.js asks
  `chatter.hasVoice`; headless: always) speaks whatever its draw said and regardless of `PASSER_GAP`; its cue
  or shout carries `first`. Decided in `_cue` (and at the shout), not at `begin`. main.js sends a first
  greeting to chatter.js as `{ type: 'greet' }` (not `greet()`, which drops it when someone is talking): it
  waits up to `FIRST_WAIT` 4 s for the speaker to be free (no QUIET gap, no cooldown; one speaker at a time
  still), within `HEAR_DIST`; a first shout likewise skips its cooldown and waits 4 s. Not heard by then
  (out of earshot, a higher priority line, no recording): its key goes into `chatter.missed`, main.js hands
  it to `passersby.rearm(key)` and the next of that kind is first. `Passersby.newRide()` (main.js beside
  `hud.newRide()`: Ride, Ride again, a Start-at pick while paused) clears it; `clear()` (a respawn, a
  teleport) does not. `tests/passersby.test.mjs`, `tests/chatter.test.mjs`.

Owner (2026-12-03): "The rangers should always speak.  i would rather have less of them if we need than have them be quiet.  Same with Karins.  If there are to many Karins or Rangers yelling I will tell you to reduce them." A ranger's or Karen's shout (`chatter.js` `shout`, `always`) has no cooldown and no quiet gap and waits `SHOUT_WAIT` 8 s for a free moment; fewer of them is the knob (`P_RANGER`, `P_WAITING_KAREN`), not quieter ones.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "Add mountain bikers randomly on the trail both coming and going. And then have other onewheelers just sending it full throttle on the track and hooting and hollering as they go by us. Both coming at us and passing us sometimes."; "Add hikers as well"; "the hikers and what not should be right on the edge of the trail". Sparse, random, never solid, never in the way: life on the trail, not obstacles.
- **Tuned by the owner**: "The hikers are a bit too quiet now, bump up their chances of saying something a little bit." and "The first Karin, Hiker, ranger, etc should all say something the first time. that way people playing for the first time know there are voices." (so a first-time player learns there are voices); "The rangers should always speak"; "Make sure karins are not to close together.  Had two within 100m of each other" (`KAREN_GAP` 600 m).
- **Onewheelers hold 32 mph** (the owner's "The NPCs that pass by on the onewheel need to maintain like 32mph", in CLAUDE.md): a passing onewheeler that could be caught looked bad.
- **Tried and rejected**: a full rider model (board and shadows) for passers-by, far too heavy; and fenders on their boards (the owner: no onewheel has a fender).

## Origin (moved from CLAUDE.md)

- Other people on the trail (decision): hikers, mountain bikers, kids on bikes, other onewheelers both ways; rangers and a "Karen" hiker who tell you off: sparse, random, never solid, never in the way. Their lines are one table (`SHOUTS` in `passersby.js`), the recordings made from that text.

## Rules that must not break (moved from CLAUDE.md)

Must not break: never solid, never in the way; onewheelers hold `ONEWHEEL_SPEED` 32 mph (`steady`); lanes at the tread's edge, oncoming and overtaking on the player's LEFT; shouts go through `chatter.js` (one speaker at a time) from the `SHOUTS` / `LINES` text the recordings were made from.

Moved from CLAUDE.md 2026-12-03, full text: Must not break: never solid, never in the way; onewheelers hold `ONEWHEEL_SPEED` 32 mph; lanes at the tread's edge, oncoming and overtaking on the player's LEFT; shouts go through `chatter.js` from the `SHOUTS` / `LINES` text the recordings were made from.


Moved from CLAUDE.md 2026-12-03, full text: Must not break: never solid, never in the way; onewheelers hold `ONEWHEEL_SPEED` 32 mph; lanes at the tread's edge, passing on the player's LEFT; shouts go through `chatter.js` from `SHOUTS` / `LINES`.

Speed scale (2026-12-04; the owner: "Hikers, animails, bikers, should not be faster.  Other onewheelers would be so they pass by us."): people on foot, kids and bikers live on the wall clock, the other onewheelers on the riders' (`Passersby.pace`, set by `main.js`; `step` takes wall seconds and the riders' speed over the ground). Details and numbers: `speed.md` "Feel pass".

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Trail traffic":

```text
(the owner: "Add mountain bikers randomly on the trail both coming and going. And then have other onewheelers just sending it full throttle on the track and hooting and hollering as they go by us. Both coming at us and passing us sometimes."; "Add hikers as well"; "the hikers and what not should be right on the edge of the trail".) `world/passersby.js` (logic), `world/folk.js`, `world/traffic.js`; `tests/passersby.test.mjs`, `tests/chatter.test.mjs`.
```

## No fender (2026-12-12)

The owner, 2026-11-29: "Get rid of the fender on the onewheel. Real riders don't use those". The player's and the friends' boards (`rider/board.js`) never had one after that; the passing onewheelers' kit (`folk.js` `onewheelKit`) still drew an arc over the tyre as part 4. It is gone (a few dozen fewer triangles a stranger, the colour slot is unused: `traffic.js` `_palette` passes a plain dark fourth colour). `tests/passersby.test.mjs` fails if any part-4 vertex comes back.

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Trail traffic
(the owner: "Add mountain bikers randomly on the trail both coming and going. And then have other onewheelers just sending it full throttle on the track and hooting and hollering as they go by us. Both coming at us and passing us sometimes."; "Add hikers as well"; "the hikers and what not should be right on the edge of the trail".) `world/passersby.js` (logic), `world/folk.js`, `world/traffic.js`; `passersby.test`, `chatter.test`.
Then (quotes: `decisions.md`): hikers speak more, first of each kind always (`FIRST_KINDS`); rangers, Karens always (`SHOUT_WAIT`).
Then (2026-12-05): "Make sure karins are not to close together.  Had two within 100m of each other": `KAREN_GAP`.
Details: `traffic.md`.
