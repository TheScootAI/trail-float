# Owner decisions

Open questions put to the owner and the owner's answers, word for word, with what each changed. The feature docs
named in each entry have the detail; CLAUDE.md's Features entries carry the answers too.

## Owner decisions 2026-12-12

The owner answered four questions left open by earlier work (the answers verbatim, each as the owner gave it with
the question), and added one request about the points.

### 1. The mushroom grove in Cartoon and Pixar

The question: the grove turns every style but Low-poly to the Low-poly look; should Cartoon and Pixar turn too?
The owner: "Should Cartoon and Pixar also turn Low-poly in the mushroom grove? - No".

What changed: `main.js` `forest.tripTurn = KIT !== 'lowpoly' && !ART && !TUTORIAL` (`timeofday.js` `ART` is set for
Cartoon and Pixar only), and `cover.tripTurn` follows it. In Cartoon and Pixar the grove keeps the style's own trees,
rocks, stumps, logs, sky, haze and light; the trip's own things still come (the field's ground and flowers, the rainbow
tread, the mushrooms with their rainbow caps, the spores, the giants in their 'vivid' look, the animals, the talk).
Nothing of Low-poly's is built for them: no paper trees (`tripProtos`), no paper twins (`cover.buildTripTwins`), no
paper sky (`env.tripSky`), so `warmPrograms` compiles none of them and the kit is smaller. Original turns as before;
Low-poly as before (paper already). `tests/trip.test.mjs` "the live look" pins the source and "the grove turns to
Low-poly in Original only" loads each of the four styles (Original, Low-poly, Pixar, Cartoon) and checks the turn. `mushroom-trip.md` section 5.

### 2. The quick stop's slam and steering

The question: a dragging tail locks steering (`TAIL_TURN_*`); the quick stop's slam was left unlocked. Should it lock?
The owner: "Should the quick-stop slam lock steering? - Yes".

