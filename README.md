# Trail Float

Ride a onewheel in third person along endless singletrack through a procedurally
grown forest. Built with [three.js](https://threejs.org) and Vite; no game engine,
no physics library.

Play it: https://thescootai.github.io/trail-float/ (once GitHub Pages is enabled, see below).

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # every headless test (about 16 minutes): ride feel, steering, jumps, the world and every trail feature, friends, wildlife, traffic, voices, the docs
npm run build    # static site in dist/
```

Node 22 or newer. For one change run just its tests, `node tools/testsum.mjs <name>`; `--quick` runs all but the slow ones (about 4 minutes).

### GitHub Pages

`.github/workflows/pages.yml` builds and publishes the game on every push to `main`.
Enable it once under Settings → Pages → Build and deployment → Source: **GitHub Actions**.
If the site shows "Could not load the game", Pages is set to "Deploy from a branch" and is
serving the source files: switch the source to **GitHub Actions** and re-run "Deploy to GitHub
Pages" in the Actions tab.

The title screen shows the build id (short commit). It waits for the ground and tree textures and
every character on the ride; the undergrowth props and the voices arrive after the menu is up
(download sizes: `docs/features/memory-budget.md`). A service worker (`public/sw.js`) keeps every
file it has seen on the device, so a later visit downloads only the page and a small list of file
hashes, a visit after a publish only the files that changed, and the game opens offline once it
has been played. `?nosw` switches it off.

Memory wins (`src/memwins.js`): once on the GPU, the characters' decoded pictures, the sign
atlas's canvas and the grown trees' geometry arrays are let go (about 120 MB of CPU copies on a
ride with two friends), and a WebGL context the device takes away (a phone or iPad short of
memory) is refilled from what is kept: the ride pauses, "Graphics restored" shows, and nothing is
drawn blank. `?memwins=0` turns all of it off for a comparison; the build line says `memwins`
when it is on.

### On a phone

Sound starts when you tap **Ride** and plays even with an iPhone's ring/silent switch set to
silent; if you hear nothing, turn the volume up with the side buttons. The music starts with your first tap on the start page and plays on through the title screen and the Workshop (a relaxed looping instrumental made with ElevenLabs), faded out when you ride; `?music=0` turns it off, `?music=<n>` scales its level. There is no sound on / off
button: the **Volume** slider on the Settings step (so also on the pause screen) sets the master
volume, 0 to 100%, saved on the device (drag it, or left / right on it with the arrow keys or a
controller; `?volume=0..1` for one visit).

On an iPhone, Safari's bars cannot be hidden by a web page: tap **Share**, then **Add to Home
Screen**, and open Trail Float from the new icon to play full screen in landscape (the launch page
reminds you). On Android, iPad and desktop the title screen has a **Full screen** button instead.
Held upright, the launch screen and the first title step ask you to turn the phone sideways.

## Controls

The same list is in the game: **Controls** on the title screen's last step (and paused).

| Input | Action |
| --- | --- |
| `W` / `↑` | Lean forward: accelerate |
| `S` / `↓` | Lean back: brake, then ride switch (just as fast backwards) |
| `A` `D` / `←` `→` | Carve left / right. In the air, steering harder than you took off with twists the board: land crooked and you bail (the faster you go, the smaller the angle that does it) |
| `Shift` | Gentle lean |
| `Space` | Jump: letting go is the jump. Hold it to preload (the rider sinks lower and lower) and let go as the wheel meets a rock or root to bonk off it for real air (a little less over 16 mph), more the longer you held (full at 0.6 s); push forward as you let go for a boosted bonk. Let go at the lip of a kicker or drop for more air; pull back as you land to stick a hard landing. A quick tap is a small hop; the jump never does a trick |
| `V` | **Trick**: a **body varial** in Skyline (gamepad B / Circle, the touch **Trick** button): the body spins half a turn over the board (moving on the ground, with a small hop; in the air, as you fly) and you land in switch stance with the left stick reversed, so pull it the other way to keep going (over 2 mph, keep leaning the old way and you go down). Nothing in Redwood (`docs/features/body-varial.md`) |
| `C` | Next camera view: Closest, Normal, Far, Farthest (kept on the device; a press also drops any zoom) |
| Mouse drag / wheel | Look around / zoom |
| `B` (hold) | Look behind: the camera cuts to the front of the board looking back, and straight back when you let go |
| `X` | Quick stop and step off: moving, the tail slams down and scrapes while the motor brakes (about 1.8 s from 25 mph, never a fall by itself; the slam locks the steering like a dragging tail, so steer hard in it and you go down) and the front foot comes off just before the board stops; stopped, steps off at once; off, press again (or push the stick) to step back on. Stood still for a moment, every rider steps off by themselves, front foot down on the heel side, hands on hips (Trooper and Bolt: beside the nose, their own move); every ride starts that way (`docs/features/step-off.md`) |
| `G` | Taunt the friends: they say so and race you at their own pace (22 to 25 mph in Redwood, 25.5 to 28.4 in Skyline, where one behind you rides flat out to catch up; slower in the bends, a short burst to 29 mph when you close in), all out: nobody stops for a steep, and they ease only at a drop's lip and in a boulder garden. If you go down they ride on, and you have to catch up. Press again and they are friendly again. Every ride starts friendly; solo, nothing (`docs/features/taunt.md`) |
| `R` | Reset onto the trail |
| `P` / `Esc` | Pause: back to the title screen |
| `U` | mph ↔ km/h |
| `F` | Frame-rate readout (also the **FPS** button in the pause menu; it always starts off; shows real frames per second, the worst frame, `30 Hz pace` if the browser caps frames at 30, and the CPU ms per frame split into world / game / draw with a CPU-bound or GPU-bound verdict: `docs/features/webgpu-proto.md`) |
| Touch | Two on-screen sticks: left thumb up/down speed, right thumb left/right steer (out of health, lying on the ground, drag anywhere to look around). On the right edge the round **Jump** button with **Look** (hold) above it, **Taunt** up-left (with friends), **Stop** (quick stop, step off) down-left and **Trick** (Skyline) below; top right **Pause** with **Cam** (the next camera view) beside it. The same in both control modes |
| Gamepad | Left stick up/down speed, right stick left/right steer; sticks never move the ride's camera (out of health, lying on the ground, the right stick looks around). A (Cross) or R2 jumps (hold to preload); B (Circle) is the Trick button (Skyline: a body varial); the triggers are not speed. Hold RB (R1) to look behind. LB (L1) taunts. X (Square) quick stop / step off. Start pauses, Y resets. D-pad ← → the next / previous camera view, ↑ ↓ one view closer / farther (no wrap) |
| Gamepad in the menus | D-pad or left stick moves the ring, A selects, B goes back, LB / RB change steps, Y opens the Workshop, Start rides (or resumes). Workshop: right stick looks round, LT / RT zoom. Ride over: B Menu, Start Ride again. Arrow keys, Enter and Backspace move round the menus too. It rumbles for bonks, landings, knocks, rut kicks, the pushback pulse and buzz, a speed wobble, falls and the ambulance |

## The title screen

The **launch page** comes first, before any of the game downloads: **Let's Float!**, or **Learn to ride**
(a short lesson). There is no art style pick: the game is in the Original look.

Then four steps (tabs jump to any; Back and Next walk them; a returning player opens on the last,
so riding is one tap; `?step=1..4`):

1. **Rider**: Rootbeer (the default), HowLau, Michelle, Trooper, Gent, Bolt, Ranger, Pixie or the
   built-in mannequin. Trooper and Ranger ride goofy (right foot forward).
2. **Friends**: any of the other riders (HowLau and Gent unless you pick others), or **Solo**.
   **Riders collide** (off by default; `?collide=1` / `0`): on, riders who are up are solid to each
   other, so passing takes room. Only the boards and feet count (elbows and arms brushing do not),
   and only from about 3 mph closing: from there it is a bump (you lose speed, they gain it, both of you
   rock a little); ride into one 7 mph faster than them and you both go down (a pile-up, health as a
   pile-up); jump over them and nothing happens. Friends steer out round you to pass, or hang back until there is room
   (`docs/features/pileups.md`). From a stop (a new ride, a respawn) each friend waits its own random 0 to 5 s before setting off; a taunt ends the wait (`docs/features/friends.md`).
3. **Settings**:
   - **Controls**: **Redwood (Easy)**, the default for a new game (a saved pick wins), is Skyline's
     controls with a 25 mph top speed: no nosedive, and rocks and roots never start a speed wobble.
     **Skyline (Advanced)** is the full set: pushback from 22 mph, the nose drops from 30.
   - **Detail**: Low, Medium, High, Ultra (High unless you pick another; Low turns off anti-aliasing,
     bloom, light shafts and ground parallax). If the device cannot hold the preset the game sheds
     load by itself, effects first and sharpness last, and remembers what worked. On a touch screen
     Ultra is leaner (about 2.2 million pixels at most, a 3072 shadow map, ground plants to 64 m;
     `?touch=0` / `1` to compare). The forest thins away from the trail (`?thin=0` keeps every tree),
     crowded trees beyond 6 m of the trail are thinned (`?crowd=0`), and low branches reach over the
     trail only here and there (`?overhang=0`: everywhere).
   - **Start at**: **Start** (the trailhead), or a checkpoint a little before a trail feature: ruts,
     a long steep, a grand hill, a steep drop, a berm, a berm jump, a pump track, a flow section, a
     ford, boulders, a trail split, a brush run, a burnt forest, a mushroom trip, skills, a mountain, a vista, a long
     view, the ring world (a test: an enormous band of land standing up into the sky, there only on a ride started at it; the riders reckon they are seeing things again, and the trail goes into a wood of its own before the ring is gone), the Sidewinder, a great lake, a long bridge or a landmark (arrows pick the kind, **Next**
     the next one along; `?start=ruts:2`, `?z=` metres). **Random** (right after Start, `?start=random`)
     draws a random checkpoint (never at a mushroom field or the ring world), a new one for every ride; its **›|** draws again. A new visit starts at the trailhead.
   - **Time**: **Day** (tagged Easy) or **Sunset** (tagged Harder: golden hour through the trees, a
     low orange sun ahead, long shadow stripes across the trail, shafts of lit haze; `?time=sunset`),
     with FPS and Full screen. A change of preset, time or ride reloads the page and comes back here.
4. **Let's ride!**: a summary of the picks (tap one to change it) and the big button. Paused, the
   same screen comes back with **Resume** on every step. **Times** opens your segment times,
   **Controls** every control (the controller in its own button names, the keyboard, the touch
   screen; the one in use first).

The picks are remembered on the device (not the frame-rate readout). Nobody starts as a mannequin:
the title screen waits for every character on the ride, and a switch shows a stand-in in the
character's colour at once while the others download in the background.

**Learn to ride** (the launch page, the last step, or `?tutorial=1`) is a short lesson in a big
empty field of its own, always by day in the Original look. You ride Pixie; Michelle holds both
your hands to get you started, then rides alongside and talks you through stepping on, steering,
stopping and the quick stop, bonking, the speed wobble, looking back and the taunt, and pushback
(the game pauses at the first buzz to explain it; ride on until you NOSEDIVE). No score, no health.
Then a little **playground** on the field: a dirt loop with slalom poles and skills timber round a
flat middle with rocks and roots to bonk, as long as you like. **Ready for the trail** asks Redwood
or Skyline and starts a daytime ride as Pixie with Michelle and Rootbeer in that mode, kept as your
control mode (`docs/features/tutorial.md`).

**Workshop** (top right of the title screen, also when paused): your board up on a workbench,
resting on its tail bumper, modelled in high detail (`docs/features/board-model.md`). Drag to look
round it, pinch or scroll to zoom, and pick the colour of the **rail guards** (Rider keeps your
character's own) and **bumpers** (black by default); only your board changes. Black and White
are open from the start; every other colour is padlocked until you find it on the trail (tap a
locked one for a hint; `?unlockall=1` opens them all). **Board tuning**:
**Pushback warning** (the buzz and rumble near the nosedive; off: silent) and **Board sensitivity** (Gentle, Normal, Quick, Sharp: how much the right stick steers; Normal is the default). The right stick steers by left / right only; up or down does nothing.

## Riding

**The board** is tuned to a Onewheel GT-S. Pushback begins at 22 mph (the HUD says so and a gamepad
gives a firm pulse; the board makes no sound there); from 28 mph comes the haptic buzz, a pulsing
motor buzz that builds over 3 mph; past 30 mph on the flat (32 downhill, 28 uphill) the nose drops.
Full lean gets you to 25 mph in a few seconds and on to 30 only with a long stretch of it. Ease off
when it buzzes. You hear the warnings, and feel them through a gamepad's rumble or an Android
phone (iPhone Safari lets no web page vibrate).

**Speed scale**: the world plays 1.25 times faster than the clock (1.5 was tried and was too fast);
a jump, a fall, the animals, the hikers and the bikers keep the wall clock, the other onewheelers
ride the world's pace so they still pass you. Every number on the HUD and every threshold is
unchanged. `?speedscale=1` is the old pace, `?speedscale=1.35` (0.5 to 3) tries another and is
remembered (`?speedscale=default` forgets it); the build line shows a pace that is not the default
(`docs/features/speed.md`).

**Camera lag**: the chase camera follows a smoothed heading, slower at walking pace, so weaving
through boulders no longer jerks the view about; turns at speed still show the way ahead.
`?camlag=0` is the old camera, `?camlag=2` (0 to 4) lags more and is remembered (`?camlag=default`
forgets it) (`docs/features/camera-lag.md`).

**Health**: the heart under the battery starts every ride at 100%. Every fall costs some, more the
faster you were going (a splash or the bushes hardly any, a hard landing by how hard you hit); ride
clean and it slowly comes back. A nosedive at 30 mph or more costs 60 to 78 at once, so a second one
ends it; five to seven falls at 15 to 20 mph will too. Run out and the ambulance carts you off
(lights and siren; the ride is over: Ride again, or the menu). `?health=off` turns the damage off.

**The HUD**: speed top centre; top left the segment timer, battery and distance, health, and your
top speed this ride and best ever on this device (TOP / BEST; a new best gets a note). The battery
gives about 20 miles cruising at 18 mph (faster is less). What people say shows as a subtitle.
On a TV or big monitor the HUD scales up with the screen (1x on phones, up to 2.5x at 4K); so do the launch page and the title-screen menus (1x on phones, 1.6x at 1080p, up to 2.8x at 4K). No onewheel in the game has a fender, the strangers' included.

**Segment times**: each place on the trail ("Mountain 2", 520 m of map each) and every long steep,
grand hill, rut section, flow section, boulder garden, trail split, long bridge and the Sidewinder
is timed start to finish. Falls cost time; a restart inside a stretch, riding back over its start or
the ambulance means no time. Bests and last times are kept on the device; the **Times** screen
lists them.

**Stoke: points and miles**: your own points this ride, right under the speed (never compared with
the friends'): 1 for every 10 m of trail you have not ridden yet this ride (back and forth does not
count twice), ten times that on a side trail, 10 / 25 / 50 a bonk, a clean landing off a jump or a
ledge, style points riding high up a berm's wall at speed, and 100 to 300 for riding a skills
feature end to end. The number pops when it grows and each gain is named beside it ("+25 bonk").
A fall costs a tenth of this ride's points (at most 250 a fall). The pause screen shows this ride's
points and miles, the lifetime miles on this device and your best ride.

**Finds**: rail guards and bumpers lying on the trail, each a colour for the Workshop. A rail guard lies about
200 m in, a bumper about 800 m in, two more down the first side trail; the rest are spread out along the main trail,
at least 900 m apart (never two behind one cabin; by a great lake's dock, at a mountain lookout, before a boulder garden or a
trail split, at the foot of a steep drop, past a brush run or a ford, by a long bridge), out to about 48 km, and five more at the end of the destination trails (below). Ride over one to
pick it up (a faint column of its colour marks it from a distance).

**Speed edge blur**: past 16 mph the edges of the picture blur outward a little (full by 30 mph);
the middle stays sharp. `?speedblur=0` turns it off; it is the first thing given up when frames are
slow.

## What is on the trail

### Places

Every half a kilometre or so the trail arrives somewhere, in turn: an open **meadow** (with a red
barn), a **mountain**, a **stream** (crossed at a ford), a **lake** it skirts along the shore, a
**log cabin** in its clearing, a **river** under a wooden bridge. Ride into deep water and you go for
a swim. Now and then the river is a broad one, crossed on a **long bridge**: a railed timber trestle
200 to 240 m long, all plank thumps (first at about 18.7 km of z, then every 12.5 km). Its rails are
solid: lean into one and you scrape along it, hit it square at speed and you go down on the planks.

**Mountains.** The first big place, about 800 m in. The trail climbs in switchbacks (two hairpins:
take them slowly), runs along the crest to a lookout with a bench and a cairn, and goes down the
other side the same way. The trees thin as you climb and far ranges show beyond the forest. The long
legs between the hairpins swing in gentle S-bends, swell up and down and have a few rocks and roots
to bonk (`node tools/straights.mjs --legs` lists them).

**Great lakes.** About 3.6 km in (and every 6 km after): eight hectares of water across the route,
with an island. The trail rides round the lake's end in one long arc past a dock and rowboat, reeds
and lily pads, ducks and geese, a beach, a sailboat, somebody fishing and a cabin. Those long shore rides
were the trail's only long straights, so the shore now rolls in gentle swells, with a set of rollers or two
and a couple of rocks and roots to bonk, and bends: an S round a point on each leg and a tighter turn
back toward the route, with the water following the trail round them.

**The Sierra Sidewinder** (a real downhill near South Lake Tahoe, rebuilt from its GPS track): 1.4 km
falling the real 91 m through eleven bermed switchbacks, with its benches and 20% chutes, among tall
pines and granite boulders, behind a SIERRA SIDEWINDER sign. You come to it about 5.2 km in, just
after the first great lake, in place of the second mountain (and every fourth mountain after); the
land beyond lies that much lower. (`?course=sidewinder` rides it on its own, for development.)

### Built along the way

**Landmarks.** A red-and-white **TV tower** on the crest of every mountain (you see it over the
treetops half a kilometre off), a red **barn** with a silo, a **power line** on lattice pylons, a
timber **fire lookout**, three **wind turbines** and an old **water tower** (the first, about 270 m
from the start). They are solid: ride into a fence, a wall or a pylon's leg and you are off.

**Berms.** Many real corners have a banked wall of packed dirt on the outside, up to 1.21 m high,
from before the bend until after it. Ride up it: the wall carries part of the turn, so you hold a
line and a speed there that the flat tread cannot.

**Berm jumps.** At the end of some berms (27 in the first 43 km) a dirt ramp runs up onto a mossy
boulder: hold the wall's line out of the corner and it throws you 0.5 to 1.5 m up. About a third face
the other way, for riding the corner back (`?start=bermjump`).

**Flow sections.** 0.6 km in (and again about 58 km in), past a FLOW SECTION sign, nine tall berms
(1.4 m) on alternate sides, each one's fall running into the next one's rise: ride up one, turn, come
down and straight up the next. 252 m of smooth dirt, a little downhill, both ways; the centre line is
easy up to Redwood's 25 mph, the walls are the line to pick and from about 22 mph you need them.

**Pump tracks.** After each mountain (the first about 1.9 km in), behind a PUMP TRACK sign: 180 to
200 m of rollers, a table-top and an S of berm turns. Your rider drives the board down the back of
each roller, so a light lean comes out far faster than on the flat. A spur by the run-in leads to
the **circuit**, a closed 160 m oval of two 36 m roller straights and two 14 m berm turns with 1.3 m
walls (the owner's size, from the trail editor): lap it as long as you like (about 16 mph, a 22 s
lap); flat out you fly off a roller and land badly. Friends wait on the trail by the spur.

**Skills features.** Every kilometre or so, right in the middle of the trail behind a SKILLS sign:
a **seesaw**, a **skinny** (a 0.6 m balance beam), a **ladder drop** (0.7 m of air), a **log ride**
or a **wooden wave**. Hold the middle of the tread to ride over it; steer to the edge to go round,
as your friends do. Ride onto one from the side (faster than a walk) and you go down; go over a side
without a jump at the edge and you go down too. Off an end (a drop's deck included) you just ride off,
jump or not. The first is a seesaw about 450 m in.

**Brush runs.** Every seven kilometres or so, 200 to 300 m between walls of chest-high bushes: you
cannot see far round the bends. The tread is smooth, but drift off it and the bushes grab the wheel;
plough in deep faster than about 15 mph and they take your legs. The first is about 3.7 km in.

**Burnt forest.** Now and then (five in the first 43 km) 400 m of forest a fire went through:
charred bare trees on black and ash-grey ground, with just a couple of bright flowers by the tread,
signs of hope. Only a look; it rides like the trail around it. The first is about 2.6 km in.

**Side trails.** Here and there a narrow, winding, technical line leaves the trail and joins it again
further on: half the width, tight bends, ledges with a log on the lip and a drop-off beside, rocks on alternate edges and
roots across the tread. Both sides are lined tight with boulders, slim trees, chest-high bushes and
fallen logs: there is no speed limit, but leave the tread at speed and you hit something (or plough into
the bushes). A brown SIDE TRAIL sign stands before each fork; steer onto it or ride past.
The first runs straight up the face of the first mountain, from its foot hairpin (z 872 on the pause
screen) to the crest (z 1024): 188 m against 381 m of switchbacks, and the fun way back down. Friends
keep to the main trail and meet you at the other end. More are a line each in `SIDE_TRAILS_DEFAULT`
(`src/world/sidetrailplan.js`); `node tools/where.mjs sidetrail` lists them, `?z=860` starts by the fork.

**Destinations.** Five longer side trails (600 to 900 m, down from the first fork and back to the trail at the
second) each lead to something: a pond with flowers, deer, rabbits and a turkey (Lime rail guards); Camp Wobbly Pines,
a kids camp of cabins round a fire by a lake with a dock and canoes (Orange bumpers); a stone circle where a lone
folding chair faces a glowing board, "WHERE BOARDS GO TO CHARGE" (Graphite rail guards); Bigfoot's cave, his big
footprints and the big fellow himself, minding his own business (Forest rail guards); and a bear among berry bushes by a
pool where fish jump (Red bumpers). The fork signs name the place and how far ("THE POND 0.3 KM"). Getting there pays
+200 once a ride. `?z=5660`, `?z=7940`, `?z=11900`, `?z=17990`, `?z=20400` start by each first fork.

**Mushroom trip.** About 3 km in (then roughly every 17 km) the trail crosses a mushroom field, a
place of its own: half a kilometre of open meadow with nothing on the tread, where the grass gives
way to mushrooms and bright flowers, a few at first and then a carpet of them: caps in every colour
of the rainbow that glow a little, on ground painted in patches of magenta, violet, teal and orange,
with spores rising off them. At its far end the trees become giant mushrooms for a while; the trail
itself is a rainbow and the ground stays painted all the way through, about 1.3 km in all, fading
back to dirt after the trees have come back. Only a look, nothing to hit. On the trip a herd of deer, foxes, rabbits
and the odd turkey or squirrel runs along beside you, on both sides, ten times the animals of the
ordinary forest, none of them frightened. Riding into the giants the world turns Low-poly (unless you
launched in Low-poly, Cartoon or Pixar: those keep their own look): the trees, the mushrooms, rocks, stumps and logs fold into paper and the
sky, haze and light become the Low-poly's, and they turn back at the exit, before the ground does.
Next: the friends' talk. Start at "Mushroom field"; `?trip=1` lays one just ahead of the start,
`?trip=0` none, `?tripscale=<n>` how much they grow, `?tripgo[=m]` starts m past the first trip's gate
(default 100 m before it).

**Vistas and long views.** Down every third mountain (the first about 1.4 km in) the forest is gone
from the face: open meadow, thinner haze, the trail winding away across the valley far below. From
the top of the mountains in between (the first 13.5 km in) the land ahead is open rolling meadow and
the trail curls away over the hills out past a kilometre.

**Slow areas.** Every couple of kilometres something to pick your way through, each behind a brown
sign. Nothing slows you; you go as fast as you can control. A **ford** (12 MPH MAX): a line of flat
stepping slabs bank to bank; over about 14 mph you are down (take it at 10). A **boulder garden**:
80 to 146 m of boulders in and beside the tread, one weaving line about a metre wide through them,
more scattered 3 to 15 m out so going round is no short cut; hit one at speed and you fall. A
**trail split**: for 150 to 230 m the tread forks into two half-width paths round an island, the
right one with raised timber balance beams, each with a boulder to steer round; friends take the
plain one, single file.

**Steep drops.** Every couple of kilometres the tread falls away down a chute, about 2 m in 6 m,
behind a STEEP DROP sign. Roll in slowly and the wheel stays down; carry speed and the lip throws you
into the air. The first is about 350 m in.

**Long steeps.** About one every 10 km: a chute of 36 to 52 m at 33 to 44 % with two or three ruts
down it, behind a LONG STEEP / BRAKE! sign. Let go and the board runs away to 20 mph and more; lean
back to check it, but do not stop on the face (tail drag, below). The first is about 7.7 km in
(`?z=5760` starts you 56 m before its lip), the next at about 17, 25 and 37 km.

**Grand hills.** Two whole bare hillsides with staggered ruts you pick a line between. The first, at
8.3 km of trail (`?start=hill`), is the owner's own from the trail editor: over the crest a 33 m plunge
at 76 %, then the face at 54 %, 71 m down in 142 m; commit (lean forward) or the tail drags you down.
The second, at 41.5 km (`?start=hill:2`): a 31 m plunge at 48 %, then about 195 m at 26 %, 52 m down;
hands off it runs to about 15 mph. Pinned, either nosedives at 33 mph. Friends stop at the crest to look.

**Tail drag.** Down a face steeper than about 37 % the back of the deck comes down to the dirt: it
scrapes (a rasp, a rumble, dust) and the HUD says "Lean forward — tail dragging". While it drags
the board will not turn: steer a little and nothing happens (the HUD: "Tail dragging: commit to turn"),
steer harder and you bail (unless you are already pushing forward: then it just waits for the tail to lift). Commit:
lean forward and the nose dips, the tail lifts and the scrape stops, within half a second at full stick (Redwood too, at
its 25 mph cap). Braking hard, crawling or stopping on the face is the worst: keep scraping and you go down hard (about
1.6 s stopped on the grand hill's plunge; push forward within about a second of the scrape and you ride it out). Friends never fall
to it. `?tail=0` turns it off (`docs/features/tail-drag.md`).

**Ruts.** Every couple of km 25 to 60 m of tread is worn into ruts that sway, cross or fork. Ride a
groove and it is smooth up to 15 mph (faster, you wobble into the side and fall); cross them faster
than about 8 mph and the board rocks; climb a groove's wall across it from about 11 mph, or rock it hard enough, and it throws you ("Rutted!"). The first is about 7.2 km
in (`?z=5345`).

**Signs and solid things.** A brown trail sign stands about 30 m before every sharp corner (a U-turn
arrow over chevrons is a hairpin), and four by the start teach LEAN, STEER, JUMP and BONK. Every sign
is solid: ride into one faster than about 7 mph and you go down. Rocks bite back above 15 mph, and
in Skyline over 20 mph a rock or root mat ridden without a bonk starts a speed wobble that throws you
unless you ease off or hold jump. A trunk or boulder shaved past above 12 mph whooshes by. Your body counts as well as the board: in a hard carve your hips
and head hang out over the trail's side, and a trunk, boulder, post or wall they meet faster than
about 5 mph puts you down (`docs/features/body-collision.md`). `?consequence=0` turns the rock bite
and the wobbles off.

Leaves, boughs, ferns and grass bend out of the way as you ride through and spring back. The meadow
wildflowers are 28 British meadow species baked from 3D plants into a card atlas
(`docs/features/valley-cards.md`; `?cards=old` the old daisies).

**Trail editor (prototype).** `/editor/` (dev server) is a desktop page for making a section of trail:
curves, hills, berms, rocks, roots, kickers, drops, skills timber, boulders, ruts and trees, and the
size and shape of every pump circuit, and the shape of either grand hill (with a "Copy values for
Claude" block of the new numbers). `/?section=draft` rides the editor's working document,
`/?section=<url>` a saved one, laid over the normal trail; anything that would clash is left out and
listed, and a broken file gives the normal ride. `node tools/section_check.mjs <file> --ride` checks
one without a browser (`docs/features/editor.md`).

### Wildlife

Every couple of hundred metres somebody is about: **deer** that bolt when you come close, a rare
**bear** well back from the trail, **squirrels** that spiral up a tree, **rabbits** dashing across
(always with time to spare), **foxes**, **wild turkeys**, a **hawk** over the open ground, and, once in
a long while, **Bigfoot**: a tall shaggy shape among the trees, or striding over the trail far ahead,
who looks back at you and is gone. None is ever in your line or solid; all are made in code.

### Other people on the trail

Every half minute to a minute or so (never in the first 400 m): **hikers** who step off the tread and
say hello, **mountain bikers** both ways ("On your left!"), **kids on bikes**, **other onewheelers**
sending it at 32 mph and whooping as they pass, **park rangers** (sometimes with their green truck)
who shout that you are not supposed to ride here, and now and then **a Karen** ("This is a hiking
trail!"). Oncoming people keep to their right (your left), overtakers pass on the left. Nobody is
solid. Every line is recorded.

### Friends

Any of the other riders can come along. It is not a race: they ride a little ahead at a pace of
their own, ease off or pull over to wait when they get too far ahead (and tease you for being a slow
poke), and now and then let you by. Left behind at a slow place, they chase you down and lead again.
At a steep drop they pull up at the lip to look; drop in and they follow. They stop when you stop,
ride back when you wipe out (racing, they ride on), and come off themselves now and then: wait, or carry on and they chase
you hard.

**Pile-ups**: ride into anyone who is down (body or board) faster than about 7 mph and you go down
too, every way round, so a fall in front of a fast pack can stack everybody up (`?pileup=off`). It
costs health like a fall, a little less.

On a straight nobody stands stiff: everyone bobs at the knees, lifts the elbows and now and then
looks back over the shoulder.

They talk, in Onewheel lingo: "Yard sale!", "Send it!", "Nice bonk!", a warning deep in pushback; a
nosedive sometimes gets a nod to Bart Miller, the most famous nosedive in onewheeling (`?bart=1`
every time, `?bart=0` never). Rootbeer has a catch phrase ("I am Rootbeer... Rootbeer Float. Get
it?", once a session, at a random moment) and, as your rider, a made-up song about the ruts. Every few minutes the riders on the ride
have one of 59 short conversations (`?convo=0` off, `?convo=N` plays the N-th soon; who is who:
`docs/features/voices.md`, "Cast"). It stays sparse so the trail is still what you hear.

## How it works

**Original graphics (Clear Light)** use a warmer sun and cooler shade, a packed trail centre, a sky
fill on the riders, lupines on the trail shoulders and a snowy far range; the lupines and the far
range are Codex's (Forest Light). Compare [the meadow](http://localhost:5173/?play&z=496) with
[the earlier rendering](http://localhost:5173/?play&z=496&clearlight=0) while running the dev server
(that load only). Details: `docs/features/clear-light.md`.

**World** (`src/world`)

- `land.js` is the single source of truth: pure functions for the trail centreline, the height
  field, the vegetation fields and every trail feature. Physics, meshing and placement all sample
  it, so the world is deterministic and endless. Distances along the trail are metres of trail
  (`trailAhead`, `trailLength`), because a switchback leg is much longer than the z it covers.
- `terrain.js` meshes the ground as a quadtree of tiles (0.5 m cells under the rider, 8 m at the
  horizon) with four photoscanned layers. `trees.js` grows each species with
  [ez-tree](https://github.com/dgreenheck/ez-tree); `forest.js` places them and draws three levels
  of detail with dithered cross-fades; `groundcover.js` scatters scanned ferns, grass, rocks, stumps
  and logs, grass and flower cards, and the roots across the tread.
- `env.js` owns the sun, sky (day or sunset, `src/timeofday.js`), fog and shadows, and patches the
  three.js shader chunks. At sunset on High and Ultra the board's **headlight** is one spot light
  thrown far ahead (`?headlight=0`; `docs/features/headlight.md`).
- The `*plan.js` modules say where each feature is and what shape (pure); `structures.js`,
  `greatlake.js`, `landmarks.js`, `signs.js`, `skills.js`, `ruts.js` and `water.js` draw them.
- Water mirrors the real trees and banks round it without a second render: `watermirror.js` paints
  them into a small picture each frame and `water.js` reads it (`?look=0`: the old water).
- Wildlife: `fauna.js` logic, `critters.js` models, `wildlife.js` draws them. Trail traffic:
  `passersby.js` logic, `folk.js` people and bikes, `traffic.js` draws them.

**Rider** (`src/rider`)

- `physics.js` models the board as an inverted pendulum on one driven wheel: lean sets what the
  motor must supply, pushback warns near the limit, leaning through it nosedives; side lean gives a
  turn limited by grip and helped by a berm's bank. Sign conventions are defined at its top.
- `rider.js` solves the rider's joints every frame (goofy riders mirrored), `idle.js` adds the
  riding-straight motion, `skin.js` drives a rigged character from them, `ragdoll.js` takes over in a
  wipe-out. `buddy.js` is a friend's riding brain (its own `BoardSim`); `friends.js` gives each one a
  board, a body and a character.

**Everything else**: `main.js` (boot, game state, the frame loop), `camera.js`, `input.js`,
`controls.js` (control modes), `hud.js`, `health.js`, `stoke.js` (points, odometer) and
`world/finds.js` / `findmeshes.js` (the finds), `ambulance.js` / `rideover.js`, `segments.js` /
`times.js`, `audio.js` (everything you hear is synthesised, the tyre's grit grain by grain, except
the recorded voices and the menu music, `menumusic.js`), `chatter.js` (who says what, when), `pileup.js`, `tutorial.js`, `workshop.js`
and `boardstyle.js`, `styles.js` (art styles), `post.js`, `quality.js`, `adapt.js` (load shedding, and the one-time low frame rate note: still under 32 fps once nothing is left to shed, it suggests a lower Detail; `?lowfps=1` previews it).
Every module has a line in `CLAUDE.md`'s Layout.

## Working on it

- `npm test` runs the headless suite in `tests/`. The physics, the world functions and the ragdoll
  import neither three.js nor the DOM, so they run in plain Node. The ride numbers in
  `tests/physics.test.mjs` are the agreed tune: change them with the constants. After an edit a hook
  runs the few tests for that file; `node tools/testsum.mjs <name>` runs the ones you name, `--quick` all but the slow
  ones, for going live (`docs/measurements.md`, "Which tests to run").
- `node tools/shot.cjs <url> <out.png>` takes a headless screenshot: add `?frames=3` so the render
  loop stops, and drive the game through `window.__tf` (`run(seconds, opts)`, `view(from, to)`).
- Measuring: `tools/popmeter.cjs` (pop-in, `docs/features/pop-in.md`), `tools/fademeter.cjs` (things drawing in
  through fades by distance; `?popfar=0` the old level-of-detail distances, `?drawin=0` the plants' and bushes', `?shadefar=0` the real shadows', of before 2026-12-23), `tools/gpucost.cjs` (GPU cost
  per frame), `tools/cpuframe.cjs`, `tools/imgdiff.mjs`, `tools/swim.cjs` (how much a painted style
  swims); `docs/features/graphics-pass.md`, `docs/measurements.md`.
- URL parameters: `?play` skips the menu, `?step=1..4`, `?z=1600`, `?start=<kind>[:n]`, `?auto`
  (autopilot), `?q=low|medium|high|ultra`, `?rider=<name>`, `?friends=trooper,gent` (`?friends=`
  for nobody), `?controls=redwood`, `?time=sunset`, `?style=<id>` (never saved),
  `?tutorial=1`, `?course=sidewinder`, `?nopost`, `?nosw` (built pages).
- The game draws with WebGPU (`src/gpu/`, `docs/features/webgpu-port.md`: what is ported and
  what is not); `?backend=fallback` is the same on WebGL 2, `?backend=classic` the old WebGL renderer.
  More with each feature above.
- **Publishing**: `npm run build` for GitHub Pages (a push to `main` deploys it), `npm run
  build:artifact` for the claude.ai artifact; the `publish` skill and `tools/ship.mjs` do both.

### Developer skills and scripts

`CLAUDE.md` is the developer guide (the owner's decisions, rules, a short entry per feature and
which doc to read for which job); `docs/features/` has each feature's full write-up and the rest of
`docs/` the long versions, history and measurements; `docs/conventions.md` is how work is done here
(and why), `docs/next.md` the open questions. `tools/docs_diff.mjs` checks a reshuffle of the
guide lost nothing. `.claude/skills/` has `playtest`, `publish`, `add-scanned-asset`, `tune-ride`,
`voices`, `merge-branch`, `brief-helper`, `staging-compare`, `owner-quote-docs` and `trail-float-art` (graphics work in Original; see `docs/features/forest-light.md`). Scripts (usage in each file's header; many take `--help`):

| Script | What it does |
| --- | --- |
| `tools/testsum.mjs` | the tests, a few lines out: by name, `--quick`, or all (`tests/times.json`: how long each takes) |
| `tools/where.mjs <kind>` | where trail features are: count, spacing, first positions |
| `tools/shotset.cjs` | a set of screenshots with its own Vite and browser (`--backend webgpu`, `fallback` or `classic`; `tools/webgpu_views.json`: the port's standard views) |
| `tools/ship.mjs` | test, build and list what to publish |
| `tools/merge_branch.mjs` | merge a helper's branch, conflicts by line, test summary |
| `tools/blender_up.sh` / `blender_down.sh` | start / stop headless Blender with the Blender MCP server (`docs/blender.md`) |
| `tools/wt-setup.sh` | ready a git worktree (node_modules, a free port) |
| `tools/voice_add.mjs`, `tools/voices.mjs` | record and build voice lines (`append`: more lines for a sprite without rebuilding it) |
| `tools/voice_levels.mjs` | each voice sprite's loudness into `voices.json` (`level`) |
| `tools/voicelib.mjs`, `tools/voices_align_el.mjs`, `tools/voices_cut_gaps.mjs` | helpers for recording: an ElevenLabs take's prompt and `voices.json` merge; line timings from the transcript, or cut on the pauses |
| `tools/destsearch.mjs <z0> <z1>` | where a destination side trail could go: junctions and bulges every rule lets stand |
| `tools/straights.mjs` | the long straights (`--legs`: the mountains' legs) |
| `tools/grades.mjs` | the steepest grades along the trail, by kind of feature |
| `tools/tailride.mjs` | the autopilot down the trail with tail drag on: where it scrapes and falls |
| `tools/battery_range.mjs <m/s>` | battery drain and range over the real trail |
| `tools/sidewinder_profile.mjs` | what the Sidewinder GPX says (grades, turns) |
| `tools/section_check.mjs <file>` | check an editor section without a browser (`--ride` rides it) |
| `tools/docs_diff.mjs [ref]` | prove a reshuffle of `CLAUDE.md` lost no line or owner quote |
| `tools/popmeter.cjs`, `tools/fademeter.cjs`, `tools/gpucost.cjs`, `tools/cpuframe.cjs`, `tools/cullcheck.cjs`, `tools/soundlevel.cjs`, `tools/imgdiff.mjs`, `tools/swim.cjs` | measuring (see Working on it, and `docs/measurements.md`) |
| `tools/make-artifact.mjs`, `tools/sw-manifest.mjs`, `tools/make_icons.mjs` | the artifact build, the service worker's file list, the home-screen icons |
| `proto/webgpu/` (`/proto/webgpu/` on the dev server, `npm run build:proto`, `node proto/webgpu/headless.cjs`) | the WebGPU grass prototype, not part of the game: the game's grass culled on the CPU as today or by a compute shader with an indirect draw (`docs/features/webgpu-proto.md`) |
| `tools/blender_server.py` | run inside Blender by `blender_up.sh`: the MCP add-on's socket server |

`.claude/settings.json` registers two hooks: one installs dependencies when a cloud session starts,
the other syntax-checks each edited file and runs the tests that cover it.

### Connectors (MCP servers) a contributor needs

**Playing, changing code and running the tests needs none:** `npm install`, `npm run dev`,
`npm test` and Claude Code (which reads `CLAUDE.md`, `.claude/skills/` and the hooks from the repo)
are enough. There are no API keys, tokens or secrets in the repository; every connector below is
your own account, connected to your own Claude, and nothing is shared through the repo. Each is
needed only for the one job it names:

| Job | Connector | What you need |
| --- | --- | --- |
| Modelling or changing a rider, pads, props (`tools/rider_*.mjs`, `rootbeer_pads.py`, `rider_howlau_blender.py`) | **Blender MCP** (`mcp-for-blender`, registered in `.mcp.json`, run with `uvx`) | Blender installed; `tools/blender_up.sh` starts it headless on `localhost:9876`, `blender_down.sh` stops it (`docs/blender.md`). No account. |
| New spoken lines, a new character's voice (`voices` skill, `tools/voices.mjs`, `tools/voice_add.mjs`) | **ElevenLabs** connector | Your own ElevenLabs account and credits: the skill uses speech generation and transcription (to cut the sprite). Existing lines need nothing: the sprites are committed in `public/assets/voices/`. |
| Trying a change on a phone (`publish` skill) | **claude.ai Artifacts** (built into Claude Code on claude.ai) | Your own claude.ai account: the skill republishes the artifact you own. Without it, `npm run build` and a push to your own fork's `main` deploy to GitHub Pages. |
| Pull requests, issues, CI | **GitHub** (the `gh` CLI or a GitHub MCP) | Access to the repository. |

Recording voices and publishing spend your credits and change your own artifact; check the
ElevenLabs terms for your plan before redistributing anything you record.

### Assets

Everything under `public/assets/` is generated; edit the script's table and re-run it.

| Script | Output |
| --- | --- |
| `python3 -I tools/pack_ground.py <downloads> public/assets/ground` | Ground layers: albedo + height, normal + roughness |
| `node tools/pack_structures.mjs <downloads> public/assets/structures` | Timber texture for bridges and cabins |
| `blender -b --factory-startup -P tools/meadow_ground.py -- <dir>`, then `python3 tools/meadow_ground.py pack <dir> public/assets/ground` | The meadow's sward of grass blades, seen from above: the same two files a layer |
| `node tools/build_props.mjs <models> public/assets/props` | Scanned props simplified to a triangle budget, as quantised JSON + textures |
| `node tools/build_riders.mjs <glbs> public/assets/rider` | Rider characters with animations stripped and textures capped |
| `node tools/bake_valley_cards.mjs` | The meadow flower card atlas |
| `blender -b --factory-startup --python tools/lupine.py` | The lupine clump, `public/assets/props/lupine.json` (Codex) |
| `blender -b --factory-startup --python tools/ranges.py` | The far ranges strip, `public/assets/ranges.webp` (Codex) |
| `python3 tools/ranges_dem.py` | The horizon from real terrain, `public/assets/ranges2.webp` (numpy, scipy, pillow; about 4 minutes and 3 GB of memory, 70 MB of tiles downloaded once) |
| `python3 tools/ring_bake.py` | The ring world's band for each time of day, and its planet and moon, `public/assets/ring_*.webp` (numpy, scipy, pillow, numba; about 5 minutes, 9 MB of tiles downloaded once) |
| `node tools/voices.mjs <dir> <id> ...` | Voice sprites and `public/assets/voices/voices.json` from recorded takes |
| `npm run build:artifact` | A build for hosts that wrap the page and serve only some file types |

## Credits

The horizon's shape is real ground, the Sawtooth Range in Idaho: elevation from the U.S. Geological Survey (3DEP, public domain),
through [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/) (Mapzen), reshaped by `tools/ranges_dem.py`. So are the hills on the ring world, from the Swan Valley in Montana (`tools/ring_bake.py`).

The ground materials and the undergrowth (ferns, grass clumps, mossy rocks, stumps, dead trunk,
branches) are photoscans from [Poly Haven](https://polyhaven.com) (CC0), prepared by
`tools/pack_ground.py` and `tools/build_props.mjs`. The timber of the bridges and cabins is Poly
Haven's `weathered_brown_planks` (CC0), packed by `tools/pack_structures.mjs`.

The meadow plant cards (`public/assets/valley_cards.webp`) are renders of the plants in the
[Valley catalog](https://valley.kogus.dev/catalog/) (generated with Kusabana), baked by
`tools/bake_valley_cards.mjs`. The owner is in touch with the models' author and chose to use them; no
written licence text was found on the site or in the files (`docs/features/valley-cards.md`).

The rider characters are the sample characters from the
[three.js repository](https://github.com/mrdoob/three.js/tree/dev/examples/models/gltf)
(`Soldier.glb`, `Michelle.glb`, `readyplayer.me.glb`, `Xbot.glb`), prepared by
`tools/build_riders.mjs`. Check their original licences (Mixamo, Ready Player Me) before
redistributing them: the three.js examples credit `Xbot.glb` (Mixamo's X Bot) as "model from
mixamo.com", like Soldier and Michelle. **Rootbeer** (`tools/rider_rootbeer.mjs`) is the Ready
Player Me character re-dressed in the owner's riding kit from a photo (stickered helmet with a camera,
black "XR" tee, grey cargo shorts with race plate 51, navy high-tops; his knee pads and
elbow guards are modelled in Blender by `tools/rootbeer_pads.py` into `tools/data/rootbeer_pads.glb`; `docs/features/rootbeer.md`); **Bolt**, **Ranger** and
**Pixie** are made the same way (`tools/rider_<name>.mjs`, helpers in `tools/rider_kit.mjs`): Bolt is
the X Bot in a white shell with glowing joints, Ranger the Ready Player Me character in a campaign
hat and buffalo-check flannel, Pixie is Michelle with a violet pixie cut; **HowLau**
(`tools/rider_howlau.mjs`) is the Ready Player Me character in a friend's riding kit from a photo; his pullover, helmet and pads are modelled in Blender (`tools/rider_howlau_blender.py` writes `tools/data/howlau_parts.json`).

The voices are recorded speech, every one an ElevenLabs take (`eleven_v4`), cut into sprites by `tools/voices.mjs`. The first lines of
Michelle, Trooper, Gent, Rootbeer, Bolt and the Mannequin were first made with Suno speech and were re-recorded in ElevenLabs on 2026-12-12 (the
old audio stays in each sprite file as unused bytes; `docs/voices.md`). Check the ElevenLabs terms for the plan they were made on before redistributing them.
The animals, the hikers, bikers, rangers and other riders on the trail (`src/world/critters.js`,
`src/world/folk.js`) and every other sound (`src/audio.js`) are made in code: nothing of them is
downloaded or borrowed. The menu music (`public/assets/music/menu.mp3`) is an ElevenLabs generation
(`docs/features/menu-music.md`); all audio is made with ElevenLabs only.

Tree generation and the bark and leaf photographs come from
[ez-tree](https://github.com/dgreenheck/ez-tree) by Daniel Greenheck (MIT). Its bark textures are
from TextureCan and Poly Haven; see `node_modules/@dgreenheck/ez-tree/src/lib/assets/bark/README.md`.
