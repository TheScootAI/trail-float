# Pixar (art style 5, `?style=pixar`)

Merged into main from `pixar-hair` (2026-12-03); the launch page's fifth tile. How styles are picked and the rules
every style keeps: `docs/features/art-styles-plan.md`; its light is the Cartoon's (`docs/features/style-cartoon.md`).
The history below is the branch's, kept as written; where it says `OBJECTS`, `pickStyle` in `timeofday.js`, "this
branch's default" or `art-styles2.md`, read "Merged into main" first.

An experiment branch. Paths are from the repository root. The first experiments (`docs/features/style-cartoon.md`,
`style-watercolor.md`, since removed) changed light, colour and shaders and kept the scanned props and the grown trees.

The owner, of those: "Those are ok. Keep them. Make new branches though for 3 more. You used all the same
objects. I was thinking you would make all new objects. That everything would look different and have different
geometry. The trail and mechanics would be the same but all the objects would change. To look more like the
reference images we had." Then: "It is a full re-imagine of the worlds look and feel." And, with a picture of
big-headed 3D cartoon children: "Like for the pixar one, if the characters end up looking like this as an
example of how radically different i am willing to let you go, i would not be surprised."

This branch is that for the **Pixar / cartoon** look: rounded, smooth, chunky, bright. Everything drawn is a new,
simple shape built in code with its colour painted on its vertices. No scan, no photo and no downloaded
character is drawn.

**What does not change, at all:** `land.js`, `physics.js`, every picker, every collider, where every tree,
rock, log, flower and sign stands, the controls, the sound. The style is a look only.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "try a different art style that is a bit more cartoony.  Rounded and smooth.  Bright and colorful.  Same game, same layout, just different style." / "for cartoony i an thinking pixarish?"; then "Those are ok. Keep them. Make new branches though for 3 more. You used all the same objects. I was thinking you would make all new objects. That everything would look different and have different geometry. The trail and mechanics would be the same but all the objects would change. To look more like the reference images we had." and "It is a full re-imagine of the worlds look and feel." (Pixar: "Like for the pixar one, if the characters end up looking like this as an example of how radically different i am willing to let you go, i would not be surprised.").
- **Rejected first try**: the first styles reused all the same objects; the owner wanted new geometry everywhere.
- **Rules**: Original's shader text byte for byte; the same colliders as Original; one style knob set at a time.
- **Now** (2026-12-12): only the default art style is tested (`art-styles-plan.md`); in the mushroom grove Cartoon and Pixar keep their own look ("Should Cartoon and Pixar also turn Low-poly in the mushroom grove? - No").

## The switch

`src/styles.js` is the one registry and pick (the launch page, `tf-style`, `?style=pixar`); Original is the default
and the fallback. Its numbers are `timeofday.js` `STYLES.pixar`, handed on as `ART` (the cartoon family's knob)
when `STYLE_NAME === 'pixar'`; its own objects switch on `styles.js` `KIT === 'pixar'`. In Node there is no page:
`KIT` and `ART` are null, so the tests and the headless core see what they always saw.

`STYLES.pixar` is `STYLES.cartoon` (the light, the sky, the grade, the water's colours) (which objects are drawn is `KIT`, not a number here),
a stronger rim and sun, less fill in the shade, heaped clouds, taller far ranges and a painted ground.

## Why nothing moves

The world is fitted to a few numbers of the old objects. The style keeps every one of them:

- **Trees.** `forest.js` plants, clears, thins and collides by each prototype's `height`, `crownRadius`,
  `lowReach` and `trunkRadius`. `toonTrees(protos)` (`src/toon/trees.js`) takes the prototypes
  `world/trees.js` grew and measured and swaps only their geometry and materials. So ez-tree still grows
  the fifteen prototypes at boot (a few hundred ms) just to be measured, and still fetches its photos when
  it is imported (they are not waited for and not drawn). Baking the four numbers into a table would
  remove both: not done, because a table can go stale and the placement must stay exact.
- **Props.** `groundcover.js` scales rocks to obstacles and builds colliders from the scans' extents and
  the log's length and radius, and a cell's random draws pick among a fixed number of variants.
  `toonProps()` (`src/toon/props.js`) returns the same kinds, the same number of variants, and
  `SIZES`: the scans' own sizes (`tests/toon.test.mjs` holds them against `props.json` and checks each
  rock and stump fills exactly its box, standing on y = 0).
- **Flowers.** The Valley meadow cards are not loaded; the flower layer uses the pre-atlas branch of
  `_genCell`, which makes the same draws from the cell's `rng` (the atlas's species come from `mrng`).
