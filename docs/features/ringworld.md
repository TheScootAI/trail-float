# The ring world (a test spot)

The owner, in order (December 2026): "What if at some point you come to a place where it is like you are on a ring world like in halo?  Concept art out what that would look like?" Then, with a reference picture (a tall, pale, blue-green band standing up out of a valley, flared at its foot, a planet and a small moon behind it): "I think it would go straight up.  Like this." Then, after the concepts and the offer of "a quick test in the real game: one spot where the trees open and the ring is standing there in front of you": "Lets do it!"

Then, having ridden it (2026-12-25), of the way out: "so it seems like it just fades away?  Maybe you should go into a tree heavy area so you loose site of the horizon and that is when you fade it away?" ("The way out" below). Of the way in: "And I felt like it should be introduced the same way, you come out of a forrest and it is revealed", and then: "actually the intro of it works.  I see howyou did it now": the way in and the start stay as they are. And: "Yes, have some reactions to it.  I am thinking they are just trippin again and seeing things.  🙂." ("What they say").

Code: `src/world/ringplan.js` (pure: where it is, its shape), `src/world/ringworld.js` (the two meshes, fetch, fade, free),
`src/gpu/ring.js` (the WebGPU renderer's shaders), `tools/ring_bake.py` (paints the pictures), `src/checkpoints.js` (kind `ring`),
`src/main.js` (`ring`, `chase.tilt`), `src/camera.js` (`tilt`); `tests/ringworld.test.mjs`.

## Why

- **The owner's intent**: "I think it would go straight up.  Like this." A band that climbs out of the valley you ride in and leaves through the
  top of the view, the trail going on up it. An original ring: nothing is copied from Halo, and none of the buildings in the reference are used.
- **A test, not a feature yet**: it is there only on a ride that picked it. Whether, and where, an ordinary ride should come to it is the owner's to say (`docs/next.md`).

## How to see it

Title screen, Settings, Start at, tap the name, **Ring world**; or `?start=ring` (`&time=sunset`). `?start=ring&z=<m>` stands anywhere along it
with the ring there (z 14320: the trail runs straight at its foot); `?z=<m>` alone is the same place without it. Never drawn by Random.

The ride starts at z 13963, past the foot of the first **long view**'s mountain (its crest: z 13520; `vista.md`): the trail goes on
over the hills toward the ring's foot. It stands there whole for the next 780 m, over the open land and past the lake, until the trail is in a
wood (from z 14655), and is gone when the trail comes out of it, at the mushroom field (z 14840).

## The way out

- **The ring only ever goes where it cannot be seen.** `ringView` is 1 wherever the sky is open; it goes over z 14735 to 14790, deep in a wood. The wood is
  `ringWood` (z 14655 to 14850, right across the open land, and a belt 540 to 820 m either side of the trail all the way along; the ring goes
  650 to 730 m out there). Riding back is the same in reverse. The tilt of the camera and the day's light shafts go with it.
- **The wood is there only on a ride that picked the ring** (`land.js` `setWood`, null on every other ride: `treeDensity` is then the forest's own number,
  untouched). `main.js` sets it at boot (`?start=ring`) or when another start is picked, and has the ground, trees, cover and animals laid out again
  behind the fade (`terrain.redo`, `forest.redo`). The land, the trail and what stands on it are the same.
- **Trees**: conifers and leaf trees as in any forest, not thinned away from the trail (that is what shuts the sky): within 30 m of the tread 0.62 of them stand, as on
  High anywhere, all of them from 60 m (`forest.js` `WOOD_NEAR`). A first go with all of them everywhere hid no more to the eye and drew 2.0 M triangles.
- **Measured** with the ring held on all the way through, against the same frame without it (day, 844 x 390, Normal view, pixels over 4% different): 0.7% at z 14732,
  0.9% at 14760, 1.1% at 14775, 1.5% at 14790: pinholes between needles and trunks, of the ring's haze against the sky's. By eye no ring can be made out in any of them.

- **Looked at**: the approach every 15 to 40 m from z 14300 (a rise hides the wood until its treetops come up behind it at about z 14370: no wall draws in), the exit every 15 to 30 m, the
  Closest view and sunset at z 14755 (about 1% of pixels), riding back at 14790, and 690 m out on both sides; picked from the menu and picked away again (the same frame as a ride that never had it).

## What they say

- **They reckon they are seeing things again**, a callback to the mushroom ride. Never drugs: `RING_BANNED` (`chatter.js`) is the trip's list but for
  "seeing things", the owner's own words for this one; the test scans every line.
- **First sight** (1 to 2.2 s after the ring stands there; the start is right at it, so it waits for the voices to load): a friend says one of their two `ringSee` lines; riding alone, the player's own rider does. 10 to 14 s after
  first sight, one of conversations 60 to 64 if its riders are on this ride (HowLau and Rootbeer; Gent, HowLau and Rootbeer; Pixie and Michelle; the Trooper and Bolt;
  the Mannequin and Ranger).
- **Once it is gone** (1 to 3 s after half of its fade, z 14763, long out of sight; the mushrooms begin at 14840 and "Did you see that?" would then be about them): one of
  conversations 65 to 69 ("Did you see that?" "See what?"), the same casts; no such cast, or no quiet for 5 s: a `ringGone` line. The player's Rootbeer holds the rut song
  until then (the wood has ruts, and it sang over the moment).
- **Once a visit**, at the chat's priority: a fall, a bonk or a shout comes first, nothing is said while the player is down, and a line that finds no quiet within 14 s is dropped.
- **Other rides are as they were**: `s.ring` (`main.js`) is '' unless this ride picked it, and the talk has its own random stream, so nobody's other lines move.
- Recording: `docs/voices.md` "Ring world lines". Nobody has heard them.

## What was built, and what was not

- **The land is untouched** (but for the wood of "The way out", on this ride only). The spot is the first long view's own open land, 540 m either side and 1450 m long, so the forest was already open
  there. No placement, ground or shader text changes for any other ride. **The catch**: it is a place an ordinary ride passes too (without the ring), and what
  stands there stands in the picture: a power line crosses the view for the first 350 m.
- **A part of the sky.** The band, and the planet with the moon, are two meshes given by direction alone, like the sky dome, drawn right after it
  (`renderOrder` 1000.1 and 1000.2, in the opaque list, premultiplied, at the far plane). So they stand still when the camera turns or lags, everything
  real stands before them, and one place's worth of riding moves them not at all: a ring 40 km in radius would not move either.
- **The shape.** The inside of a ring 40 km in radius and 4.4 km across, seen from its floor: at an elevation e it is `2 R sin(e)` away. That gives the
  flare at the foot and the narrowing for nothing. A true ring goes on narrowing as 1 / sin(e), and in the 20 to 30 degrees of sky a rider sees that is
  the outline of a **mountain** (tried first, at 6.8 and 8.6 km across: it read as a volcano). `flare` widens the foot and stops the narrowing above
  16 degrees or so: the rims then stand nearly upright. The picture is painted for the true ring and only stretched across.
- **The picture is painted once, offline** (`tools/ring_bake.py`): a ray is marched for each texel through a valley that climbs away with the ring, so near
  ridges stand before far ones and everything is foreshortened as it would be. The hills are real (the Swan Valley, Montana; USGS elevation, public
  domain); the river, lakes, forest, snow, clouds, cloud shadows and the trail are made. The haze is in it, worked out from the sky's own colours
  (`timeofday.js`: change those and bake again), so the land comes out of the sky's horizon with no edge. One picture for day and one for sunset; a
  ride fetches one.
- **The trail** starts up the band at the bearing where the real one goes out of sight, winds up it beside a river and is drawn 3 to 6 times too wide, or it
  could not be seen (as the long view's own far trail is).
- **Light that is not true**: the real sun stands ahead of the rider, so a real ring would turn its night side to him above 19 degrees. The band is
  lit from the left and a little behind all the way up.
- **What passes before it**: the sky dome's own drifting clouds (the same noise, worked out again) and its far ranges, which stand before the planet
  and close round the band's foot from 0.42 to 0.8 of the way to its rims; between them its land runs down into the valley.
- **The camera is tipped up** 0.17 rad (10 degrees) while all of it is there (`RING_TILT`), eased with it, not when looking back. The picture otherwise
  ends 15 to 20 degrees over the horizon, and the ring has hardly begun there. Nothing else about the camera changes. It is less with the camera
  nearer than 4 m, or the board went out of the bottom of the picture in the Closest view.
- **No light shafts by day** while it is there (`post.raysShare`): tipped up, the day's sun can come into the picture, and its shafts, which any bright pixel feeds
  (`raySun` 0), whited the whole picture out (seen in the Closest view). A sunset's are fed only from near the sun and stay.
- **It comes and goes** with where the camera is (`ringView`: in over the 110 m of the crest's approach, out inside the wood: "The way out"), at most 3% a metre, and
  once by itself over a second when its pictures come in late.
- **Fetched when picked, freed after**: nothing is loaded on a ride without it. The pictures are fetched within 400 m of where it shows, the shaders built
  off the frame (`warmPrograms`), and geometry, materials and textures let go 400 m past it or when another start is picked. The service worker keeps
  only files that were asked for, so nobody downloads them who does not pick it.

## Costs

`node tools/gpucost.cjs --views 13963 --time both`, with and without `--extra 'start=ring' --js '__tf.ring.ready'` (High, 844 x 390 at ratio 1, classic, the only backend it counts pixels on):

| At the same spot | Without | With |
| --- | --- | --- |
| Draw calls, colour pass (day / sunset) | 204 / 205 | 206 / 207 |
| Triangles | 0.909 M | + 176 |
| Shadow and post draws | 53 / 54, 12 | the same |
| Pixels written, times the screen | 1.21 | 1.36 (blended over the sky, the sky's cloud noise worked out again in each) |
| Texture memory | | + 7.7 MB with mips (worked out: 1024 x 1024 and 768 x 512 RGBA), given back after |
| Download, only when picked | | 113 KB day, 124 KB sunset |

In the wood (classic, day, z 14755 and 14690): 1.129 M and 1.187 M triangles, + 0.295 M and 0.352 M shadow; the ordinary forest at z 120 has 1.308 M + 0.369 M, and
the same z on a ride without the wood 0.688 M + 0.158 M.

A phone's own frame rate there has not been measured.

## What must not break

- `ring.on` is `startPick.kind === 'ring'` in Original's look (`LOOK2`, no kit, no `ART`), never in the lesson: other styles and `?look=0` have no ring.
- `ringplan.js` and `ring_bake.py` hold the same numbers (radius, width, margin, bearing, eye): the test compares them. Change one, change both, bake again.
- Nothing that lays out the world imports `ringplan.js`: `main.js` hands the wood over, and only on this ride. The ring's share changes only where `ringWood` is 1 (test).
- `ringSee` and `ringGone` are lines the player's own rider may say (`Chatter._can`), or a ride alone hears nothing.

## Known and left

- No water mirrors it (the lake at z 14480 to 14640 is ridden past with it standing there), and it casts no light on the land.
- Looking back there is no other half coming down behind you: a real ring's would.
- The speed at the top of the screen stands before the band when the trail points straight at it.
- A page reloaded after a lost WebGPU device comes back to the place without the ring, unless `?start=ring` is in the address.

## As CLAUDE.md had it before the way out and the talk (2026-12-25, verbatim)

```text
(the owner: "What if at some point you come to a place where it is like you are on a ring world like in halo?  Concept art out what that would look like?"; then, with a picture: "I think it would go straight up.  Like this."; then "Lets do it!") Only on a ride started there; land unchanged. `world/ringplan.js`, `ringworld.js`, `gpu/ring.js`; `ringworld.test`.
Conversations (`CONVOS`, 59): `voices.md`.
```
