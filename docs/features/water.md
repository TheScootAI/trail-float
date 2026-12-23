# Water (LOOK2)

The owner: "I want this to be at the level of quality where someone who does this for a living would be impressed... Start by
studying references of the real thing... Render it, zoom in, and compare it to your references. Check back-to-back frames for
flicker and strange motion... I'll notice small details like if one tree or the water in the background looks fake. If something
still looks off after a few tweaks, it's fine to throw it out and rebuild it."

Original with Clear Light only, behind `LOOK2` (`src/styles.js`): `?look=0` is the water and ground before. GLSL in
`world/water.js`, `world/terrain.js`; the same in TSL in `gpu/water.js`, `gpu/terrain.js`. **Change one, change the other.**

## The mirror: `world/watermirror.js`

No reflection pass. A flat sheet shows what a camera as far under the water as the real one is over it would see. So every frame
the CPU paints that view: 512 directions by 64 slopes (metres up per metre along), nearest thing first, 8 bits a channel (the root
of the light times the cover, and the cover). A thing `y` m over the water and `d` m off, from an eye `c` m over it, stands at the
slope `(y + c) / d`. The water before it is at slopes over `c / d`, the water past it under: **a tree on the near bank can never be
mirrored in the water beyond it, with nothing looked up by distance.**

- Trees: the forest's own billboard tiles (`learn`: `forest.atlas` read back once at load, each tile scaled down to 32 x 64 and
  every halving of that each way). Made-up shapes until they are in, and in the tests. Lit as the billboards are, times `DIM` 0.5,
  measured against the real trees on a far shore (`shotset --linear`). Everything within 60 m of a shore (from `forest.cells`).
- Banks: lines along the shore at 0.4, 2.6, 7 and 15 m up, their ends sinking into the next length, in light and dark patches fixed
  in the world (`patch`): in one flat colour a narrow stream was a green slab, with nothing for a ripple to break up.
- Plain things (`things`: a post, a reed, a hull, a sail that comes to a point): the great lakes' reeds, dock and boats
  (`greatlake.js` `mirroredThings`, `floatAt`). Anything else that stands in water: add a list the same way.
- Haze: painted for the whole way from the eye. The shader takes the water's own share off again, as the fog adds it to everything.
  Painting only the share beyond the water was twice too pale where ripples lift the read.
- After the picture, 16 rows of `gap`: how far off the water is, as a share of how far the shore behind it is. A ripple turns what is
  mirrored by `1 - gap`, so a bank's foot stays put; a read that falls under the shore's foot folds back up.
- Directions sit on a fixed grid of angles, so nothing crawls as the camera turns.
- `Water.reflect` runs after `env.update` and the boats: before, the first frame after a jump had the last place's haze.
- **Milky water with no banks in it, or a straight edge with bare bed past it, is water that has not streamed in** (two cells and two lists
  a frame; `t.water.pending.length`, `mirror.near.length`), not the shader. A boot and Start at build it whole (`restream`,
  `main.js`); a ride keeps up (13 mph into z 5117 and 6252: none pending, the same lists as a whole build).
- A cell the forest has not grown is looked for again every 20 frames (`RETRY`). Nothing near water: `update` returns before any work.

**Thrown out** (the first version, for the record): one height for each direction in 8 rows of distance. Everything under a crown's
line was filled, so each tree was a box: flat dark slabs with straight sides, a step wherever a row began, and loose dots where a
pixel chose between two rows. No softening of the reads helps when the data itself is a cliff.

## The surface

- Two layers of `rippleTexture()` (a slope sea, tileable, 256 x 256) with gusts from the noise texture, slick water between them.
  Waves too small for a pixel fade out (`lost`) and become roughness: higher sky, less Fresnel at a graze, and a longer smear.
- The picture is read four times up and down (`WATER.taps`, `blur`), hardly sideways: at a graze a wave turns what is mirrored up
  and down, so a trunk is a streak toward you and its sides are broken by the ripples that show, not blurred.
