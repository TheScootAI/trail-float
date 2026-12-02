# Trail Float

Ride a onewheel in third person along endless singletrack through a procedurally
grown forest. Built with [three.js](https://threejs.org) and Vite; no game engine,
no physics library.

Play it: https://thescootai.github.io/Onewheel/ (once GitHub Pages is enabled, see below).

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # headless tests (about 5 minutes): ride feel, steering, jumps, the world and every trail feature, friends, wildlife, traffic, voices, the docs
npm run build    # static site in dist/
```

Node 22 or newer. `node tools/testsum.mjs` runs the same tests and prints only a short summary.

### GitHub Pages

`.github/workflows/pages.yml` builds and publishes the game on every push to `main`.
Enable it once under Settings → Pages → Build and deployment → Source: **GitHub Actions**.

The title screen shows the build id (short commit) so you can tell which version a page is
running. The loading screen counts the files as they arrive; the title screen waits for the
ground and tree textures and every character on the ride, while the undergrowth props and the
voices arrive after the menu is up. (A first visit on a phone at Low detail was measured at about
6.5 MB before the title screen and about 15 MB in all with two friends, High and Ultra about 23 MB;
that was before the characters joined the blocking set and the voices were added: not re-measured.)
A service worker (`public/sw.js`) keeps every file it has seen on the device, so a later visit
downloads only the page and a small list of file hashes (about 14 kB), a visit after a publish only
the files that changed, and the game also opens offline once it has been played. Add `?nosw` to the
address to switch it off.

If the site shows "Could not load the game", Pages is set to "Deploy from a branch" and is
serving the source files instead of a build. Switch the source to **GitHub Actions**, then
re-run "Deploy to GitHub Pages" in the Actions tab.

### Sound on a phone

Sound starts when you tap **Ride** and plays even with an iPhone's ring/silent switch set
to silent. If you hear nothing, turn the volume up with the side buttons. There is no sound on / off
control in the game.

### Full screen on a phone

On an iPhone, Safari's bars cannot be hidden by a web page. Tap **Share**, then **Add to
Home Screen**, and open Trail Float from the new icon: it runs full screen in landscape
with no browser bars (the title screen reminds you). On Android, iPad and desktop the
title screen has a **Full screen** button instead.

## Controls

| Input | Action |
| --- | --- |
| `W` / `↑` | Lean forward: accelerate |
| `S` / `↓` | Lean back: brake, then ride switch (just as fast backwards) |
| `A` `D` / `←` `→` | Carve left / right. In the air, steering harder than you took off with twists the board: land crooked and you bail (the faster you go, the smaller the angle that does it) |
| `Shift` | Gentle lean |
| Mouse drag / wheel | Look around / zoom |
| `C` | Cycle camera distance |
| `Space` | Jump: letting go is the jump. Pull back on the left stick (S) as you land to stick a hard landing. Hold it to preload (the rider sinks lower and lower) and let go as the wheel meets a rock or root to bonk off it for real air, more the longer you held (full at 0.6 s); push forward (W, the left stick) as you let go for a boosted bonk. Let go at the lip of a kicker or drop for more air. A tap is a small hop |
| `R` | Reset onto the trail |
| `P` / `Esc` | Pause: back to the title screen (a phone has a pause button, top right; a gamepad Start) |
| `U` | mph ↔ km/h |
| `F` | Frame-rate readout (also the **FPS** button in the pause menu, for phones; it always starts off) |
| `1` `2` `3` / `0` | Redwood mode only: 10, 15, 20 mph / stop |
| Touch | Two on-screen sticks. Left thumb: up/down speed. Right thumb: left/right steer. A Jump button sits on the right edge. In Redwood mode every touch steers |
| Gamepad | Left stick: up/down speed. Right stick: left/right steer. A, RB or the right trigger jumps (hold to preload); the triggers are not speed. Start pauses, Y resets. Redwood: D-pad up / down changes speed, X stops. Sticks never move the ride's camera |
| Gamepad in the menus | D-pad or left stick moves the ring, A selects, B goes back, LB / RB change steps, Y opens the Workshop, Start rides (or resumes). Workshop: right stick looks round, LT / RT zoom. Ride over: B Menu, Start Ride again. It rumbles for bonks, landings, knocks, rut kicks, the pushback beep and buzz, a speed wobble, falls (harder the more health they cost) and the ambulance. Arrow keys, Enter and Backspace move round the menus too |

**The title screen** goes in four steps (tabs at the top jump to any of them; Back and Next walk
them; a returning player opens on the last one, so riding is one tap; `?step=1..4` opens a step):

1. **Rider**: Michelle by default, Rootbeer, Trooper, Gent, Bolt, Ranger, Pixie, HowLau, or the
   built-in mannequin (arrows either side of the name, or tap a name). Trooper and Ranger ride goofy (right foot forward).
2. **Friends**: up to two friends to ride along, or **Solo**.
3. **Settings**:
   - **Controls**: **Redwood (Easy)** is the default for a new game (a saved pick wins); **Skyline (Advanced)** is the full set: lean for speed, steer, jump. Redwood
     holds the speed for you and all you do is steer and jump: buttons on the left edge pick
     10, 15 or 20 mph while riding, and a STOP button holds you still (13 mph until you pick one).
     The help under the settings is the chosen mode's.
   - **Detail**: Low, Medium, High, Ultra (High unless you pick another; Low turns off anti-aliasing,
     bloom, light shafts and ground parallax). If the device cannot hold the preset the game sheds
     load by itself, effects first and sharpness last, and remembers what worked. On a touch screen
     (an iPad, a phone) Ultra is leaner: at most about 2.2 million pixels (never below High's
     sharpness), a 3072 shadow map and ground plants out to 64 m; a laptop or desktop gets all of it
     (`?touch=0` / `?touch=1` to compare). The forest thins out away from the trail (`?thin=0` keeps
     them all, `?thin=1` the earlier, denser thinning), trees crowded close together are thinned
     beyond 6 m of the trail (`?crowd=0` keeps them), and low branches reach over the trail only in a
     stretch here and there (`?overhang=0`: everywhere, as before).
   - **Start at**: **Start** (the trailhead), or a checkpoint a little before a trail feature, to try
     that part of the trail: ruts, a long steep, a grand hill, a steep drop, a berm, a berm jump, a pump track, a flow section, a ford, boulders, a
     trail split, a brush run, a burnt forest, skills, a mountain, a vista, a long view, the Sidewinder, a great lake, a long bridge or a landmark (arrows pick
     the kind, **Next** the next one along the trail; `?start=ruts` or `?start=ruts:2`, `?z=` metres). Not
     remembered next visit: a new visit starts at the trailhead.
   - **Time**: **Day** or **Sunset** (golden hour through the trees: a low orange sun ahead and a
     little to the left, shafts of lit haze between the trunks, long shadow stripes with warm light
     between them across the trail, leaves glowing gold against the light, a rim of light on
     riders and trunks, dust motes, a pink and violet sky; `?time=sunset`), with FPS and Full screen. A change of preset, time or ride reloads
     the page and comes back to this step.
   - **Art style** (experiment branch, URL only): `?style=journey` (the default here) changes the look by section of the trail; `?style=default`, `cartoon`, `watercolor` and `ink` are one look for the whole ride (`docs/features/art-styles.md`).
4. **Let's ride!**: a summary of the picks (tap one to change it) and the big button. Paused, the
   same screen comes back with **Resume** on every step. **Times** there opens your segment times.

**Segment times**: every stretch of trail is timed as you ride it start to finish: each place on the
trail ("Mountain 2", "Great lake 1", 520 m of map each) and the long steeps, grand hills, ruts, flow sections,
boulder gardens, trail splits, long bridges and the Sidewinder (top to bottom). The one you are in and
its time so far show at the top centre (the time big, its name and your best under it, where the old lean bar was); at its end a toast
gives the time and your best (a place only speaks up for a new best). Falls cost time; a restart
inside a stretch, riding back over its start or the ambulance means no time. Bests and last times are
kept on the device (`tf-segment-bests`); the **Times** screen lists them.

**Portrait phone**: the launch screen and first title step ask you to turn the phone sideways (an animated phone, CSS only; a hint, not a gate), and the launch screen reminds you to turn the sound up (and flip the iPhone's silent switch).

**Workshop** (top right of the title screen, also when paused): your board up on a workbench, resting on its
tail bumper. Drag to look round it and pick the colour of the **rail guards** (Rider keeps your
character's own colour) and of the **bumpers** (black by default). Only your own board changes.
The board itself is modelled on a real one: a knobby tyre with a herringbone tread, a dark rim with vents,
slim rails that taper to rounded bumper tips, and dished, grip-taped footpads that kick up toward the ends.
The bench board is a high-detail version of it (about seven times the triangles of the one you ride):
siped tread blocks and shoulder lugs with a little trail dust, a rim with a lip, a finned motor cap with
bolts, vent pockets, ringed sensor holes and a charge port, a diamond grip
pattern and light bars behind a lens. Pinch or scroll to zoom in. Back (or Esc) returns.

The picks are remembered on the device (not Redwood's STOP, nor the frame-rate readout). The title screen waits until every character on the ride
has loaded, so nobody starts as a mannequin. Switching is quick: a stand-in in the character's colour
shows at once, and the other characters download in the background while you choose.

**The board** is tuned to a Onewheel GT-S: a short beep (and a firm pulse on a gamepad) as pushback begins at 22 mph, then from
25 mph the haptic buzz, a pulsing motor buzz that gets quicker and stronger as you lean on, and
a nosedive past 30 mph on the flat (32 going downhill, 28 uphill). Full lean gets you to 25 mph in
a few seconds and on to 30 only with a long stretch of it. Ease off when it buzzes. A nosedive at 30 mph or more
is a big fall: 60 to 78 of your 100 health. You hear the warnings,
and feel them on an Android phone or through a gamepad's rumble (iPhone Safari lets no web page vibrate).

**Health**: the heart under the battery starts every ride at 100%. Every fall costs some, more the faster you
were going (a splash or the bushes hardly any, a hard landing by how hard you hit); ride clean and it slowly comes
back. Run out and the ambulance carts you off (lights and siren; the ride is over: Ride again, or back to the menu). A nosedive at max speed costs 60 to 78 at once, so a second one ends it. Five to seven falls at 15 to 20 mph will do it.
`?health=off` turns the damage off.

**Speed edge blur**: past 16 mph the edges of the picture blur outward a little (light at 20 mph, full by 30); the middle stays sharp. `?speedblur=0` turns it off. It is the first thing the game gives up when frames are slow.

**The HUD**, top left: speed, battery and distance, and under them your top speed this ride and
your best ever on this device (TOP / BEST); a new best gets a note on screen. The battery is tuned to
about 20 miles of range cruising at 18 mph (faster is less). What people say shows
as a subtitle near the top.

## What is on the trail

### Places

Every half a kilometre or so the trail arrives somewhere, in turn: an open **meadow** (with a red
barn), a **mountain**, a **stream** to cross on a plank bridge, a **lake** it skirts along the
shore, a **log cabin** in its clearing, a **river** under a long wooden bridge. Ride into the water
and you go for a swim. Now and then (first at about 18.7 km of z, then every 12.5 km) the river is a
broad one and the trail crosses it on a **long bridge**: a railed timber trestle 200 to 240 m long, all
plank thumps, behind a LONG BRIDGE sign (Start at: Long bridge). Its hand rails are solid: lean into one
and you scrape along it, hit it square at speed and you go down on the planks, never into the river.

**Mountains.** The first big place is a mountain, about 800 m in. The trail climbs it in
switchbacks (two hairpins on the way up), levels out along the crest and ends at a lookout with a
bench, a log rail, a signpost and a cairn. The trees thin out as you climb, the haze lifts a little
and ranges of far hills show beyond the forest. Then the trail goes down the other side the same
way. Take the hairpins slowly: they are tight.

**Great lakes.** About 3.6 km in (and every 6 km after) the trail comes to a great lake: eight
hectares of water lying across the route, with an island. The trail swings out along the shore and
rides round the lake's end in one long wide arc, the water on the inside the whole way: past a dock
with a rowboat tied to it, reeds and lily pads, ducks and geese that paddle off as you pass, a sand
beach with a boat pulled up, a sailboat going round the island, somebody fishing, and a log cabin
with a fire ring and a canoe rack. (The trail never doubles back, so it goes round the end of the
lake, about a third of a circle, not all the way round it.)

**The Sidewinder** (a real downhill). The Sierra Sidewinder Trail near South Lake Tahoe, rebuilt
from its GPS track: 1.4 km of trail falling the real 91 m (298 ft) through eleven bermed
switchbacks, level at the top, with the real benches and its 20% chutes, among tall pines and
granite boulders. The elevation against distance is the real trail's; the turns are not copied one
for one (the game's trail always makes headway, so it cannot double back the way the real one does),
but there are as many and they come as often. A brown SIERRA SIDEWINDER sign stands at the
trailhead. Pick it as the ride on the title screen, or stay on the endless trail and you come to it
about 5.2 km in, just after the first great lake, in place of the second mountain (and every fourth
mountain after). The land does not climb back up afterwards: everything beyond lies that much lower.

### Things built along the way

**Landmarks.** A red-and-white **TV tower** stands on the crest of every mountain, 150 m of guyed
lattice mast with dishes and slow red warning lights: you first see it over the treetops from the
meadow before the mountain, half a kilometre off, and the climb takes you past its fenced compound.
A red **barn** with a silo sits out in a meadow. Between the places there is a **power line**
striding across the trail on lattice pylons through a cut in the forest, a timber **fire lookout**
with stairs up to its cab, three slowly turning **wind turbines** on an open hillside, and an old
**water tower** on stilts (the first, about 270 m from the start). They are solid: ride into a
fence, a wall or a pylon's leg and you are off.

**Berms.** Many of the trail's real corners have a berm: a banked wall of packed dirt on the outside
of the bend, up to 1.21 m high, standing from before the bend begins until the trail is straight
again after it, so you can carve it from entry to exit. Ride up it. The wall carries part of the turn, so you hold a line
and a speed there that the flat tread cannot, and if you drift wide it catches you.

**Berm jumps.** At the end of some berms (27 in the first 43 km) a dirt ramp runs up onto a big mossy boulder on the outside of the bend: hold the wall's line out of the corner and it throws you 0.5 to 1.5 m up; stay on the tread and it is not there. About a third face the other way, for riding the corner back (`?start=bermjump`).

**Flow section.** 0.6 km in, past a brown FLOW SECTION sign, the trail snakes through nine tall berms
(1.4 m, taller than any other on the trail) standing on alternate sides: ride up one, turn on it, come down,
cross the tread and ride up the next one on the other side. 266 m of smooth dirt with nothing on it, a little
downhill. The centre line is easy at any Redwood speed; the walls are the line to pick, and from about 22 mph
you need them. It rides both ways. There is one in the first 43 km of trail and another 58 km in
(`?start=flow`, `?start=flow:2`); it has its own segment time.

**Pump tracks.** After each mountain (the first about 1.9 km in) the trail runs through a pump
track: a brown PUMP TRACK sign, then 180 to 200 m of rollers, a table-top and an S of berm turns.
Your rider drives the board down the back of each roller, so a light lean comes out far faster than
on the flat and you can ride the whole section without leaning at all. Lean back and it stops.
Beside the run-in, a short spur leads to the **circuit**: a closed oval, 86 m round, of two
straights of rollers and two tall berm turns. Lap it as long as you like (pumping alone settles you
at about 11 mph; a little lean takes you up the walls at 16 or 17 mph; too much and you go over the
top). Your friends wait on the trail by the spur.

**Skills features.** Every kilometre or so, right in the middle of the trail on a straight
stretch, stands a bit of bike-park timber: a **seesaw** (it tips under you as you cross the
middle), a **skinny** (a 0.6 m balance beam half a metre up), a **ladder drop** (a ramp up to a
deck that just ends: 0.7 m of air), a **log ride** and a **wooden wave** (two humps of boardwalk you
can pump). A brown SKILLS sign stands 15 m before each one ("IN THE TRAIL, RIDE OR GO ROUND"), and
orange-topped pegs mark the way on. Hold the middle of the tread and you roll up and over it; steer
to the edge of the tread to ride round it, as your friends do. The first is a seesaw in the first
meadow, about 450 m in.

**Brush runs.** Every seven kilometres or so the trail winds for 200 to 300 m between walls of
chest-high bushes that begin a hand's width off the tread: you cannot see far round the bends, and
there is no room for error. The tread itself is smooth sailing (no rocks, roots, ledges or kickers),
but drift off it and the bushes grab the wheel and slow you hard; plough in deep faster than about
15 mph and they take your legs ("Swallowed by the bushes"). Your friends ride through in single file
and nobody comes the other way. The first is about 3.7 km in.

**Burnt forest.** Now and then (five in the first 43 km, 3.5 to 12 km apart) the trail runs for 400 m through a
forest a fire went through: the same trees, charred black and bare, no leaves, no undergrowth, on
black and ash-grey ground, fading in and out over 60 m at each end. It is only a look: it rides like
the trail around it. The first is about 2.6 km in, by the first fire lookout. Just a couple of bright
flowers stand by the tread in each, signs of hope.

**Vistas.** On the way down from every third mountain (the first, about 1.4 km in, then at 13.7 and
27.4 km) the forest is gone from the face and the valley below: open green meadow, thinner haze, and the trail itself winding away across the valley, a pale
line 150 to 550 m below and ahead. Far off the trail now shows on the ground everywhere (it used to
break up past about 100 m).

**Long views.** From the top of the mountains in between (the first 13.5 km in, then 22.9 km) the
land ahead is open rolling meadow out to the haze: the trail curls away over the hills, dipping out
of sight and coming back on the next rise, out past a kilometre. The haze is thinner there, the
ground is drawn three times as far, and far off the trail widens a little so it still reads.

**Slow areas.** Every couple of kilometres something to pick your way through, each behind a brown
sign of its own. Nothing in them slows you. Only a ford has a limit (its sign says 12 MPH MAX): go
through faster than about 12 mph (over 14) and you are down, a full wipe-out that costs health by
speed; you start again just before it. In Redwood pick 10 mph for fords (13 just passes). A **boulder garden** (BOULDERS): 80 to 146 m (81 to 125 m in the first 43 km, as long as the room there allows) where
boulders stand in and beside the tread in a slalom; one line about a metre wide always weaves
through, and a boulder hit at speed is a fall too; more boulders lie scattered either side, 3 to
15 m out, each one easy to steer round but never 12 m of clear ground along the garden, so cutting
round is no short cut. A **trail split** (SPLIT, BEAMS
ON THE RIGHT): for 150 to 230 m the tread forks round an island of ferns and grass into two paths half
as wide, and joins again; the right path carries raised timber balance beams with brick-red edges
(0.5 m wide, 0.3 m up), the left is plain dirt, and each path has a boulder to steer round. No speed
limit: ride either at whatever speed you can hold. Friends take the plain path, single file. A **ford** (FORD): every stream is now
crossed on an unbroken line of flat stepping slabs, overlapping from bank to bank just above a riffle of
wet gravel, so the wheel stays dry all the way across. Rivers keep their bridges.

**Steep drops.** Every couple of kilometres of ordinary trail the tread climbs gently, runs level
for a few metres and then falls away down a steep chute: about 2 m in 6 m, 30 degrees at its
steepest. A brown STEEP DROP sign stands about 26 m before the lip, and a stake either side of the
lip. Roll in slowly and the wheel stays on the ground; carry speed and the lip throws you into the
air; hop off the lip at speed and you will most likely eat it. The first is about 350 m in.

**Long steeps.** Rare (about one every 10 km of trail) and big: a chute of 36 to 52 m at 33 to 44 %
(about 20 degrees), falling 11 to 17 m down a gully, with two or three ruts worn down it, behind a
LONG STEEP / BRAKE! sign 50 m before the lip. On the face the board will not hold itself: let go and
it runs away to 20 mph and more; lean back and brake. Lean hard down it and the nose drops or the ruts
throw you. The first is about 7.7 km of trail in (`?z=5760` starts you 56 m before its lip), the
next at about 17, 25 and 37 km.

**Grand hills.** Two whole bare hillsides the trail runs down: over the crest a 31 m plunge at 48 %, then
about 195 m of worn dirt at 26 % with staggered ruts you have to pick a line between, open grass, trees up by
the crest and a few out at the edge, a GRAND HILL sign before it; about 52 m down in all. Hands off, the
board runs up to about 14 mph; pinned, it nosedives at 33 mph for a lot of damage. Friends stop at the crest to look, then ride it at 12 mph. At 8.3 km of trail
(`?start=hill`) and 41.5 km (`?start=hill:2`).

**Ruts.** Every couple of km a stretch of tread (25 to 60 m) is worn into two or three ruts that sway
across the tread, cross or fork. Ride a groove and it is smooth; cross them faster than about 8 mph
and the board is rocked sideways, and crossing hard (say 25 degrees at 12 mph, or a line change at
20) throws you: "Rutted!". Slow down and pick a line. The first is about 7.2 km in (`?z=5345`).

**Signs.** A brown park-style trail sign stands about 30 m before every sharp corner, its arrow
pointing the way the bend goes; a U-turn arrow over three chevrons is a hairpin: slow right down.
Four signs by the start line teach the controls as you roll past: LEAN, STEER, JUMP, and BONK a few
metres before the first rock (hold jump, let go just as the wheel meets a rock or root). Every sign is solid,
post and panel: ride into one faster than about 7 mph and you go down (slower, you bump off it).
Rocks bite back above 15 mph: ridden into without a bonk they cost more speed and rock the board, and one
clipped on its side above 22 mph starts a speed wobble that throws you unless you ease off ("Wobble: ease off!").
A trunk or boulder shaved past above 12 mph whooshes by (and a friend may whoop). `?consequence=0` turns all of that off.

Leaves, boughs, bushes, ferns and grass bend out of the way as you ride through them and spring
back behind you. Nearly half the grass and ferns stand in a band right beside the tread, so the edge of the
picture streams past at speed (`?speedfx=0` puts them back where they were).

The wildflowers in open ground are 28 British meadow species (oxeye daisy, buttercup, knapweed, harebell,
clovers, grasses and more) baked from 3D plants into one small card atlas, mixed with the old daisy
cards (`tools/bake_valley_cards.mjs`, `docs/features/valley-cards.md`); meadows are mostly flowers,
other clearings mostly grass. `?cards=old` shows only the old procedural daisies.

### Wildlife

The forest is lived in. Every couple of hundred metres or so there is somebody about: **deer** in
the meadows and at the edge of the trees (the odd buck), which bolt when you come close; **a bear**,
rarely, well back from the trail, which stands up for a look, huffs and ambles off; **squirrels**
that run for a tree and spiral up it; **rabbits** that sometimes dash across in front of you (always
with time to spare), **foxes**, **wild turkeys**, and a **hawk** circling over the open ground. You
cannot hit one: they are never in your line and they are not solid. Lower detail presets have fewer
of them. Their models, movement and few soft sounds are all made in code.

### Other people on the trail

Every half minute to a minute or so of riding (never in the first 400 m) you meet somebody:
**hikers** who step off the tread, wave and say hello; **mountain bikers** coming at you or catching
you up ("On your left!", a ring of the bell); **kids on bikes** in a little bunch; **other
onewheelers** sending it flat out, whooping as they fly past, both ways; **park rangers** standing
by the trail, sometimes with their green truck, who shout that you are not supposed to be riding
here; and now and then **a Karen**, a hiker who has had enough of wheels on her trail ("This is a
hiking trail!"). Oncoming people keep to their right, which is your left, and overtakers pass on the
left. Nobody is solid. Every line is recorded, with a voice for each kind (onlookers say what real
people say to onewheel riders: "Are you from the future?", "How are you controlling that?"); until a
recording has loaded a little synthesised call stands in.

### Friends

Pick up to two riders to come along. It is not a race. They like to ride a little ahead of you, but
at a pace of their own: if you slow down they carry on, and when they notice they have got ahead they
ease off, or pull over to wait for you (and tease you for being a slow poke). Now and then one eases
off by itself so you can get in front for a bit. They stop when you stop and ride back to you when
you wipe out. Now and then one comes off too: wait for them, or carry on and they will get up, chase
you hard and take the front again. Leave them behind at a boulder garden, a steep drop, a grand hill or
ruts (they take those slower than you may) and they chase you down after it and lead again; down a
trail split they keep up at up to 20 mph, single file on the plain path.

At a steep drop (or the top of a long steep) the friends in front pull up at the lip and stand there
looking down it. Ride between them and drop in, and they follow you; stop with them and after six to
ten seconds one rolls in, then the other, and they wait for you at the bottom.

On a straight nobody stands stiff: everyone (you too) bobs a little at the knees, lifts and drops the
elbows, and every so often turns to look back over the shoulder at who is behind. It fades away in a
turn, in the air and when you stop.

They talk, in Onewheel lingo: a "Yard sale!" or "Snail bail!" when you come off, "Send it!" after
big air, "Nice bonk!", a warning when you are deep in pushback. Everybody yelps when they crash, and
you get a "hup!" or a "woohoo!" of your own even riding solo. It stays sparse so the trail is still
what you hear. Rootbeer has a catch phrase: "I am Rootbeer... Rootbeer Float. Get it?" (as your rider
a few seconds after you get going and every six to ten minutes; as a friend when he first catches up). As your rider he also sings a made-up song about the rut
once in each rut section.

Every few minutes the riders have a short conversation, your own rider included. There are 53: ten between Rootbeer, HowLau and Gent (the default ride: Rootbeer and HowLau are brothers-in-law, Rootbeer married HowLau's sister, and Gent is over from England, being shown the trails), one between every two of the nine riders and a few more three-way ones. A conversation plays when everyone who speaks in it is on the ride, so who you hear depends on who you bring: with one friend there is one, with two friends three or four (thirteen on the default ride); anyone else along just rides on. A fall cuts them off. `?convo=0` turns the conversations off; `?convo=3` plays the third one a few seconds into the ride if its riders are there (1 to 53; who is who: `docs/features/voices.md`, "Cast").

## How it works

**World** (`src/world`)

- `land.js` is the single source of truth: pure functions for the trail centreline, the height
  field, the vegetation fields and every trail feature (places, mountains, the Sidewinder, great
  lakes, berms, pump tracks, steeps, signs, landmarks). Physics, meshing and placement all sample it,
  so the world is deterministic and endless. Distances along the trail are measured in metres of
  trail (`trailAhead`, `trailLength`) because a switchback leg is much longer than the z it covers.
- `terrain.js` meshes the ground as a quadtree of tiles (0.5 m cells under the rider, 8 m at the
  horizon) with four photoscanned layers blended by biome and distance to the trail.
- `trees.js` grows each species variant once with [ez-tree](https://github.com/dgreenheck/ez-tree);
  `forest.js` scatters them and draws them at three levels of detail (full mesh, simplified mesh,
  baked billboard) with dithered cross-fades between each; shadow casters are picked by where
  their shadow falls (far up-sun at sunset), so shadows do not pop in. `groundcover.js` scatters photoscanned ferns, grass,
  rocks, stumps and logs, plus grass and flower cards, and draws the roots across the tread as
  lofted tubes in the oaks' bark (the scanned root mat read as a black stain on the pale dirt).
- `env.js` owns the sun, sky (day or sunset, `src/timeofday.js`), fog and shadow rig, and patches
  three.js shader chunks so every material fades from real shadows to a canopy dapple at distance.
- `structures.js` (bridges, cabins, lookouts), `greatlake.js` with `lakeplan.js` (a great lake and
  what is on it), `landmarks.js`, `signs.js`, `skills.js` with `skillplan.js` (the skills features), `brushplan.js` (the brush runs, whose bushes `forest.js` plants), `burnplan.js` (the burnt forest: `forest.js` chars its trees, `terrain.js` its ground), `vistaplan.js` (the vistas: the open valley below a mountain, its pines, `env.js`'s thinner haze; and the long views: open land, thin haze, the ground drawn to 1500 m by `terrain.js`, water by `water.js`), `slowplan.js` (boulder gardens, trail splits, fords: drawn by `groundcover.js`),
  `ruts.js` (ruts: long steeps, rut sections), `water.js`, `sidewinder.js` (the real trail's profile).
- Wildlife: `fauna.js` is pure logic (who lives where, a small state machine each), `critters.js`
  builds and poses the animals, `wildlife.js` draws them. Trail traffic: `passersby.js` is pure
  logic (a seeded director, lanes, passing), `folk.js` the people and bikes, `traffic.js` draws them.

**Rider** (`src/rider`)

- `physics.js` models the board as an inverted pendulum on one driven wheel: lean sets the traction
  the motor must supply, pushback warns near the limit, leaning through it nosedives; side lean gives
  a coordinated turn limited by grip and helped by a berm's bank. Sign conventions (which way yaw,
  lean and steering go) are defined once, at its top.
- `rider.js` solves the rider's joints every frame (IK legs, a spine that angulates into carves, arms
  that balance; goofy riders are the same stance mirrored); `idle.js` adds the riding-straight motion
  (a slow knee bob, the elbows, now and then a look back); `skin.js` drives a rigged character from
  them; `ragdoll.js` takes over in a wipe-out.
- `buddy.js` is a friend's riding brain (a second `BoardSim` with rules); `friends.js` gives each one
  a board, a body and a character. `board.js`, `dust.js`, `dims.js`, `merge.js` are the board, the
  dust, shared dimensions and draw-call merging.

**Everything else**: `main.js` (boot, game state, the frame loop), `camera.js` (chase camera),
`input.js` and `controls.js` (Redwood mode), `hud.js`, `segments.js` / `times.js` (segment timing and the Times screen), `health.js` (the health meter's numbers), `ambulance.js` / `rideover.js` / `world/rescue.js` (the
ambulance when health runs out, and the Ride over screen), `audio.js` (everything you hear is
synthesised, the tyre's grit on the dirt grain by grain, except the recorded voices), `chatter.js`
(who says what, and when), `course.js` (which ride), `workshop.js` and `boardstyle.js` (the
Workshop), `post.js`, `quality.js`, `adapt.js` (load shedding), `util.js`.

## Working on it

- `npm test` runs the headless suite in `tests/` (about 5 minutes). The physics, the world
  functions and the ragdoll import neither three.js nor the DOM, so they run in plain Node.
  The ride numbers in `tests/physics.test.mjs` are the agreed tune: change them together with
  the constants.
- `node tools/shot.cjs <url> <out.png>` takes a headless screenshot. Add `?frames=3` to the URL
  so the render loop stops, and drive the game through `window.__tf` (`run(seconds, opts)`,
  `view(from, to)`).
- `node tools/popmeter.cjs q=high time=sunset z=660` measures pop-in: it rides the autopilot and
  draws each frame with the streamed sets as they were and again after each update, so whatever
  changes in between is pop (see `docs/features/pop-in.md`). `fans time=sunset` instead measures
  the sunset's sun fans, which the ride cannot see: how many pixels change when each sheet moves
  0.25 m, as riding moves it (`docs/features/time-of-day.md`).
- `node tools/gpucost.cjs` measures what a frame costs the GPU at the four phone views (draw calls,
  triangles, shadow-pass triangles, fragments and coverage per kind of surface, the post chain's
  buffers); `tools/cpuframe.cjs` the JavaScript per frame; `tools/imgdiff.mjs` compares two sets of
  screenshots. The graphics pass that used them, and what it saved: `docs/features/graphics-pass.md`.
  The forest thins away from the trail (every tree within 22 m of it stays); `?thin=0` turns that off.
  Grass, flowers and ferns more than 7 m from the dirt are half as many and a little bigger (Low keeps
  0.7); `?grass=1` puts the old amount back, `?grass=0.6` tries another share.
- URL parameters: `?play` skips the menu, `?step=1..4` opens the title screen on a step, `?z=1600` starts further along, `?auto` rides on
  autopilot, `?q=low|medium|high|ultra` forces a preset, `?rider=<name>` forces a rider,
  `?friends=trooper,gent` picks who rides along (`?friends=` for nobody), `?controls=redwood`,
  `?mph=15`, `?course=sidewinder`, `?time=sunset`, `?nopost` bypasses post-processing, `?nosw`
  unregisters the service worker and deletes its cache (built pages only).
- **Art styles (experiment branch, URL only, a look only)**: `?style=journey`, this branch's default, changes the look by section as you ride: the game's own look in the forest at the start, cartoon colours out in a meadow and at a cabin, a watercolour over a mountain's crest and down its far side and at a lake (no section is pen and ink any more). The look is fixed to the land, not eased in time: each section wears its own, so the next one shows ahead in the sky and the far haze, and you ride through an 80 m front at each place's doorstep into it (only the watercolour's paper and the glow turn for the whole screen, as you cross); no shader is compiled on the way. `?style=default` is the look the game has always had; `?style=cartoon`, `?style=watercolor` and `?style=ink` are the three single styles in full. The world, the physics and the controls are the same in all of them (`docs/features/art-styles.md`).
- **Publishing**: `npm run build` for GitHub Pages (a push to `main` deploys it), `npm run
  build:artifact` for the claude.ai artifact; the `publish` skill and `tools/ship.mjs` do both.

### Developer skills and scripts

`CLAUDE.md` is the developer guide (the owner's decisions, conventions, verification rules,
gotchas, and a short entry per feature); `docs/features/` has the full write-up of each feature
(its "Read first" table says which), and the rest of `docs/` the long versions, history and
measurements. `tools/docs_diff.mjs` checks a reshuffle of the guide lost nothing. `.claude/skills/` has step-by-step skills: `playtest`,
`publish`, `add-scanned-asset`, `tune-ride`, `voices`, `merge-branch` and `brief-helper`. The
scripts they use, each with `--help`:

| Script | What it does |
| --- | --- |
| `tools/testsum.mjs` | the tests, a few lines out |
| `tools/where.mjs <kind>` | where trail features are: count, spacing, first positions |
| `tools/shotset.cjs` | a set of screenshots with its own Vite and browser |
| `tools/ship.mjs` | test, build and list what to publish |
| `tools/merge_branch.mjs` | merge a helper's branch, conflicts by line, test summary |
| `tools/blender_up.sh` / `blender_down.sh` | start / stop headless Blender with the Blender MCP server (`docs/blender.md`) |
| `tools/wt-setup.sh` | ready a git worktree (node_modules, a free port) |
| `tools/voice_add.mjs`, `tools/voices.mjs` | record and build voice lines (`append`: more lines for a sprite without rebuilding it) |

`.claude/settings.json` registers two hooks: one installs dependencies when a cloud session
starts, the other syntax-checks each edited file and runs the tests after edits to code they cover.

### Assets

Everything under `public/assets/` is generated; edit the script's table and re-run it.

| Script | Output |
| --- | --- |
| `python3 -I tools/pack_ground.py <downloads> public/assets/ground` | Ground layers: albedo + height, normal + roughness |
| `node tools/pack_structures.mjs <downloads> public/assets/structures` | Timber texture for bridges and cabins |
| `node tools/build_props.mjs <models> public/assets/props` | Scanned props simplified to a triangle budget, as quantised JSON + textures |
| `node tools/build_riders.mjs <glbs> public/assets/rider` | Rider characters with animations stripped and textures capped |
| `node tools/voices.mjs <dir> <id> ...` | Voice sprites and `public/assets/voices/voices.json` from recorded takes |
| `npm run build:artifact` | A build for hosts that wrap the page and serve only some file types |

## Credits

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
black "XR" tee, grey cargo shorts with race plate 51, a short grey-white beard, navy high-tops; his knee pads and
elbow guards are modelled in Blender by `tools/rootbeer_pads.py` into `tools/data/rootbeer_pads.glb`; `docs/features/rootbeer.md`); **Bolt**, **Ranger** and
**Pixie** are made the same way (`tools/rider_<name>.mjs`, helpers in `tools/rider_kit.mjs`): Bolt is
the X Bot in a white shell with glowing joints, Ranger the Ready Player Me character in a campaign
hat and buffalo-check flannel, Pixie is Michelle with a violet pixie cut; **HowLau**
(`tools/rider_howlau.mjs`) is the Ready Player Me character in a friend's riding kit from a photo; his pullover, helmet and pads are modelled in Blender (`tools/rider_howlau_blender.py` writes `tools/data/howlau_parts.json`).

The voices are recorded speech: six of the riders' first lines are Suno speech takes; Pixie, Ranger and
HowLau, every rider's later lines and every stranger's and passer-by's voice are ElevenLabs takes, cut into sprites by `tools/voices.mjs`.
Check the Suno and ElevenLabs terms for the plan they were made on before redistributing them.
The animals, the hikers, bikers, rangers and other riders on the trail (`src/world/critters.js`,
`src/world/folk.js`) and every other sound (`src/audio.js`) are made in code: nothing of them is
downloaded or borrowed.

Tree generation and the bark and leaf photographs come from
[ez-tree](https://github.com/dgreenheck/ez-tree) by Daniel Greenheck (MIT). Its bark textures are
from TextureCan and Poly Haven; see `node_modules/@dgreenheck/ez-tree/src/lib/assets/bark/README.md`.
