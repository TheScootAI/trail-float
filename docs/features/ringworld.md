# The ring world (a test spot)

The owner, in order (December 2026): "What if at some point you come to a place where it is like you are on a ring world like in halo?  Concept art out what that would look like?" Then, with a reference picture (a tall, pale, blue-green band standing up out of a valley, flared at its foot, a planet and a small moon behind it): "I think it would go straight up.  Like this." Then, after the concepts and the offer of "a quick test in the real game: one spot where the trees open and the ring is standing there in front of you": "Lets do it!"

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
over the hills toward the ring's foot. It stays nearly to the lake, 500 m on, and is gone before the forest closes in at z 14800.

## What was built, and what was not

- **The land is untouched.** The spot is the first long view's own open land, 540 m either side and 1450 m long, so the forest was already open
  there. No placement, ground or shader text changes for any ride. **The catch**: it is a place an ordinary ride passes too (without the ring), and what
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
- **It fades** with where the camera is (`ringView`: in over the 110 m of the crest's approach, out over z 14450 to 14800 as the haze comes back, and 450 to 620 m
  to the side), at most 2% a metre, and once by itself over a second when its pictures come in late.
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

A phone's own frame rate there has not been measured.

## What must not break

- `ring.on` is `startPick.kind === 'ring'` in Original's look (`LOOK2`, no kit, no `ART`), never in the lesson: other styles and `?look=0` have no ring.
- `ringplan.js` and `ring_bake.py` hold the same numbers (radius, width, margin, bearing, eye): the test compares them. Change one, change both, bake again.
- Nothing that lays out the world imports `ringplan.js`.

## Known and left

- No water mirrors it (the lake at z 14480 to 14640 lies where it is already going), and it casts no light on the land.
- Looking back there is no other half coming down behind you: a real ring's would.
- The speed at the top of the screen stands before the band when the trail points straight at it.
- A page reloaded after a lost WebGPU device comes back to the place without the ring, unless `?start=ring` is in the address.