- **Built things** (bridges, cabins, the lookout, skills features, docks, landmarks, the ambulance): the
  same parts lists, instanced from rounded unit shapes of the same extents (`unitBox`, `unitLog`,
  `unitRound` in `src/toon/kit.js`). No surface, rail, post or wall moves.
- **Riders.** A `ToonSkin` (`src/toon/character.js`) stands where a rigged `Skin` does, with the
  mannequin's `dims`: the pose solver, the idle motion, goofy, the ragdoll and the physics are untouched.
- **Animals and people on the trail.** `critters.js` `Kit` grows what hangs from the head bone (pivots
  included) and fattens the rest; the poses and `fauna.js` / `passersby.js` are untouched.

Checked on the built page (High, phone size), `?style=default` against `?style=pixar`: the same tree count,
the same hash of every forest cell's `solids` and instance matrices and of every ground cover cell's
`solids`, round z 120, 2600, 3700 and 9000 (see "Checked" below).

## What is drawn

| Thing | Pixar style | Module |
| --- | --- | --- |
| Pines (4) | a fat red-brown trunk with root toes and painted grooves, 4 to 6 stacked scalloped skirts, teal underneath | `toon/trees.js` |
| Oaks, ashes (4) | a brown trunk, limbs, a crown of 7 to 9 lumpy blobs | `toon/trees.js` |
| Aspens (3) | a pale trunk with dark eyes, a tall gold blob crown | `toon/trees.js` |
| Bushes (3), brush | a mound of blobs; pink or cream berries on two of them | `toon/trees.js` |
| Charred trees | the same trunks in charcoal, bare stubs on the pines | `toon/trees.js` bark material |
| Far trees | the forest's impostor atlas, baked from the new meshes | `forest.js` (unchanged but one line) |
| Rocks, boulders, slabs, jump boulders | smooth lumpy stones, grey-violet, pale tops, moss caps on half | `toon/props.js` |
| Logs, stakes, stumps | a fat log with pale ringed cut ends and a knot; flaring stumps with ringed tops | `toon/props.js` |
| Ferns, grass clumps | rosettes of arching saw-edged fronds; tufts of curved blades | `toon/props.js` |
| Far grass, flowers | a 7-blade tuft per old card; two big six-petal flowers with gold hearts per clump (only the petals take the cell's colour) | `toon/props.js` |
| Windfall branches | mushrooms: red with spots, tan, violet | `toon/props.js` |
| Roots | the lofted roots the game had (they are the obstacle's own profile), plain bark colour | `groundcover.js` |
| Ground, trail | painted: clean colours in soft two-tone blotches, pale dabs in the grass, an orange ribbon of tread. No photos, eight texture reads fewer per pixel | `terrain.js` (`ART.ground.paint`) |
| Sky | heaped cumulus with clean edges lit from the sun's side, taller far ranges | `env.js` |
| Water | the cartoon style's colours | `water.js` |
| Bridges, cabins, lookout | chunky rounded planks, logs with domed ends; honey timber, a red roof, a teal door | `structures.js` |
| Skills features, docks, boats, landmarks, ambulance | the same parts, rounded | `skills.js`, `greatlake.js`, `landmarks.js`, `rescue.js` |
| Signs | the same panels (they are colliders, and "Brown and white" is the owner's), a rounded post | `signs.js` |
| Riders (all nine) | a big round head with big eyes, brows, a smile and rosy cheeks, a pear body, fat limbs, mittens, chunky shoes; each in its own outfit (below) | `toon/character.js` |
| Board | the same board, matte toy colours, a gold hub, 22% wider | `rider/board.js` |
| Animals, hikers, bikers, onewheelers | 45% bigger heads, 22% fatter, rounder tubes, brighter coats | `critters.js` `Kit` |
| Dust | round puffs with a clean edge | `rider/dust.js` |
| HUD and menus | rounder font, chunky buttons with a pressed edge, gold and navy | `index.html` (`html.pixar`) |

### The riders

`CAST` in `src/toon/character.js`. Identity kept from the game's characters:

| Rider | Look |
| --- | --- |
| Rootbeer | black skate helmet covered in stickers, sunglasses pushed up on it, a grey-white beard, black T-shirt with a grey mark, black forearm guards with a red wrist strap, light grey shorts, black knee pads, white socks, navy shoes, **race plate 51 on the left thigh** |
| HowLau | grey helmet, black hair, grey pullover with a stand collar and a gold crest, navy shorts, black pads, pale shoes, **race plate 59 on the left thigh** |
| Michelle | two big hair puffs with pink ties, lashes, an orange-red striped top, yellow trousers |
| Trooper | a sand-coloured armoured suit: a round helmet with an amber visor, dark joints and bands (rides goofy) |
| Gent | a bowler hat with a band, a moustache, a dusty pink coat and trousers, a dark red bow tie |
| Bolt | a white robot: a glowing blue visor, blue joints and stripes |
| Ranger | a campaign hat with a pinched crown, red and black check flannel (as stripes), khaki trousers, an ochre pack with a blue bedroll (rides goofy) |
| Pixie | brown skin like Michelle (she is her clone), a spiky violet pixie cut (her own, not Michelle's puffs), mint glasses and headphones, a white top, hot pink trousers, white knee pads |
| Mannequin | a wooden doll in a white helmet, an orange hoodie with a hood, navy trousers, a pack |

**Hair** (the owner: "for the pixarish version some of the chararacters hair on the back is just like three
clumps. Need to fix that, it looks weird. Only worry about it on the actual Pixar branch."). The chase camera
looks at the back of the head, and three separate tufts there read as blobs (on HowLau, as sunglasses worn
backwards). Hair is now ONE shell: `hairShell()` in `src/toon/character.js`, a grid wrapped round the skull
from under the hat (or from the crown: Michelle's and Pixie's caps) down to a hairline that is an edge of
the mesh, its last row tucked under the scalp. Rootbeer and HowLau: short, from inside the helmet to the
nape, behind the ears. Gent: neat, up to the bowler's brim. Ranger: shaggier, over the collar. Michelle and
Pixie: the cap now comes down to the nape (the back of the head was bare skin below a band); Pixie's ends in
points. The tufts across the brow, the puffs and the spikes are as they were. Do not go back to blobs for
the back of a head; a new hat needs its `top` latitude under its brim, or the shell shows through the crown.
Triangles a rider: Rootbeer 5348 to 5300, HowLau 5284 to 5236, Gent 5332 to 5284, Ranger 5912 to 5864,
Michelle 5116 to 5272, Pixie 5556 to 5760; Bolt, Trooper and the Mannequin (no hair) unchanged.
`tests/toon.test.mjs` ("hair is one shell").

A plate is a small canvas texture on a bent quad that stretches with the thigh; everything else is vertex
colour on one material. Limbs are turned so a knee's pad faces the way the knee bends.

## Merged into main (2026-12-03)

- **Conflicts** (after Watercolour, Cartoon and Storybook were in): `main.js`, `timeofday.js`, its test, `env.js`,
  `forest.js`, `groundcover.js`, `terrain.js`, `board.js`, `dust.js`, `critters.js`, `greatlake.js`,
  `landmarks.js`, `signs.js`, `skills.js`, `structures.js`, `README.md` and the cartoon write-up (its popmeter
  numbers and shortfall went into `style-cartoon.md`). Storybook and Pixar hook the same lines: each is now a
  three-way pick, `KIT === 'storybook' ? … : KIT === 'pixar' ? … : <Original>`, Original always last and as it
  was. The two kits' same-named helpers are imported under other names (`unitBox as toonBox`, `unitLog as
  toonLog`, `flowerGeometry as toonFlowerGeometry`). (The plan asked for a `KITS` table here; chained ternaries
  were kept, so Original's lines did not move: a table is a later refactor.)
- **`OBJECTS` is gone**: every use is `KIT === 'pixar'`; the branch's default and `pickStyle` went, and
  `tests/toon.test.mjs` now checks the pick is `styles.js`'s and that `KIT`, `ART` are null in Node.
- **Menus**: the branch added a class `pixar` to the page with a skin that changed borders and fonts. Now
  `<style id="style-pixar">` keyed on `html[data-style='pixar']`: colours, radii and shadows only (the border
  widths and the rounded font were dropped, they change sizes).
- **Original is unchanged**: the same program-source hashes as before at z 700 day and sunset High, z 1558 day and
  a great lake at sunset (63, 64, 62, 73), the watercolour's too (56, 57, 55); shots against the build before
  (mean |d| of 255): day High 0.94, day Low 0.42, sunset High 0.06, Workshop 0.00, title 3.04 (moving background).
- **Colliders are the default's**: forest and cover `_genCell` hashed over 12 places, the same under
  `?style=pixar` as `?style=default` (2840 trees, 1510 trunk colliders, 1035 cover colliders; the hash does change
  under `?crowd=0`, so it sees the data).
- **Original beyond the fixed views**: `?start=` bridge, skill, landmark, lake, split and boulders and Ride over,
  Original against the commit before these merges (mean |d| 0.04 to 1.83; the Ride over 9.4, its camera a step
  further on: the view waits on wall time, the same ambulance and medics in both).
- **Looked at** (software GL, High, 844 x 390): day and sunset at the start and z 700 with the headlight;
  `?start=<kind>:1` for every kind (bridge, burn, lake and skill at sunset too); look behind, Ride over, Times,
  pause, the Workshop; a wipe-out mid-fall (the ragdoll drives the toon body), Ranger (goofy, a friend along);
  the title's steps at 844 x 390, 390 x 664 and 874 x 292 (no scrolling); the launch page (tap the tile, Let's
  Float!, `__tf.style` is `pixar`, saved as `tf-style`). The tile picture is re-shot from the merged code.

## Layout (for CLAUDE.md)

CLAUDE.md was not edited on this branch (the brief said not to), so `tests/docs.test.mjs` fails on
"every src module is in the Layout tree" until these lines are added under `src/` (and `toon.test.mjs` to
the tests list):

```
  toon/
    kit.js  the Pixar style's modelling kit: blobs, lathes, tubes, chunky boxes, painted vertices
    trees.js  its trees and bushes, on the grown prototypes' measurements
    props.js  its rocks, logs, stumps, ferns, grass, flowers, mushrooms (the scans' sizes)
    character.js  its riders: ToonSkin, CAST
```

A Features entry for CLAUDE.md:

```
### Pixar art style
(the owner: "I was thinking you would make all new objects. That everything would look different and have different geometry. The trail and mechanics would be the same but all the objects would change."; "It is a full re-imagine of the worlds look and feel.") The fifth launch tile, `?style=pixar`. `src/toon/`, `styles.js` `KIT`, `timeofday.js` `STYLES.pixar` (as `ART`); `tests/toon.test.mjs`.
Must not break: a look only; a prop's `SIZES`, variant counts and a tree's four measurements are the old objects' (placement and colliders read them); the default look's shader text stays byte for byte.
Details: `docs/features/style-pixar.md`.
```

## Measured (`tools/gpucost.cjs`, 844 x 390, software GL)

Classic (`?style=default`) -> Pixar. Draw calls and triangles are the colour pass + the shadow pass; `frags`
is fragments written per screen pixel; `ms` is SwiftShader's time for the scene render (a CPU rasteriser: a
rough relative measure of work, noisy, nothing like a phone's frame time). Autopilot, Rootbeer and two friends.

| View (High) | draw calls | triangles (M) | frags x screen | ms scene |
| --- | --- | --- | --- | --- |
| forest z 120, day | 175 + 78 -> 153 + 51 | 1.317 + 0.452 -> 0.388 + 0.074 | 1.61 -> 1.34 | 2014 -> 214 |
| meadow z 496, day | 149 + 62 -> 124 + 35 | 0.788 + 0.200 -> 0.462 + 0.054 | 1.44 -> 1.24 | 628 -> 203 |
| lookout z 1040, day | 156 + 57 -> 127 + 30 | 0.777 + 0.172 -> 0.481 + 0.049 | 1.45 -> 1.25 | 476 -> 150 |
| stream z 1558, day | 156 + 57 -> 131 + 30 | 0.714 + 0.200 -> 0.454 + 0.045 | 1.58 -> 1.40 | 609 -> 165 |
| forest z 120, sunset | 175 + 78 -> 154 + 51 | 1.318 + 0.586 -> 0.388 + 0.092 | 1.61 -> 1.33 | 1846 -> 190 |
| meadow z 496, sunset | 150 + 78 -> 125 + 51 | 0.788 + 0.345 -> 0.462 + 0.073 | 1.44 -> 1.24 | 1097 -> 181 |
| lookout z 1040, sunset | 155 + 61 -> 128 + 34 | 0.756 + 0.222 -> 0.481 + 0.056 | 1.46 -> 1.25 | 486 -> 149 |
| stream z 1558, sunset | 157 + 61 -> 132 + 34 | 0.713 + 0.265 -> 0.454 + 0.055 | 1.58 -> 1.40 | 674 -> 164 |

| View (Low, day) | draw calls | triangles (M) | frags x screen | ms scene |
| --- | --- | --- | --- | --- |
| forest z 120 | 176 + 77 -> 153 + 50 | 0.649 + 0.233 -> 0.261 + 0.047 | 1.65 -> 1.31 | 756 -> 160 |
| meadow z 496 | 146 + 60 -> 122 + 34 | 0.442 + 0.133 -> 0.264 + 0.044 | 1.19 -> 1.12 | 459 -> 134 |
| lookout z 1040 | 152 + 55 -> 123 + 28 | 0.453 + 0.134 -> 0.285 + 0.042 | 1.21 -> 1.12 | 347 -> 132 |
| stream z 1558 | 147 + 55 -> 122 + 28 | 0.415 + 0.147 -> 0.260 + 0.038 | 1.49 -> 1.36 | 378 -> 116 |

Read honestly:

- **Triangles**: 36% to 71% fewer in the colour pass, 73% to 84% fewer in the shadow pass. The grown trees
  were 13k to 22k triangles each near the camera and a new one is a few hundred to three thousand; the
  scans were 260 to 2,600 and a new prop is 20 to 330. Grass and flowers went the other way (a tuft is 21
  triangles where a card was 6, a flower clump 82 where it was 4): the meadow still ends 41% down.
- **Draw calls**: about 25 fewer in each pass. Each rider is one skinned mesh (13 rigid bones) plus a race
  plate where it has one; a downloaded character was several meshes. A first version with a mesh per body
  part was 41 calls UP in the colour pass and 36 up in the shadow pass: that is what the bones are for.
- **Fragments written**: 7% to 17% fewer. Nothing is alpha-tested any more (no leaf cards, no grass cards),
  so nothing is shaded and thrown away either; the tool does not count discarded fragments, so the real
  saving on the old look's cards is larger than these numbers.
- **Per fragment**: the ground reads no photos (eight texture reads fewer, no parallax), trees, props and
  riders read none at all; everything but the ground and the timber is plain Lambert.
- **Downloads not made**: the ground photos, the scanned props, the Valley card atlas, the timber photos
  and the rider `.glb` files. The tree photos are still fetched by ez-tree (see "Why nothing moves").
- **Not measured**: pop-in (`tools/popmeter.cjs`). The LOD distances, cross-fades and the caster rule are
  the game's own, but a solid crown swapping to its impostor may show more or less than leaf cards did.
  Frame rate on any real GPU: there is none here.

## Checked (final code)

- **Colliders and placement**: on the built page, `?style=default` and `?style=pixar` give the same tree
  count and the same hash of every forest cell's trunk `solids` and instance matrices and of every ground
  cover cell's `solids`, in 27 forest cells and 105 cover cells round each of z 120, 2600, 3700 and 9000.
- **The classic look**: with `?style=default`, the source of every compiled shader (vertex and fragment,
  hashed one by one) and `renderer.info`'s triangles and draw calls are the same as a checkout of the commit
  this branch started from (2aa7831), at forest z 120 day High, stream z 1558 sunset High, cabin z 2562 Low
  and meadow z 496 Ultra. (At Ultra two sources differ between two runs of the SAME old build as well, so
  that view was compared run against run until a pair matched.)
- **Tests**: `node tools/testsum.mjs`: 580 pass, 1 fails: `tests/docs.test.mjs` "every src module is in the
  Layout tree" (the four `src/toon/` modules; see "Layout" above: CLAUDE.md was not to be edited here).
- **`?style=cartoon`** still draws (one forest screenshot looked at); its code paths were not edited, but it
  was not compared shader by shader with its own branch.
- **A production build** (`vite build`) bundles.
- Looked at, phone size and 1280 x 720, day and sunset: the start, forest, meadow, lookout, stream and ford,
  great lake, cabin, both kinds of bridge, a brush run, a burn, berms, a landmark, a skills feature, a fall
  (the ragdoll drives the new body), all nine riders, a deer, a bear, a squirrel, a hiker, a biker, a
  onewheeler, the title screen, the Workshop.

## Shortfalls (honest)

- It is a low-polygon cartoon, not a Pixar film frame: no textures at all, no subsurface skin, no soft
  ambient occlusion, no fur or cloth. Shapes are smooth-shaded but a pine's skirt still shows its facets
  close up.
- Riders' faces are simple (eyes, brows, a smile); there are no fingers, no facial animation, and the hair
  is a smooth painted shell with a few tufts or spikes, no strands. Rootbeer and HowLau are cartoon versions of their outfits, not likenesses.
- Animals, people on the trail, landmarks, skills features, docks, the ambulance and the board are the
  game's own models re-proportioned or rounded, not new models.
- Signs' faces and the roots are the game's own.
- The Workshop is its own scene with its own light: the board there has the toy materials, nothing else changes.
- ez-tree still grows the prototypes and fetches its photos (see "Why nothing moves").
- Not verifiable here (no GPU, no phone): frame rate, how it feels at speed, whether the saturated palette
  is comfortable on a phone screen in daylight.