What changed: `physics.js` `slamLive` (the slam down past `QS_LOCK` 0.5 while the board still rolls over `QS_END`)
is a second onset of the tail-drag turn lock (`_tailTurn`): a little stick turns nothing, a hard one fills the same strain
and throws the rider (cause 'tail', `tailTurnFall`, `tailTurnSlam`; the HUD: "Tail slammed: no turning", the fall's line
"Turned in a quick stop — the slam locks it"). The quick stop still never falls by itself: with the stick still it brakes
to a stop as before; held at a standstill it locks nothing. Mirrored by `travelSign`; only with `tailDrag` (the player's
board), so the friends are bit for bit as before. Hill 13 (the quick stop stops on the face and the tail throws later) is
still pinned. A fall from turning in the slam is a 'tail' fall for health (the tail-turn bail's damage) but not a
face's: it starts again where it happened (no `faceTop` restart) and the friends say the ordinary line, not
`steepFall` (`chatter.js`: the crash event's `slam`). The game's own path (main.js `sim.quickStop = so.braking`):
steering never calls a quick stop off (only the button or a push forward does), so the lock holds. `tests/stepoff.test.mjs`
"the slam locks steering", `tests/chatter.test.mjs`. `step-off.md`, `tail-drag.md`.

### 3. A fall's cost in points

The question: Stoke's points only went up; should a fall ever cost points?
The owner: "Should a fall ever cost points? - Yes".

What changed: `stoke.js` `fallCost`: a fall (the player's `onCrash` while the points count: any cause, a pile-up too)
takes `FALL_SHARE` 0.1 of this ride's points, rounded, at most `FALL_CAP` 250 a fall, never below zero (a ride under 5
points loses nothing). Shown beside the points under the speed: "-37 pts", red. What was waiting to pay (a landing, a
skills pass) is cancelled as before. The best ride is the ride's points as they stand (`Odometer.bestWith`: a fall after
the peak takes its cost off the record too). Player only, game time, pure. `tests/stoke.test.mjs`. `stoke.md`.

### 4. Picking the mushroom checkpoint by hand

The question: Random never starts in a mushroom field; should the Start at "mushroom" kind stay pickable by hand?
The owner: "Should picking the mushroom checkpoint by hand stay allowed? - Yes".

What changed: nothing in code. Start at keeps the 'mushroom' kind; Random still leaves the fields out
(`randomStart`). `checkpoints.md`.

### The points under the speed

The owner (2026-12-12): "The points should be up under the mph so you know they are happening."

What changed: the points (`#pts`) moved from beside the distance (top left) to a line under the speed, top centre;
a rise pops the number (5 or more at once; the distance's single points a small tick), a fall's cost dips it red;
the points' changes ("+25 bonk", "+150 beam", "+12 berm", "+40 air", "-37 pts") show beside it for a moment
(`hud.pointsDelta`) instead of the centre toast. CSS only; reduced motion: a glow. `stoke.md`, `tests/hud.test.mjs`.

### Only the default art style for now

The owner (2026-12-12, verbatim): "just to be clear, we only need to worry about the default art style for any changes
right now. I am still undecided what to do with the other art styles right now so no need to be testing for those."

So changes are made, looked at and tested in Original (the default style) only; the other styles get no new work or
screenshots, but their existing tests must keep passing. Item 1 above stays minimal (Cartoon and Pixar simply do not
turn). (The Cartoon and Pixar grove screenshots in `mushroom-trip.md` section 8 were taken before this answer.)

## CLAUDE.md lines as they were before these decisions (2026-12-12, verbatim, for `tools/docs_diff.mjs`)

```text
| side trails / Stoke: points, odometer, finds | `side-trails.md` / `stoke.md` |
  - Sticks (gamepad AND the two on-screen touch sticks, one mapping in `Input._sticks()`): left stick up/down = speed, right stick left/right = steer, and **nothing else**. Sticks moving the camera was tried and rejected ("nuts"). `input.test`. Jump is Space, gamepad A (Cross) or the right trigger R2 ("make right trigger be jump"; "R2 should be jump. R1 should be lookback. I am using a PS5 comtroller"), never RB, and an on-screen button on touch screens (right edge, a little below mid-screen: the owner asked for it there; with Look (hold), Stop, Taunt: "how do i look back, stop, taunt, etc?"). Trick (the body varial): B / Circle, V, touch (Features). Stick steering is curved (`STEER_EXPO`) because the linear stick was "a tad too sensitive".
**Headless-testable core** (tests and autopilot depend on it) must not import three.js or touch the DOM: `{util,controls,adapt,ambulance,health,voiceslice,fpsmeter,course,timeofday,boardstyle,styles,menuflow,menumusic,volume,riderload,padnav,rumble,segments,stoke,pileup,chatter,tutorial,sectionload,checkpoints}.js`, `rider/{physics,buddy,idle,dims,ragdoll,stepoff}.js`, `world/{land,fauna,passersby,lakeplan,paper,treemetrics,sidewinder,skillplan,brushplan,slowplan,bermjumps,burnplan,tripplan,finds,meadowcards,vistaplan,sections,sectioncheck,sidetrailplan}.js`.
Must not break: never solid, never in the way; onewheelers hold `ONEWHEEL_SPEED` 32 mph.
Then "Have an option for the section selection for random so I can start at a random spot": Random, a new spot each ride (`randomStart`), never a mushroom field ("you should never start there.").
Then: "The foot off at a stop is great, but the rider steps off backwards and face forward, not foot forward.  Although if you want to leave that animation for Trooper and the Robot, it might be their signature moves?   Also, the stop button is good, but if I press that, it should be a hard slam of the back down to the ground and it will scrape like the downhill adjustments you are doing and it will stop faster because it has the motor and the drag stopping you.  Then the foot comes off right before it stops and you are so cool." Then "i meant left!   It is at the right distance though.  Just wrong side of the board.  And they should start in this position when the game starts.". Then "When riding switch and i hit stop the back foot needs to be the one to stop.  Right now it is making the front food slam down.": the trailing end and foot (`StepOff.end`).
See `stoke.md`.
```

2026-12-12, then: "Lock the other art styles for now.  Want anyone who might help test things to concentrate on the default one right now". Low-poly, Pixar and Cartoon are `status: 'soon'` in `src/styles.js` and their launch tiles are `disabled` with "soon" (`index.html`): no tap, `?style=` or saved pick can open them (`pickStyle` falls back to Original). To reopen one, flip both places (`tests/styles.test.mjs` holds them together). Nothing else about the styles changed.

### Moved: tutorial

Tutorial entry line in CLAUDE.md, word for word:

Then "for the bonk tutorial don't do the two quick rocks in a row, I had no idea what i was doing wrong.  Just do one rock at the first pole and one at the second pole to repeat.  On the explaination of nosedive, make the nosedive word in all caps.  Maybe less text in the explaination as that is a bit much.  I would start them facing away from the sun as it is a bit hard to see.  When they say ride the trail you should still be Pixie and michelle and then add rootbeer as a friend.  and that first ride should be in the daytime not sunset.  Add another part of the tutorial to explain how hitting a rock, log etc at speed will cause a wobble and how to stop it.".

Playground: "start pixie after the skill items so she can warm up more.  remove every other pole so they are spaced more.  And make the whole middle just dirt, no flowers or grass with some rocks, logs, skill items, etc.  For this tip, make the bold text just be: Play around in the skill park to get the hang of the controls.  Go ahead and record that line that is there for Michelle as well."; "yes I want to add some things to bonk and ride over in the middle as well"; "I wanted the trail around in a circle like you had it, but in the middle make it the darker dirt or green grass with no flowers or grass objects, just totally flat".

## Moved: Headlight (from CLAUDE.md, verbatim)
Then: "The race a little to hard now. ... Also the light is great. I think it needs to light the ground less and light the distance more. I was riding into the the sunset and the ground was all lit up, seemed like I would not be able to see the light there in that situation. It is good, just some tweaks.": a narrow beam aimed far out.

## Moved: Trail traffic (from CLAUDE.md, verbatim)
Then "The hikers are a bit too quiet now, bump up their chances of saying something a little bit." and "The first Karin, Hiker, ranger, etc should all say something the first time. that way people playing for the first time know there are voices." (`PASSER_SPEAK_CHANCE`, `FIRST_KINDS`). Rangers, Karens always ("The rangers should always speak"; `SHOUT_WAIT`).

## Grass, halved again (2026-12-17)
The owner: "it feels like you can really cut down the number of these grass objects by 50% and have the same effect but increase frame rate with less objects to render.  I don't mean in this one spot I mean over the entire map."

## Workshop, tuning above the colours and a loading screen (2026-12-17)
The owner: "Put the setting right above the color selection section.  And we need a loading screen for the workshop because it takes a bit to load now"

## Redwood on the left stick (2026-12-17)
The owner: "Lets try redwood being controlled all by the left stick.  Turning and speed.  Did we have it that way before?"
## The owner's hill (2026-12-17)
The owner, sending an editor section (`tests/fixtures/section-owner-hill-1809.json`): "i want to add this hill here like this". Laid on every ordinary ride as the game's own built-in section (`sectionload.js` `OWNER_HILL`, `?ownerhill=0` without it): `docs/features/owner-hill.md`.

## Moved from CLAUDE.md (2026-12-21, verbatim): superseded by one-stick Redwood
- **Redwood (Easy) steers from anywhere on the touch screen** ("When in redwood mode there should only be the right stick for turning no matter where i touch. On the phone i tend to grab in the middle and sometimes it is the left stick and i can't turn"): superseded: touch splits as in Skyline (`steerOnly` unused).