- The sky and the far mountains behind the trees are the dome's own functions, not copies: `env.js` `skyAirGlsl` / `farLandGlsl` (TSL:
  `gpu/sky.js` `skyAir` / `farLand`), with the haze of the moment in `shared.uAir`. So the range fades into the haze in the water as it
  does over it. (It had copies until the dome's haze changed: far water showed dark crags under a pale range.) The strip: `farRange`
  (`ranges2.webp`, handed over in `main.js`), read once, softer than it stands. `tests/lookranges.test.mjs`.
- Half the glow round the sun is mirrored too (`TIME.disc`, `WATER.glow`; all of it paled the orange): without it the water under a low sun was a dull brown with
  a few sparks. It is behind the trees, as the sparks are. Change the dome's glow (`SUN_GLOW`), change both waters.
- `aShore` carries minus the metres of water over the bed (`waterDepth`, the bed of `land.js` `groundHeight`; the test checks
  they agree). Clear in the shallows, its own dark green deep down.
- Sun sparks need one more read, only near the sun's direction, and never through a tree or a bank. At most `WATER.spark`: below.
- Colours: `WATER` in `world/water.js`, linear, before `LIGHT`.

## The sparks and the post chain

Seen at the pond (z 5154, day, stopped, looking toward the glitter): rows of round pale dots over the water, the stones and the
bank, and a pale veil that jumped from frame to frame. Taking only the sparks out of the shader took both away. Two causes:

- **The dots were the light shafts** (`post.js`, `gpu/post.js`). Each pixel of their half-size buffer looks at 28 points on its way to
  the sun, from a noisy start. A spark is as bright as the sun and a pixel or two high: a march hit it or missed it. The shafts
  are the sky's light, so with LOOK2 only what stands over the horizon feeds them (`RAY_SKY`, `util.js` `skyRow`: one dot product
  a step, no read). The sunset's even march (`raySmooth`) was tried first: it only turned the dots into soft blobs.
- **The veil was the bloom.** A spark was up to 14 times the sun's colour. The screen shows near white from about 2; all of it
  went into the bloom, and came and went with the sparks. By day `WATER.spark` 2 is the most a spark can be, which is just under where
  the day's bloom starts (`BLOOM_FROM`). At 3 the veil was half as strong but jumped as before: the bloom takes all of a pixel or none.
  The median brightness of the corner with the glitter, frame to frame in a pan: up to 10 before, 1 now, 1 with no sparks at all. A
  sunset's sparks (4.8 times a dim orange) are as they were.

A bright thing on the water has to be kept no brighter than it needs to look: the passes after it add up what the eye cannot see.

## The shore (terrain) and the fords

- The ground's height over its water goes in `aBerm.x` as a code under 0 (`shoreCode`): no new attribute. Gravel under the water
  and just over it, a dark wet strip, and a thin broken foam line where the bed is nearly flat.
- A ford's slabs are drawn once more as a transparent "wash" (`Water._wash`): wet to just over the water, a foam line round each.
  At most 6 draws, only by a ford. It copies the slabs' size and squash from `groundcover.js`: change both.

## Cost

Texture reads a pixel: noise 1, ripples 2, `gap` 1, picture 4, mountains 1 (only low in the sky), sparks 1 (only toward the
sun): 8 to 10, as before (7 to 10). The haze on the range and the sun's glow add an `exp` and three `pow`, no reads. No render pass. CPU: 1.1 to 2.1 ms a frame at the pond and the great lake (best of 400 on
the container, a loaded shared machine; the version before 0.7 to 1.2 in the same minutes: about 1.7 times), 0 away from water.
160 KB uploaded a frame (98 before). At load: the atlas read back a tile at a time. Phone frame rate: not measured.

## Not mirrored

The rider and friends, bridges, birds, boulders, a pond's own reeds, the cabin, landmarks and clouds.
