# Art styles

An experiment branch: the same game drawn in other looks. Paths are from the repository root.

The owner: "I would like for you to make a branch and try a different art style that is a bit more cartoony.
Rounded and smooth.  Bright and colorful.  Same game, same layout, just different style." ... "another branch
with an art style that is like water colors(?)." ... "And if you have any other ideas feel free to make a
branch and try." Then: "Maybe even have one where the art style changes in different sections when you come out
of the forest or over a hill or something."

A style is **a look only**. Nothing in `land.js`, `physics.js`, the pickers, the colliders, the menus or the
sound reads it: the world, where every tree, rock and flower stands, the controls and the headless tests are
the same in every style.

## The switch

| URL | Look |
| --- | --- |
| (nothing), `?style=journey`, anything unknown | **Journey**: the look changes by section of the trail (this branch's default) |
| `?style=default` | the look the game has always had |
| `?style=cartoon` | **Cartoon** (Pixar-ish), the whole ride |
| `?style=watercolor` | **Watercolour**, the whole ride |
| `?style=ink` | **Ink and wash**, the whole ride |

- `pickStyle(params)` in `src/timeofday.js` (pure; `tests/timeofday.test.mjs`). There is no menu pick and
  nothing is stored: a URL parameter, for comparing looks on one build. An experiment must not leak into a save.
- It is decided once when the module loads, like the time of day. The exports the renderers read: `ART` (the
  cartoon's numbers or null), `STYLE` (the watercolour's or null), `INK` and `JOURNEY` (booleans), and `TIME`
  (the time of day's preset with the cartoon's or the watercolour's light laid over it; the preset object
  itself otherwise).
- The three single styles are **built into shader text at boot**: a number a style stands for is a literal
  in the GLSL, and every line of style GLSL is left out of the default style's text. A change is a reload.
- The journey is **one set of shaders that work the look out per fragment from where the fragment is** (below,
  "The front"): each style's numbers are literals in its text too, and what changes as you ride is one small
  uniform, the gates round the camera.
- In Node there is no `location`: the style is always `default`, `TIME` is the preset object itself. The
  headless tests and the autopilot see the game as it has always been.
- **`?style=default` is unchanged.** Checked on this branch's final code: the source of every compiled
  program (`gl.getShaderSource`, vertex and fragment, the `SHADER_NAME` line aside) is identical between the
  build before any style (2aa7831) and this build with `?style=default`, at forest z 120 day High, stream z 1558 sunset High, great lake z 3700 day Low and meadow z 496 sunset Ultra (124 to 128 shaders a view, none different; all four before the journey's grade was split into four programs, the forest and the stream again on the final code). Again, all four views, with the front (220 to 224 shader sources a view, vertex and fragment counted apiece: none different), and the three single styles against the branch before the front (cartoon z 496, watercolour z 2063, ink z 1100 at sunset: none different).
  (The watercolour branch had renamed a variable in the default grade and the ink branch had left blank lines
  in the default ground shader: both put back.)

## Journey (the look changes by section)

The owner: "Maybe even have one where the art style changes in different sections when you come out of the
forest or over a hill or something." Then, asked how it should change: "I just wanted to try it to see if it
would be technically possible. And it would be by section. I don't expect a tree in front of me to transform
from one art style to another. I expect to come over a ridge and the other side is different, out of the
trees to a different style, etc."

It is technically possible, with limits (below). `?style=journey`, this branch's default.

### The sections

The trail is cut at each place's own doorstep, a **gate** (`journeyGate` in `src/timeofday.js`), and from one
gate to the next the whole picture wears the style of that place's kind (`JOURNEY_MAP`):

| Place (every 520 m, `land.js` `PLACE_ORDER`) | Gate: where the look changes | Style from there to the next gate |
| --- | --- | --- |
| the start (before the first place) | | the game's own look |
| meadow | the edge of its clearing (`s0 - half`): out of the trees | **cartoon** |
| mountain | the crest (`s0`, the lookout): the other side is different | **watercolour** (the way down, a vista's valley or a long view, fading into the pale horizon wash). It was ink until the owner said "I don't really like ink and wash" |
| stream | 60 m before the water | the game's own look |
| lake | the end of the lake (`s0 - half`) | **watercolour** |
| cabin | 60 m before it | **cartoon** |
| river (and its long bridge) | 60 m before it | the game's own look |
| great lake (a meadow's slot) | where the shore begins (`s0 - half`) | **watercolour** |
| Sidewinder (two slots) | its top | the game's own look |

On the first 4 km: default to z 389, cartoon (the meadow, and on up the mountain) to the crest at 1040, watercolour to
1498, default to 1964, watercolour (the lake) to 2530, cartoon (the cabin) to 3032, default to 3490, watercolour
(the great lake) to 4060, default down the Sidewinder. A new look about once a minute at 20 mph.

`journeyZone(z, land)` gives the section for a trail position (a world z: the trail only ever runs on in z):
`{ k, type, style, from, to }`. It is pure:
it reads `placeAt(k)` records (handed in as `{ placeAt, PLACE_PERIOD }`) and nothing else, never the ground.
`tests/journey.test.mjs` walks every metre of 31 km: the sections tile the trail, every kind of place has a
style, all four styles occur, a mountain's look begins at its crest, every other place wears its style at
its centre.

### The front (how the look changes at a gate)

The owner, of the first version (which eased the whole screen from one look to the next in two seconds when
the player crossed a gate): "The one thing about the Journey is I was hoping the transition would be like you
see the different style coming in the horizon and then you cross over into it. right now it just morphs to
the new style. Maybe that is a technical reason?" It was a choice, not a limit. Now:

**The look is a function of world position, not of time.** Every point of the world wears the style of the
section its own z lies in. Between two sections the styles' numbers blend across a band `FRONT_WIDTH` = 80 m
deep, centred on the gate (a smoothstep in z: `frontStep`, `frontWeights` in `src/timeofday.js`). That band is
the **front**. It is fixed to the ground: a point's look never changes, whoever looks at it, from wherever,
whenever. So:

- Ahead of a gate the next section already wears its look. From the far side of the haze it shows first in
  the sky and in the far haze ahead, then on the ground and the trees as they come out of the haze, and it
  comes down the picture as you ride up to it.
- You ride through the band (9 s at 20 mph) and are in the new look. Behind you (riding switch, or turned
  round) the old look is still there, the other side of the same front. Whichever way you ride it is right:
  nothing knows which way you came.
- You can stop in the band: the picture just stays as it is. There is no fade to wait for, no hysteresis, no
  snap after a respawn or a `?start=`.
- Nothing in view is transformed. A tree, a plant, a rock or a plank is one look all over (it is drawn with
  the look at its own base, below), and it keeps that look for good.

**How each fragment knows.** One uniform, `shared.uJF` (`env.js`; `frontUniform` in `timeofday.js` writes it,
`main.js` `stepJourney` every frame): the `FRONT_GATES` = 6 gates nearest the camera, each `[z, the change
there in the cartoon's share, the watercolour's, the ink's]`, then `[the three shares below the first gate, the
sky's distance]`. The GLSL `owJShare(z)` (`FRONT_GLSL`) adds up the soft steps and returns the three shares at
a world z; a style's number is then the default's plus those shares of the difference, with all four styles'
values written into the shader text as constants (`jl('fog')` and so on, from `journeyLooks`). No texture is
read for it, and nothing is compiled or swapped on the way.

| What | Which z it takes its look from |
| --- | --- |
| the ground (and ruts), water | the fragment's own (`OW_J_PIXEL`: worked out per fragment, because far ground triangles are large and change with the level of detail) |
| trees (leaves, bark, every level of detail, the far impostors), grass and flower cards, plants, rocks, logs, planks, signs: anything instanced | the instance's own origin, in the vertex shader: **one look per object** |
| riders, boards, cabins, landmarks, everything else built in | the vertex's own (they are small against 80 m) |
| the haze in front of a thing | near, the thing's own place; as the haze hides it, the look `sky distance` along the view (`owJHazeShare`) |
| the sky dome, its clouds and far ranges | the look `sky distance` along the view direction: `FRONT_SKY / fog density` (420 m on High in the forest), at most `FRONT_SKY_MAX` 700 m; straight up, the look where the camera is |

The last two rows are one rule on purpose: a thing lost in the haze is exactly the colour of the sky behind it
in both looks and everywhere between (the old rule that hides where the forest stops). And they are why the
next look is seen from far: in the forest the haze hides 95% by 280 m, so the ground's own front cannot be
seen from farther than that, but the sky ahead and the haze at the tree line turn 380 m before the gate.

**What is per fragment** (each is the look at that fragment's z; table of the numbers below): the sun's colour
and strength, the sky's and the ground's fill light, the haze's colour, the sky dome, the exposure and the
split tone (shade tint, light tint, saturation, contrast: `owJTone`, in the fog chunk, where every material ends),
the ground's washes, the water, the cartoon's plant, bark and rock colours.

**What is still one number for the whole screen**, taken from the look where the PLAYER is in the front
(`frontWeights(sim.z)` -> `journeyLook` -> `Post.setLook`, `Environment.setLook`), so it turns with the
player's place in the band and not with time:

- **the watercolour's paper** (pooling, bleed, washes, tooth, bare corners) and **the shafts and the bloom**.
  They are passes over the finished picture; to mix them per pixel the grade would need the scene's depth,
  which costs a resolve of the multisampled depth buffer every frame (not needed by day otherwise), and both
  looks' passes would run in the same frame for as long as a watercolour section is in view (some 400 m of
  every approach): the cost rule below forbids that. They stay staggered: the shafts and the bloom fade out
  over the first half of the band (the 40 m before the gate), the paper comes in over the second half (the
  40 m after it), and no frame draws both.
- the vignette (0.34, 0.2 cartoon, 0.1 watercolour) and the strength of the sky's image-based ambient light
  (0.4, 0.3 watercolour).
- the HUD's pen colours (ink only; no section is ink).

So, honestly: coming to a watercolour section you see its pale haze, its sky, its light and its washed
ground ahead, and ride into them; the paper itself comes over the whole screen as you cross the second half
of the band. Coming to a cartoon section or back to the game's own look there is nothing screen-wide but the
vignette and, out of a watercolour section, the paper leaving and the glow returning.

Knobs (`src/timeofday.js`): `FRONT_WIDTH` (the band; 40 to 120 is sane: narrower reads as a wall across the
meadow, wider and the two looks are never both pure in one picture), `FRONT_SKY` and `FRONT_SKY_MAX` (how far
ahead the sky and the far haze show the next look), `FRONT_GATES` (how many gates the shaders know: every gate
within `FRONT_CLEAR` 900 m of the camera is one of them, so one enters or leaves the list only far out of
sight; the test walks the trail), `JOURNEY_MAP` and `journeyGate` (which look, from where).

`tests/journey.test.mjs`: behind a band the old look whole, ahead of it the new, never a step between; a
point wears the same look from wherever the camera is (the gate window never changes a point within 900 m);
sections are longer than two bands; the uniform gives the shader the same shares as `frontWeights` (the GLSL's
formula in JS), and a pin is one look at every z.

`tools/front.cjs` is the measure of the front itself: for a gate and a distance before it, the same frame
pinned to the look behind (A), pinned to the look after (B) and as the journey draws it (U; the screen-wide
part the journey's own in all three), and per third of the picture how far U has gone from A toward B.

### What is a number, and what is left out

Nothing is compiled, swapped or rebuilt at a gate. Three's own lights, haze colour and exposure stay the
default look's for the whole ride; a fragment takes its own look's share of each from the front. The four
styles' numbers are `journeyLooks(time)`, built from the single styles' own tables, so a pure share is that
style's numbers (the test holds it).

**In the front (per fragment or per object; a constant in the shader text, weighted by `owJShare`)**

| What | Where |
| --- | --- |
| sun colour and intensity (a ratio to the default's on three's own light), the hemisphere's sky and ground colour and intensity (three's own formula with the look's colours) | the patched `lights_fragment_begin` (`env.js`); the far-tree impostors' own light in `forest.js`. Only in a scene with haze (`USE_FOG`): the Workshop is not touched |
| the haze's colour | the fog chunk (`FOG_COLOR_GLSL`), the landmarks' far fog |
| exposure and the split tone (shade tint, light tint, where it turns, saturation, contrast) | `owJTone`, last thing in the fog chunk and in the sky's shader (the grade has none in the journey) |
| the sky dome: horizon, zenith, far ranges, cloud colours, cloud cover and edge, how soon it turns blue | `SKY_FRAG` (`env.js`) |
| the ground: how coarse the photos are read, bump strength (no normal map is read at 0), the cartoon's flat colours, a little more floor grass, the watercolour's mottle, the ink's pen line along the tread, parallax (not worked out at 0) | `owJG`, `owJG2` in `terrain.js` (and the ruts, which share its patch) |
| water: shallows, deep and far-bank colours (cartoon), marbled washes and the mirror's cap (watercolour), the sky it mirrors | `water.js` (the great lake's sheet too) |
| the cartoon's cleaner, brighter plants (grass and flower cards, scanned plants, tree leaves), its red-brown bark (pale on aspens), grey-violet rocks with moss on top | `owJ.x` in `groundcover.js`, `trees.js`; behind `if (owJ.x > 0.0)` |

**For the whole screen, from the look where the player is**

| What | Where |
| --- | --- |
| light shafts and bloom: their share (`glow`), gone by the middle of a band; at 0 neither pass is drawn | `Post.glow` |
| the watercolour's grade (pooling and bleed, washes, paper tooth, bare corners): its share, from the middle of a band on | `uPaint`; only in the grade programs built with `J_PAINT` (see Cost) |
| the ink's grade (dev pin only) | `uInk`, `J_INK`; the depth buffer is resolved only in frames with ink |
| the vignette; the strength of the image-based ambient light | `uVignette` (`post.js`); `scene.environmentIntensity` |
| the HUD in pen on the paper (ink) | `body.ink`, the colours eased in CSS (`index.html`) |

**Not in the journey at all (they stay as in the default look, in every section)**

These are baked into shader text, textures or geometry in the single styles, and a uniform path would cost
every material or every leaf fragment:

- **Cartoon**: the drawn rounded leaf clumps (a different texture, baked into the impostor atlas too), the
  thinned crowns that go with them (other geometry per LOD and for the shadow casters), the near-camera leaf
  fade, the trunk flare, softer bark and rock bumps, the rocks' coarser mip, the rim of light by day, the
  softer water glint, more light through leaves, the bloom's strength. So the journey's cartoon is the
  cartoon's **light, sky, grade, ground, water and colours on the game's own trees**: clearly brighter and
  cleaner, but not the single style's rounded crowns. `?style=cartoon` is the full one.
- **Watercolour**: the banded light on solid things (riders, boards, trunks, rocks), the painted shadow edge,
  the pigment mottle on solids and the stepped leaf light. They live in three's global light and fog chunks,
  which every built-in material shares and which have no uniform of ours; reaching them would mean a uniform
  on every material in the game. The journey's watercolour is the paper grade (which carries most of the
  look), the palette, the washed ground and the marbled water.
- **Ink**: complete, but for the Workshop (drawn straight to the canvas in the journey).
- In every section: the sun's own glow in the sky, the haze's tint toward the sun and the sky's scatter are
  the time of day's (`OW_FOG_SUN`, `scatter`, `disc`: constants in every material).
- The sky's image-based ambient light is baked once at boot from the default sky.
- Far-tree impostors keep the default look's colours (the atlas is baked once), so in a cartoon section
  distant trees are a little duller than near ones.

### Rules that must not break

- At run time the journey changes **only uniform values** (the front's gates, the grade's shares, the ambient
  strength). Never a define, a `needsUpdate`, a light's colour, a render target made or resized, a texture or
  geometry swapped.
- **The look is fixed to the world.** Whatever picks a look takes it from a WORLD position (a fragment's, a
  vertex's, an instance's origin, a point along the view ray from the camera), never from a screen position and
  never from time. Anything keyed to the screen or eased in time would swim or morph as the camera moves: the
  owner found the first watercolour "too wavy" (nauseating), and asked for the front because the fade "just
  morphs". `tools/swim.cjs` and `tools/front.cjs` are the checks.
- One look per object where an object is drawn as one (anything instanced: the look at `instanceMatrix[3]`).
  A tree's leaves, bark, lower levels of detail and impostor must all take the same origin.
- A share that is exactly 0 must cost nothing: the grade then draws the program without that part, and a
  material's part is behind `if (share > 0.0)`. Outside a band the shares are exactly 0 or 1 (a clamped
  smoothstep), so in a section the picture pays for that section's style, not for all of them.
- The front adds **no texture read**: the shares are arithmetic on one uniform.
- No frame draws two looks' post passes (`Post.setLook`, `late`): the glow is gone by the middle of the band
  and the paper only begins there.
- The shafts' and the bloom's passes, and the grade programs a section can ask for, are drawn once on the first
  frame even where a ride begins in a section without them (`Post.render`, `warm`): otherwise their programs
  compile at the first gate into a section that has them.
- A gate enters or leaves the shaders' list only out of sight (`FRONT_GATES`, `FRONT_CLEAR`; the test). A long
  view (the ground drawn to 1500 m) is the one place something that far is seen: there a far-off section's look
  can change as its gate enters the list, beyond 900 m.
- `journeyZone` reads place records only. Never call it at module load (`setCourse` must run first).
- `?style=default` and the three single styles keep their own baked text: a journey line is always behind
  `JOURNEY ?`.
- The four styles' numbers come from the single styles' tables (`journeyStyleLook`): tune a style there, not
  in the journey.
- The front's uniform reaches the built-in materials through `THREE.ShaderLib[...].uniforms` (set once in
  `installShaderPatches`): three clones a library shader's uniforms per material but hands a typed array on as
  it is, so `shared.uJF.value` must stay ONE `Float32Array`, written in place. A hand-written
  `ShaderMaterial` that includes the fog chunks takes `...frontUniforms()` itself (the sky, water, impostors).

### Cost

The rule set for it: the picture must cost no more per pixel than the dearest single style plus a small
margin. **Counted and timed on a CPU rasteriser (SwiftShader), not on a GPU: there is none here.**

**No section is ink any more** (2026-12-02, the owner: "water color is too trippy, it makes me sick and I
don't really like ink and wash. I like water color, is just is too wavy."). The mountain's far side wears the
**calm watercolour** ("Calm in motion", below), not the default: the crest is the journey's one "over a ridge
and the other side is different", and the default there would be the same look as the stream after it (one
look from the crest to the lake, 920 m); the watercolour's pale horizon suits the long view down, and it is the
style the owner said they like. Shots of both: the report's `journey_mountain_as_default/` and
`after_journey/`. On the way down (z 1150, `tools/swim.cjs`) the ink shimmered 24.2 on edges and changed 45.3 for a
0.3 m step; the watercolour there 10.0 and 27.0 (the default style at the same spot: 12.1 and 31.0). The ink's code stays for `?style=ink`
and the dev pin `?journey=ink`; `JOURNEY_USES.ink` is false, so the two grade programs with the pen in them
are not compiled at all (checked: `renderer.properties.get(material).currentProgram` is unset for both after
riding over the crest and into the lake's section, and no program was added at either gate). What is said
of ink sections below is how it was measured then.

How it is kept:

- **The grade is four programs**, not one with branches: with and without the watercolour's part, with and
  without the ink's (`J_PAINT`, `J_INK`; `Post.grades`). All four are compiled on the first frame, and each
  frame draws the one that holds only what the look uses. In a section that is the single style's grade,
  without a split tone (which has since moved into the scene's own shaders: "The front"). (First it was one program with `if (uPaint > 0.0)` and
  `if (uInk > 0.0)`: SwiftShader then took 781 ms a frame in the watercolour section against the single
  style's 534. A software rasteriser works such a branch out anyway, and some GPUs may. Split, it is level.)
- **Light shafts and bloom are not drawn** in an ink or a watercolour section: 1 post draw instead of 12,
  as in those single styles. Their buffers stay allocated.
- **A frame never draws two looks' passes** (`Post.setLook`, `late`): the shafts and the bloom are gone by
  the time the player is half way through a band, and the paper or the pen only begins there. Through a band
  the frame is the old look's passes, then the plain grade, then the new look's. (The light, the sky, the
  ground and the water are the front's: each fragment its own.)
- **The depth buffer is resolved only in frames with ink** (and at a sunset, whose sun fans read it anyway).
- **Ground, water, plants, bark, rocks**: each style's part is one test of that fragment's share; behind it
  are the texture reads it saves (no normal maps and no parallax in a flat-washed section) or the few lines
  it adds. Since the front these are tests of a per-fragment value, not of a uniform: outside a band the value
  is exactly 0 or 1 over the whole section, so the branch goes one way for every fragment in view but those
  in a band (a GPU skips the reads; whether it also skips the arithmetic is the driver's business). No extra
  texture reads: the reads are the default's own, which the branch skips.

`tools/gpucost.cjs`, High, day, 844 x 390 at ratio 1, 3 s of autopilot; `--extra style=journey` against the
single style of that section at the same place. Post draws, scene draws, triangles and fragments are the
same in every round. Frame ms is SwiftShader's, a median of 3, and is given per round because the machine
was shared: rounds A and B ran beside other jobs, before the grade was split (A read 387 ms for a scene and
1751 for its frame: worthless alone); C is the split grade on a quieter machine; D is the final code.

| Section (view) | style | post draws | colour draws | triangles (M) | fragments x screen | frame ms (round) |
| --- | --- | --- | --- | --- | --- | --- |
| default (forest z 120) | default | 12 | 174 | 1.318 | 1.61 | 2064 (A), 2534 (B) |
| | journey | 12 | 177 to 181 | 1.321 to 1.329 | 1.61 to 1.62 | 2505 (A), 2085 (B), 1973 (C) |
| cartoon (meadow z 496) | cartoon | 12 | 150 to 152 | 0.781 to 0.783 | 1.44 | 769 (A), 701 (B) |
| | journey | 12 | 152 to 156 | 0.799 to 0.811 | 1.43 | 679 (A), 850 (B), 766 (C) |
| ink (mountain z 1100) | ink | 1 | 151 to 152 | 0.765 to 0.794 | 1.59 to 1.61 | 564, 579 (C), 711 (D) |
| | journey | 1 | 151 to 153 | 0.778 to 0.789 | 1.62 to 1.63 | 537, 641 (C), 593 (D) |
| | default, for scale | 11 | 152 | 0.791 | 1.60 | 596, 734 (D) |
| watercolour (lake z 2063) | watercolour | 1 | 148 | 0.521 to 0.548 | 1.18 | 497, 506 (C), 565 (D) |
| | journey | 1 | 148 | 0.521 to 0.548 | 1.18 to 1.19 | 491, 488 (C), 484 (D) |
| | default, for scale | 12 | 148 | 0.524 | 1.18 | 784, 753 (D) |

A fade, pinned part of the way from the default look (round D; `?journey=watercolor:0.25` and so on):

| | post draws | frame ms | the dearest single style there (default) |
| --- | --- | --- | --- |
| to watercolour, z 2063: a quarter / half / three quarters | 12 / 1 / 1 | 717 / 846 / 811 | 784, 753 |
| to ink, z 1100: a quarter / three quarters | 11 / 1 | 625 / 652 | 596, 734 |

Sunset, High (round C): 1 post draw in the ink and watercolour sections, frame 550 and 529 ms (the single
styles 609 and 597 in round A). Low, day: 1 post draw everywhere (Low has no shafts or bloom); journey 290 ms
at z 1100 (ink 320, round A) and 375 at z 2063 (watercolour 375, round A).

Read honestly:

- **Draws, triangles and fragments written are the single style's** in every section (the few draws and
  0.02 M triangles either way are what had streamed in). The journey's cartoon keeps the default's leaf
  geometry: about 3% more triangles in a meadow than the cartoon's thinned crowns, and more in a forest,
  where it was not measured.
- **Time in a section**: within the run-to-run spread of the single style everywhere measured (ink section
  -17% to +11%, watercolour section -1% to -14%, the default and cartoon sections inside their own 20%
  spread, and those two only in the noisy rounds). The spread is as large as any margin worth the name: this
  says "no dearer here", not "within 5%".
- **Time in a fade**: 717 to 846 ms where the default takes 753 to 784, and 625 to 652 where it takes 596
  to 734: up to 12% over the dearest single style on the worst reading, inside the spread. The half-way frame
  has one post draw and no paper, so its 846 is the spread itself (or the ground, which reads its normal maps
  until the wash is complete). By count a fade never has more passes than one look.
- Programs: four more than the default (three grades, and the aspens' bark, which has its own colour).
- **Not measured**: any real GPU, frame rate, memory, and whether the first frame's four grade draws show
  (they are drawn while the game is still loading).

### Cost of the front

What the front adds to every fragment of the scene (none of it a texture read, none of it behind a branch):

- the shares: two varyings (a `vec3` for the thing's own look, one for its haze's), worked out per vertex
  from the six gates (twelve smoothsteps a vertex); on the ground and on water the same twelve per fragment;
- the sun's ratio (by day: two multiply-adds and a multiply; at a sunset the three styles' suns are the same
  and the line is not in the text), the hemisphere's two colours (four multiply-adds), the haze's colour (two);
- `owJTone`: the split tone and the exposure the grade used to do once per pixel are now done once per
  fragment (two smoothsteps, a luminance, three mixes, and their four numbers from the shares). With the
  overdraw (1.2 to 1.6 fragments a pixel, and alpha-tested cards and leaves that are shaded and then
  discarded) that is the largest part.

Roughly 80 to 100 arithmetic operations a fragment, against a ground fragment's eleven to fifteen texture
reads and five shadow taps, or a grass card's one read and one tap. **Likely cost on a GPU: a few per cent
on the ground and the trees, more on a meadow full of grass cards; not measurable here.**

`tools/gpucost.cjs`, High, day, 844 x 390 at ratio 1, 3 s of autopilot from the view's z (so "z 389" and
"z 1040" are 21 m past a gate: inside the band), the branch before the front (`calm-journey`, 2539aca) against
this one, run turn about on a quiet machine. Draws, triangles and fragments written are the same to the last
figure shown (the front changes no geometry and no pass). Frame ms is SwiftShader's, a CPU: every arithmetic
operation counts there as a texture read does not, so it overstates this change.

| View | post draws | colour draws | triangles (M) | fragments x screen | frame ms before | frame ms with the front |
| --- | --- | --- | --- | --- | --- | --- |
| forest z 120 (default) | 12 | 175 to 177 | 1.316 to 1.322 | 1.61 | 1779, 1835, 1901 | 2093, 1953, 1982, 1939 |
| the meadow's band, z 389 + 21 | 12 | 161 | 0.792 to 0.794 | 1.31 | 702, 755 | 957, 866 |
| meadow z 496 (cartoon) | 12 | 152 | 0.797 to 0.800 | 1.43 | 610, 607, 635 | 684, 704, 729, 681 |
| the crest's band, z 1040 + 21 | 1 | 156 | 0.775 to 0.779 | 1.45 | 472, 430 | 671, 549 |
| lake z 2063 (watercolour) | 1 | 148 | 0.521 to 0.524 | 1.18 | 528, 516 | 532, 531 |

Read honestly:

- **In a section**: +2% to +18% in the forest (the worst pair of rounds; +6% on the means), +7% to +20% in
  the grass meadow (+14% on the means), +1% to +3% at the lake, on the CPU rasteriser, where the old journey
  was level with the single style. That is over the "small margin" in the meadow by this measure. With the
  tone's lines taken out, or the lights', the same views read 668 and 685 against 681 to 729: no one part is
  the cost, and the rounds differ by as much. Day only: a sunset was not timed (it has one line fewer, the
  sun's, and the same tone).
- **In a band** the picture costs what a mix of two looks costs: the ground reads its normal maps until the
  wash is whole, and so on. At the crest that is 549 to 671 ms where the old journey, by then all
  watercolour (its cheapest look), read 430 to 472; the default look there read 596 to 734 in the earlier
  rounds. So a band is no dearer than the dearer of its two looks, but it is on screen for as long as the
  rider is in it (9 s at 20 mph), where the old fade was two seconds.
- **Not measured**: any real GPU, frame rate, memory.

**Why the grade is not mixed per pixel.** It could be, by working each pixel's world z out of the scene's
depth. Not done, for two reasons, the first decisive:

1. The paper and the glow would then both be drawn in every frame in which a watercolour section and a
   section with glow are in view together: the 400 m and more of every approach to a watercolour gate, and
   of every way out of one. The rule that a frame pays for one look's passes would be gone for a third of
   the ride (the shafts' march, the bloom's ten blurs and the paper's four taps a pixel, all at once).
2. It needs the multisampled depth buffer resolved every frame (today only a sunset's fans and the ink ask
   for it). Toggled on and off turn about in one page on the CPU rasteriser it
   made no difference that could be read (meadow z 496: 555, 498, 493 ms a frame without, 505, 486, 524 with;
   forest z 120: 1975, 2012, 1855 without, 1917, 1819, 1946 with), which says nothing of a phone's tile-based
   GPU, where it means writing the multisampled depth out to memory instead of throwing it away.

So the scene's own colours carry the horizon, and the grade is one screen-wide blend from the look where the
player is.

### Screenshots (the first version: the look eased in time)

`tools/shotset.cjs`, software GL, 844 x 390, High unless said, `?frames=3`. Not kept in the repository (the
helper's scratch folder `style_journey/`). At each gate: `_a_before` (18 m before it, the old look),
`_b_mid` and `_b_mid75` (6 m past it with the fade pinned half way and three quarters,
`?journey=<style>:0.5`), `_c_after` (24 m past it, the new look) and `_d_after_classic` (the same spot with `?style=default`): the meadow's edge (z 389), the
mountain's crest (1040), the stream (1498), the great lake (3490), the second lake (5103), the cabin (5656).
Also the middle of each section, the three gates at sunset, Low at the crest and Ultra at the lake, three shots
taken by really riding over a gate (`8_ride_over_crest_t50` and `_t75`, `8_ride_to_lake_t75`: the fade read
0.53 and 0.76 of the way, weights 0.46 cartoon / 0.54 ink and 0.15 / 0.85), the single styles at the same
spots, the title screen and the Workshop. The before / after pairs and the middles were taken before the
grade was split into four programs and the fade staggered; the mids, the ride shots and eight of the others
were retaken on the final code and look the same.

Seen in them:

- Each section reads as its style at a glance, by day and at sunset. Over the crest the ink is the single
  ink style to the eye; at the lake the watercolour is the single style's paper, washes and marbled water;
  in the meadow the cartoon's light, sky, ground and plant colours are the single style's.
- A half-way frame is the old picture without its glow under half-turned light and ground; at three
  quarters the pen lines or the paper are half in over it. Nothing breaks in either; neither is pretty by
  itself, and each is on screen for a fraction of the two seconds.
- The tread reads at a glance in every shot (the palest ribbon in each look).
- The HUD is in pen in an ink section (there are none now) and white elsewhere.
- The title screen is the start's own look (the default).

Dev: `?journey=ink` pins one style for the whole ride, `?journey=ink:0.5` a mix with the default;
`__tf.journey` holds `front` (the gates round the camera), `zone` (the player's section), `w` (the weights
where the player is), `look`, `uniform` (what the shaders have), `pin` (weights for the whole world, or
null), `screen` (weights for the screen-wide part alone) and `step()` (apply a changed pin before a draw).

### Screenshots of the front

`tools/front.cjs`, software GL, 844 x 390, High, no HUD (the canvas only). Not kept in the repository (the
helper's scratch folder `style_front/`). The game's own chase camera 300 m, 150 m, 60 m and 0 m before, and
60 m past, the gates at the meadow (z 389, default to cartoon), the mountain's crest (1040, cartoon to
watercolour), the lake (1964, default to watercolour) and the cabin (2530, watercolour to cartoon), by day
and at sunset: `<gate>_<time>_before<N>_u.png` as the journey draws it, `_a` and `_b` the same frame with the
world pinned to the look behind and to the look after; `contact_day.png` and `contact_sunset.png` are all
forty journey frames on a sheet (a row a gate, 300 m before on the left to 60 m past on the right).
`wide_*.png` (`tools/shotset.cjs`, with the HUD) are from a free camera. `wide_crest_side_day.png` is the one
that shows the band lying on the ground: from 60 m up and 160 m west of the crest, looking along the ridge,
the climb's cartoon green on the left going over to the far side's pale wash on the right, the haze and the
sky with it (`_a_pinned_cartoon` and `_b_pinned_watercolor`: the same camera in one look). The others are
34 m up, 50 m behind a player who stands 90 m before a gate, looking on over it: through the forest's haze
they show the next section as a band of other-coloured haze ahead, not the ground.

How far the journey's frame has gone from the look behind the gate (0) toward the look after it (100), per
third of the picture, over the pixels where the two pinned frames differ (`tools/front.cjs`; day / sunset):

| Gate | camera | top third (far, sky) | middle | bottom third (near) | the player's own share |
| --- | --- | --- | --- | --- | --- |
| meadow 389, default to cartoon | 300 m before | 3 / 3 | 0 / 1 | 0 / 0 | 0 |
| | 150 m | 29 / 31 | 3 / 10 | 1 / 5 | 0 |
| | 60 m | 13 / 28 | 6 / 14 | 0 / 4 | 0 |
| | on the gate | 99 / 99 | 70 / 67 | 57 / 58 | 51 |
| | 60 m past | 100 / 100 | 100 / 100 | 100 / 100 | 100 |
| crest 1040, cartoon to watercolour | 300 m before | 3 / 4 | 0 / 0 | 0 / 0 | 0 |
| | 150 m | 2 / 0 | 0 / 0 | 0 / 0 | 0 |
| | 60 m | 31 / 37 | 17 / 7 | 7 / 2 | 0 |
| | on the gate | 93 / 99 | 55 / 54 | 44 / 43 | 50 |
| | 60 m past | 81 / 83 | 98 / 97 | 100 / 100 | 100 |
| lake 1964, default to watercolour | 300 m before | 6 / 8 | 0 / 1 | 0 / 0 | 0 |
| | 150 m | 17 / 17 | 0 / 1 | 0 / 1 | 0 |
| | 60 m | 13 / 10 | 7 / 3 | 0 / 1 | 0 |
| | on the gate | 92 / 92 | 69 / 63 | 62 / 57 | 50 |
| | 60 m past | 100 / 100 | 100 / 100 | 100 / 100 | 100 |
| cabin 2530, watercolour to cartoon | 300 m before | 55 / 56 | 6 / 3 | 0 / 0 | 0 |
| | 150 m | 9 / 14 | 0 / 0 | 0 / 0 | 0 |
| | 60 m | 16 / 20 | 4 / 2 | 0 / 0 | 0 |
| | on the gate | 81 / 81 | 57 / 60 | 40 / 46 | 50 |
| | 60 m past | 100 / 100 | 100 / 100 | 100 / 100 | 100 |

Seen in them:

- **The next look is ahead, and the near ground is still the old one**, in every approach: on a gate the far
  third is 81 to 99 of the way over while the ground at the rider's feet is half way (as the player is), and
  60 m past it everything is the new look. The picture never turns all at once but for the paper and the glow.
- **On a gate in the open it reads at a glance** (`389_day_before0_u.png`: green cartoon meadow and a blue sky
  beyond, the game's own dry ground at the wheel; `1964_day_before0_u.png`: the pale wash and the marbled lake
  ahead, forest floor here). From above (`wide_lake_day.png`) the watercolour section is a pale band standing
  across the land ahead; `wide_meadow_day.png` the cartoon's blue haze.
- **From 150 m it is the sky and the far haze that tell**, not the ground: 9 to 31 of the top third, and that
  third is partly near treetops, which rightly stay the old look. From 300 m in forest next to nothing shows
  (3 to 8); at the cabin 55, because that approach is along a lake shore, in the open.
- **The crest is the weakest from afar** (0 to 4 until 60 m before it): the ridge hides the far side, which is
  the owner's "come over a ridge and the other side is different", and the climb's last legs run along the
  ridge, not at it. 60 m past the crest the top third reads 81 to 83, not 100: the valley's far end is the
  NEXT section already (the stream's own look, 400 m on), seen from above. That is the front doing its job.
- A tree in a band is one look from root to crown (leaves and bark take the tree's origin); the ground under it
  blends smoothly. No seam shows where the haze meets the sky in any of the forty frames (read on the two
  contact sheets, and a dozen at full size).
- Seen side-on (`wide_crest_side_day.png`) the front in the sky is an upright soft edge some 11 degrees
  wide. A rider on a mountain's legs, who rides along the ridge, has it to one side like that.
- The tread reads at a glance in every frame, in a band too.

**Swim** (`tools/swim.cjs`, High, day, the chase camera at forest z 120, on the meadow's gate 389, on the crest
1040, the way down 1150, on the lake's gate 1964, the lake 2063): what stays fixed to the screen when the lens
pans 12 px, on edge / flat pixels. The journey before the front: 1.60 / 0.64, 1.17 / 0.38, 1.26 / 1.37,
1.26 / 1.41, 2.82 / 1.25, 2.51 / 1.22 (mean 1.77 / 1.05). With the front: 1.55 / 0.67, 1.32 / 0.42, 0.26 / 0.18,
1.23 / 1.43, 2.45 / 0.43, 2.45 / 1.25 (mean 1.54 / 0.73). The default style at the same six: mean 1.19 / 0.39.
So the front puts nothing on the screen that does not move with the world (it cannot: every look is taken
from a world position); the two on-gate views read lower than before because there the paper is not yet in.

**Nothing compiles at a gate.** Riding 16 s at 20 mph over the meadow's, the lake's and the cabin's gates, a
frame drawn every second: the programs added on the way (2, 0 and 1: things streaming in) are the same,
second by second, as on the same ride with the world pinned to one look (`?journey=default`). The same up
the mountain (4 and 4), but that ride ended 33 m short of the crest (a climb's metre of z is several of
trail): the crest's own band was drawn standing in it, not ridden through.

**Everything links.** With every material in the scene compiled (`renderer.compile`) and a frame drawn at 19
kinds of place by day (`?start=ruts`, long steep, grand hill, long bridge, great lake, Sidewinder, skills,
split, boulders, ford, brush, burnt forest, landmark, pump track, flow, long view, vista, steep drop, berm
jump), six of them at sunset, `?journey=ink` by day and at sunset, `?journey=watercolor:0.5`, Low on the
meadow's gate and Ultra on the crest at sunset: no shader error, no console warning, 100 to 127 programs.

**The journey's day got brighter, and that is a fix.** Before the front, a default section of the journey
read 79 of 255 mean luminance at forest z 120 where `?style=default` reads 91 (the meadow 150 against the
cartoon's 160, the lake 115 against the watercolour's 118): riders, the ground and rocks were short of
ambient light. The sky's image-based light is baked once when the `Environment` is built, and the journey's
sky then took its colours from uniforms that were still zero: a black sky was baked. The sky's colours are
constants in the shader text now, so the bake is the default sky's, and each section reads as its single
style does (91, 160, 118).


### What falls short, and what could not be checked

Falls short:

- **The cartoon sections are not the full cartoon** (no rounded leaf clumps, thinned crowns, trunk flare or
  day rim light: see "Not in the journey"). In a forest it reads as "brighter, cleaner colours", most plainly
  on the ground, the grass and the sky. In open ground (a meadow, the climb) it is close to the single style.
- **The watercolour sections lack the banded light and painted shadow edges** on riders, trunks and rocks.
  The paper grade hides most of the difference in the shots taken.
- **The watercolour's paper is not on the horizon.** It, the glow and the vignette are one number for the
  screen ("The front"): they turn over the 80 m of the band as the player crosses it, the whole picture at
  once. Everything else of a look is ahead of you before you reach it.
- **In the forest the front is seen late.** The haze hides 95% by 280 m, so what shows from afar is the sky
  and the far haze ahead (from about 380 m), not the ground; the ground's own front is seen from 150 m or so,
  and through trees. In the open (a meadow, a lake shore, a way down a mountain) it reads much sooner.
- **On a mountain the trail zigzags**, so near the crest the rider mostly faces along the ridge, not over it:
  the far side's look is to one side until the last leg. The ridge itself hides the ground beyond, as asked.
- **In a band, a rider, a board or a cabin is two looks blended** by where each vertex is (a metre or two of
  an 80 m band: not seen in the shots). Only instanced things are held to one look.
- **The far-tree impostors' picture is the default's** (the atlas is baked once); they take the look's light
  and haze, not the cartoon's cleaner leaf colours.
- A section's style covers its place and the forest after it up to the next gate (and a meadow's cartoon runs
  on up the mountain to the crest), so "forest" is not one look: the forest after a lake is watercolour, after a
  cabin cartoon. The owner asked for sections, and this is the simplest tiling; `JOURNEY_MAP` and
  `journeyGate` are where to change it.
- Memory: the journey holds every style's buffers at once (the shafts' buffer and the bloom's ten, which
  the ink and watercolour styles alone do not make; the depth texture and the paper texture, which the default
  does not), and three more grade programs. Not measured in bytes.
- The Workshop and the title screen do not change style (the title is the start's default look).
- The burnt forest lies across the first lake's section (z 1932 to 2332): watercolour over charcoal. It reads,
  but it is nobody's design.

Not verified (no GPU and no phone here):

- **Frame rate, and whether a gate hitches.** What was checked instead, on the final code: the programs
  compiled while riding over a gate are as many as on the same ride with `?style=default` (day: crest +2,
  stream +1, first lake +1; sunset: crest 0, stream +3, lake +1; they are things streaming in). At the second
  lake's gate the journey compiled 5 where the default compiled 4: the same 5 with the journey pinned to one
  look, so not the change of look (the aspens' bark, which is its own program here). So no shader is compiled
  by a change of look. A texture's first use and the depth resolve starting at an ink gate cannot be timed here.
- **How riding through a front feels in motion**: stills only, and the swim meter (below). Whether the
  paper coming in over 40 m of riding reads as "crossing over" or still as a morph is the owner's to say.
- The ink's pen line along the tread takes `fwidth` inside its share's branch (`terrain.js` `inkTrailGlsl`).
  No section is ink, so the branch is only ever taken under the dev pin, where the share is the same for
  every fragment. A section in ink would need that derivative taken outside the branch.
- Whether a branch on a per-fragment value that is the same for every fragment in view is as cheap as a
  uniform's on the owner's phone GPU: the grade does not depend on it (four programs), but the ground, the
  water and the plants do (a skipped branch each).
- What the front's arithmetic costs on a real GPU ("Cost of the front").
- Colours on a phone's screen.

The three sections below are the single styles' own write-ups, from the branches they were made on
(each was its branch's default there; their numbers were measured there, before the merge). The merge kept
each style's knobs behind its own switch.

## Cartoon (Pixar-ish)

Smooth rounded shapes, a saturated palette, a warm key light with teal-blue shade, a rim of light, soft
clean materials. Every knob is in `CARTOON` in `src/timeofday.js` (read by the renderers as `ART`).

| Knob | What it does | Where it is read |
| --- | --- | --- |
| `time.day`, `time.sunset` | An overlay on the time of day's own preset: a warmer sun, a teal-blue `hemiSky` at a higher `hemiIntensity` (what fills the shade), a clean blue `fog` (the sky's horizon is that colour too), pale violet far `ranges`, a deeper `zenith`, whiter `clouds`, a tighter `scatter` (a cleaner sky toward the sun), more light through leaves (`leaf`), a back-light `rim` on riders, boards, trunks and rocks by day too (0.6; sunset 1.1), a softer `glint` on water by day (the water is brighter: its bloom hid a ford's stepping stones), and a `grade`: teal shadows, warm highlights, saturation 1.3. Where the sun stands, the caster set, the haze's density and the crowns' shadow width are the time of day's alone (the test holds that). | `env.js`, `post.js`, `trees.js`, `water.js`, the impostors (they all read `TIME`) |
| `cloud` | The sky's cloud cover thresholds (0.54 to 0.66; classic 0.5 to 0.78): crisper, rounder clouds | `env.js` sky shader |
| `vignette` | 0.2 (classic 0.34) | `post.js` |
| `ground` | The four ground photos are read from a coarser mip (`blur` 4 times the footprint: smooth, and cheaper), their bumps flattened (`normal` 0.4 against 1.25), each layer `flat` 0.55 of the way to its own clean colour (`needles`, `leaves`, `grass`, `trail`), a little more of the forest floor grass (`grassy`). No parallax step (nothing left to give depth to). | `terrain.js` (and the ruts, which share its patch) |
| `foliage.leaf` | A leaf card is a **drawn rounded clump** instead of a photo of a twig: a puff of round lobes for a broadleaf, tiers of scallops for a conifer; [light, mid, shade, a lobe's edge] per leaf type (oak and ash green, pine a deeper teal green, aspen gold; a bush with aspen leaves wears the ash's green). Drawn once per type on a canvas (`cartoonLeafMap`, 256 px), the colour laid over the whole tile and the cut-out a separate mask, so no dark fringe shows at a mip-mapped edge and nothing is un-premultiplied. The impostor atlas is baked from the same map, so near trees and far ones agree. | `trees.js` |
| `foliage.thin` | [every n-th card, grown by] for the full mesh, the mid level and the shadow casters: 2 x 1.12, 3 x 1.36, 8 x 2.5 (classic: every card, 2 x 1.38, 6 x 2.35). A clump is solid where a photo was mostly air, so fewer and smaller cards give the same crown. | `trees.js` `thinFoliage` |
| `foliage.near` | Leaves dither away between 1.8 and 4.5 m from the camera: a solid clump on a bough between the camera and the rider hid the rider (the ruts' hill, z about 2700). A fade by distance in the shader: nothing pops. | `trees.js` leaf material |
| `bark` | `flat` 0.75 of the way to a red-brown `color` (an aspen to its own pale `aspen`; times the photo's own light and dark), bumps at `normal` 0.6 (1.4), and trunks `flare` out to their roots (half as wide again at the ground, gone a metre or so up; trees only, not bushes). | `trees.js` bark material, `forest.js` (the atlas's bark colour) |
| `cover.grass`, `cover.flower`, `cover.plant` | [saturation, gain] on the grass cards, the flower cards (the Valley meadow plants) and the scanned ferns and grass, after the instance tint: cleaner, brighter greens, bolder flowers | `groundcover.js` `vivid` |
| `cover.rock` | Rocks, stumps and logs: the scan read from a coarser mip (`bias`), less colour and a cool `gain` (grey-violet), bumps at `normal` 0.45, and `mossy` 0.7 of the way to `moss` in patches on whatever faces up | `groundcover.js` `propMaterial` |
| `water` | The shallows, the deep and the dark line of the far bank in the mirror: clean bright blue (the sky it mirrors is the style's own) | `water.js` (streams, rivers, lakes, the great lake's sheet) |

What only the drawn mesh does, never the collider: the trunk flare (`trunkRadius`, the trunk collision, is the
grown tree's), the leaf levels (`crownRadius` and `lowReach`, which `forest.js` plants and clears the trail by,
are measured from the grown tree before any thinning) and the rocks' smooth shading (the same scans).

Not changed: the characters and the board (they take the rim light and the grade; the models are the same),
structures, landmarks, signs, traffic, wildlife (the light and the grade only), the Workshop (its own scene and
its own light: it looks as it did, but for the rim on the board), the title screen's layout, the HUD.

### Cost (High, 844 x 390, `tools/gpucost.cjs`, software GL)

Classic -> cartoon. Triangles are the colour pass and the shadow pass; `frags` is fragments written per
screen pixel (all categories); `ms` is SwiftShader's time for the scene render (a CPU rasteriser: a rough
relative measure of shading work, noisy, and nothing like a phone's frame time).

| View | tris colour (M) | tris shadow (M) | draw calls | frags x screen | leaf frags / px | ms scene |
| --- | --- | --- | --- | --- | --- | --- |
| forest z 120, day | 1.318 -> 1.242 | 0.451 -> 0.416 | 264 -> 264 | 1.61 -> 1.62 | 0.69 -> 0.69 | 1647 -> 1180 |
| meadow z 496, day | 0.776 -> 0.790 | 0.200 -> 0.194 | 223 -> 226 | 1.43 -> 1.44 | 0.07 -> 0.06 | 574 -> 464 |
| lookout z 1040, day | 0.756 -> 0.758 | 0.172 -> 0.171 | 223 -> 224 | 1.46 -> 1.46 | 0.00 -> 0.00 | 442 -> 583 |
| vista z 1150, day | 0.709 -> 0.707 | 0.167 -> 0.167 | 207 -> 207 | 1.37 -> 1.37 | 0.01 -> 0.01 | 503 -> 466 |
| stream z 1558, day | 0.713 -> 0.711 | 0.200 -> 0.199 | 225 -> 225 | 1.58 -> 1.60 | 0.24 -> 0.26 | 509 -> 409 |
| great lake z 3700, day | 0.791 -> 0.752 | 0.340 -> 0.320 | 253 -> 254 | 1.57 -> 1.58 | 0.30 -> 0.33 | 1242 -> 824 |
| forest z 120, sunset | 1.318 -> 1.242 | 0.584 -> 0.537 | 265 -> 265 | 1.61 -> 1.62 | 0.69 -> 0.69 | 1680 -> 1138 |
| meadow z 496, sunset | 0.788 -> 0.783 | 0.345 -> 0.319 | 240 -> 240 | 1.43 -> 1.44 | 0.07 -> 0.07 | 905 -> 734 |
| lookout z 1040, sunset | 0.756 -> 0.777 | 0.222 -> 0.220 | 228 -> 230 | 1.46 -> 1.45 | 0.00 -> 0.00 | 452 -> 420 |
| vista z 1150, sunset | 0.709 -> 0.707 | 0.217 -> 0.216 | 208 -> 208 | 1.37 -> 1.36 | 0.01 -> 0.00 | 556 -> 541 |
| stream z 1558, sunset | 0.712 -> 0.710 | 0.265 -> 0.259 | 230 -> 230 | 1.58 -> 1.60 | 0.24 -> 0.26 | 775 -> 540 |
| great lake z 3700, sunset | 0.792 -> 0.752 | 0.513 -> 0.473 | 256 -> 256 | 1.56 -> 1.58 | 0.30 -> 0.33 | 1388 -> 943 |

Read honestly:

- **Triangles**: 6% fewer in the colour pass and 8% fewer in the shadow pass where there are trees near
  (forest, great lake); the same within a ride's noise elsewhere (the open views' triangles are terrain and
  ground cover, which the style does not touch; the two runs do not stand in exactly the same place, and
  animals and traffic differ, which is the +-2% on the meadow and the lookout).
- **Fragments written**: the same to within 1% (forest 1.61 -> 1.62 screens; stream and great lake +0.02 to
  +0.03 a pixel of leaves, 1%). The tool counts only fragments that pass the cut-out; **discarded ones are
  shaded too and are not counted**. What is rasterised at all went down: the full mesh draws half the cards
  at 1.12 times the size (0.63 of the area), the mid level a third at 1.36 (0.62; classic 0.95 of the full
  mesh's), and a clump fills more of its card than a twig did, which is why the written count is level.
- **Per fragment** the ground does less (four photos from a coarser mip, no parallax step: up to four
  texture reads fewer within 16 m of the camera on Medium and up); rocks one coarser read; a plant one saturation mix
  more; the lit rim is three dot products on everything that is not ground or foliage by day (it was already
  there at sunset). The post chain is the same passes (the day's grade has two more multiplies).
- **Draw calls, render targets, shadow map**: unchanged.
- The numbers were taken before the last palette change (aspens gold with pale trunks, a softer water glint):
  colours only, the same geometry and cut-outs.
- The one new texture kind is four 256 px leaf maps (0.35 MB each with mips) in place of four 1024 px
  photos (the photos are still downloaded: ez-tree fetches them when it is imported).

Not measured: frame rate on any real GPU. There is no GPU here.

### Pop-in

The style changes what the leaf levels and the shadow casters hold, not when anything enters or leaves a
set: the LOD distances, the cross-fade dithers, the caster rule and the shadow fade are the classic ones. The
near-camera leaf fade is by distance in the shader. `tools/popmeter.cjs`, High, dense forest from z 660, 34 m
ridden (changed pixels per metre, 844 x 390):

| | classic | cartoon |
| --- | --- | --- |
| day: all stages | 78 | 80 |
| day: forest LOD swaps (brightness / m) | 68 (19) | 65 (25) |
| day: worst single event | 1534 px | 1434 px |
| sunset: all stages | 52 | 84 |
| sunset: forest LOD swaps (brightness / m) | 36 (8) | 70 (23) |
| sunset: worst single event | 877 px (0.27% of the screen) | 1554 px (0.47%) |
| shadow casters, day and sunset | 0 | 0 |

By day the same. **At sunset a LOD swap shows about twice as much** in the cartoon look: a crown of solid
bright clumps against the dark changes more pixels when its level changes than a crown of thin twigs did. It
is the same order as the day's (and far under the 2000 and more per metre `pop-in.md` set out to fix), but it
is more than the classic look's. Low and Medium were not measured.

### Screenshots

`tools/shotset.cjs`, software GL, High. Paired before (`?style=default`) and after at 844 x 390 (the owner's
phone) and 1600 x 740, day and sunset: the start, a meadow (z 496), dense forest (z 120), a stream (z 1558), a
great lake (z 3700), a mountain lookout (z 1040), a vista (`?start=vista`), a long view (`?start=longview`), a
flow section (`?start=flow`), the Workshop and the title screen. They are not kept in the repository. "Before" is that build with `?style=default`.

### What falls short of the references

A game shader is not a film render. Plainly:

- **A solid clump hides more than a twig did.** Where a bough hangs between the camera and the rider (the
  ruts' hill, `?start=ruts`), the classic look hides the rider too, but its needles are see-through; here
  the leaves within 4.5 m of the camera dither away (`foliage.near`), which shows the rider and the tread
  through a speckle, and clumps further off still cover part of the view. The brush run reads well (a hedge of
  round clumps either side, the tread clear).
- **No soft bounce light, no ambient occlusion, no subsurface.** The references glow because light bounces
  and scatters; here shade is one flat teal fill. Under a closed canopy the floor is a fairly even dark green.
- **The shapes underneath are the same.** Trees are ez-tree's branch skeletons with clumps on them, not
  sculpted cartoon trees with a few big rounded masses; seen close, a crown is a cluster of round lobes
  (a bunch of grapes, at worst). Conifers read as tiered and chunky from a distance, less so close.
- **Rocks are the same scans**, shaded smooth with moss on top: not big rounded boulders.
- **Grass and flowers are the same cards**, brighter: not the tall smooth blades of the references. Flowers
  are bolder in colour but no bigger.
- **The characters and the board are the same models** with a rim light and more colour: not stylised
  characters with big heads and soft skin.
- **No outlines** (a pass over the whole screen; not tried).
- **In deep shade the trail is duller** than its sunlit orange (the fill light is blue). It still reads at a
  glance in every shot taken, by lightness and hue, at day and sunset.
- **The burnt forest** keeps its charcoal; a thin green fringe shows where the verge's grass meets the char
  at the tread's edge.
- The leaf cut-outs' dithers (LOD cross-fade, near-camera fade) show as speckle in a still; in motion with
  MSAA they are finer. Not checkable here.

### Unverified

No GPU and no phone here: the frame rate, how the colours look on a phone's screen (the palette was judged on
software-GL screenshots through the same tone mapping), the dithers in motion, and the leaf maps on a real
GPU's mip filtering.

## Watercolour

The same world, drawn with other light, flat washes on the ground, and a paper grade. Works on Low, Medium,
High and Ultra, by day and at sunset. All knobs are in `WATERCOLOR` in `src/timeofday.js`.

### What it does, and where

**Light** (`env.js`, the global chunk patches in `installShaderPatches`; one edit covers every built-in material):
- `bands`, `bandEdge`: the direct light on solid things (trunks, rocks, riders, boards, timber) settles into
  three flat values with soft edges. The Lambert and Standard light chunks call `owBandNL`. The **terrain**
  keeps plain Lambert (`owWash = 0`): level ground under the day's 35 degree sun sits on a step, and a
  hillside would band.
- `leafSteps`: foliage has its own light (`LEAF_LIGHT_GLSL` in `trees.js`, the one copy for crowns, impostors
  and ground cover, so near and far trees still agree); its front light is stepped there.
- `shadowEdge`, `dapple`: a cast shadow is a painted shape, not a gradient (the shadow term is steepened
  after the shadow map is read: no extra reads), low on the ramp, so half-shade counts as sun and dappled
  forest light stays light. The canopy dapple beyond the shadow map likewise, by day (a sunset keeps its own).
- `time.day` / `time.sunset`: the palette, merged over the time of day's preset (`styled()`): a warmer sun,
  a violet-blue hemisphere (so shade is purple-blue), a pale horizon that far things fade into, blue-violet
  far ranges, less glint on water (the default's white glare on the stream is gone), a quieter sun disc,
  more exposure. `TIME_PRESETS` itself is never touched.

**Washes** (cheaper than the default, not dearer):
- `groundMip`, `groundNormal`: the terrain reads its four ground photos three times coarser (the gradients
  it already hands to `textureGrad`, scaled), and its normal maps **not at all** (up to four texture reads
  fewer per ground pixel). Parallax is off (up to four more within 16 m on Medium and above).
- `mottle`: pigment granulation fixed in the **world** (it does not crawl as the camera moves): a noise of
  the world position in the fog chunk for bark, props, riders, timber and water; on the terrain from the
  noise texture it already reads; none on foliage (`OW_NO_MOTTLE`, a define: a branch would still be worked out).
- `water`: marbled washes of blue and teal from the ripple noise already read (`water.js`), the mirror capped.
- `skyRise`, `cloud`: the sky turns blue sooner above the horizon, with less cloud over it.

**The grade** (`post.js`; no pass and no buffer added, and eleven removed):
- `rays: false`, `bloom: false`: no light shafts and no bloom (paper does not glow). A sunset's sun fans stay.
- No wobble. The scene was once read a little off its place by a slow noise fixed to the paper (a hand's
  line): every edge then swam over the screen while riding, and the owner felt sick (below, "Calm in motion").
- `pool`, `smear`: four more scene reads on the diagonals. Colour is dragged along the calmer diagonal
  (along an edge, never across it), and pigment pools dark where colour changes. Their reach is a share of
  the screen's height but at most 2.5 buffer pixels (`POOL_PX`: on an iPad's 1230 px it would be 4 px out),
  and both fade out where the speed edge blur is (`owCalm`: the four reads are not blurred).
- `steps`: after tone mapping, values settle into a few washes, by the pixel's own value alone (the edges
  once wandered with the paper's cloudiness, so they slid over the picture as the camera moved); half of
  each step is a soft ramp, so a sky does not band into contour lines.
- `shadowTint`, `shade`, `lift`, `lightTint`, `saturation`: purple-blue shade, warm lights, no black.
- `grain`, `paper`, `edge`, `vignette`: paper tooth, the paper's own colour, bare paper toward the corners
  in place of most of the dark vignette.
- The paper is one 256 px tiling texture (`makeNoiseTexture(256, spec)`), read twice. It is fixed to the
  screen and sized in screen heights, never pixels: the phone draws at ratio 1.5 and `adapt.js` changes the
  ratio as it goes.

### Tried and dropped
- **Colour maps read down their mip chain** (bark, leaves, props, the impostor atlas: "washes for photographs").
  As `texture2D(map, uv, bias)` the whole scene pass was 25 to 50% slower on SwiftShader, even at a bias of 0
  (forest, High: 2040 to 2420 ms against 1640), and leaf cut-outs were fuller (leaf fragments 0.69 to 0.81 a
  pixel). As `textureGrad` with scaled gradients it was three times slower (6460 ms). Without it the picture
  is nearly the same (the grade's smear and the stepped light carry the look) and the scene pass costs what
  the default's does, so it is gone. A real GPU probably reads a biased sample for nothing; that could not
  be measured here.
- **A Kuwahara filter** and a depth-based outline: dozens of full-size reads, or an MSAA depth resolve by day.
- **A brighter-than-white horizon** as bare paper: ACES bleached every hue out of the sky (everything pale
  came out the same cream). Sky and fog stay well under 1.
- **Pigment noise on foliage**: the largest share of the overdraw; its instance tints vary it already.

### Rules that must not break
- A style is a picture: never a collider, a height, a place or a number the tests read.
- `?style=default` must stay the game's picture: keep every style line behind `STYLE ?`.
- Leaf light changes go through `LEAF_LIGHT_GLSL` (crowns, impostors and ground cover share it).
- The tread must read at a glance at 844 x 390: check the phone shots after changing `steps`, `lift` or the palette.
- Sky and fog values stay well under 1 (linear).
- The paper is fixed to the screen and the mottle to the world; do not put either on the other.
- **Nothing in the grade moves the picture, and nothing on the paper is a threshold.** The scene is read at
  the pixel's own place; the paper may only tint, faintly. Anything new in the grade is run through
  `tools/swim.cjs` first: its `swim` number must stay near the default style's (`tests/timeofday.test.mjs` holds the text).
- No `texture2D` bias and no new `textureGrad` in a material without measuring it (above).

### Calm in motion
The owner (2026-12-02): "water color is too trippy, it makes me sick and I don't really like ink and wash. I
like water color, is just is too wavy." The look stays; what moved by itself went.

`tools/swim.cjs` (needs the dev server) counts it. From the chase camera, speed blur off, it shifts the
**lens** 12 px sideways (`camera.setViewOffset`): the scene moves by exactly 12 px with no parallax, the
second frame is shifted back and compared. What is left is fixed to the screen and not to the picture
(`swim`). It also prints `shimmer` (half a pixel of shift: thresholds on a buffer with no antialiasing),
`time` (the same camera 1/30 s later) and `step` (0.3 m forward, parallax and all), to read against the
default style's. Mean |difference| of 255 on edge pixels / on flat pixels, High, 844 x 390, SwiftShader:

| | swim, day (z 120, 496, 1558, 2700) | swim, sunset (z 120, 1558) | shimmer, day | time, day | step, day |
| --- | --- | --- | --- | --- | --- |
| default style | 1.25 / 0.58 | 2.53 / 1.07 | 10.16 / 2.35 | 2.33 / 0.55 | 28.81 / 18.21 |
| watercolour before | **11.07 / 3.32** | **9.96 / 2.77** | 8.31 / 1.25 | 1.93 / 0.30 | 26.25 / 13.11 |
| watercolour now | **2.37 / 1.43** | **2.70 / 1.34** | 9.12 / 1.27 | 2.18 / 0.32 | 26.77 / 12.84 |

The journey (`style=journey`: the mountain's way down at z 1150, the lake at 2050, the great lake at 3640):

| | swim | shimmer | time | step |
| --- | --- | --- | --- | --- |
| z 1150 before (ink) | 2.94 / 2.00 | 24.18 / 1.30 | 5.52 / 0.28 | 45.26 / 11.40 |
| z 1150 now (watercolour) | 1.26 / 1.41 | 10.03 / 0.96 | 2.74 / 0.29 | 27.00 / 14.56 |
| z 1150, the default style | 0.46 / 0.25 | 12.12 / 1.47 | 3.36 / 0.41 | 30.99 / 15.69 |
| z 2050 before | 11.82 / 2.36 | 9.10 / 0.42 | 1.16 / 0.09 | 24.26 / 5.64 |
| z 2050 now | 3.01 / 1.21 | 10.01 / 0.42 | 1.45 / 0.08 | 25.52 / 5.47 |
| z 3640 before | 10.19 / 3.58 | 8.15 / 1.72 | 1.80 / 0.40 | 25.71 / 17.70 |
| z 3640 now | 1.66 / 1.39 | 9.06 / 1.76 | 1.96 / 0.42 | 26.13 / 17.89 |
| z 2050 sunset, before / now | 10.21 / 2.45, then 2.80 / 1.24 | | | |

One knob at a time (z 120 and 1558, day; before 10.35 / 3.09):

| change | swim |
| --- | --- |
| no wobble | 3.07 / 2.35 |
| no wash steps | 10.19 / 2.61 |
| no grain | 10.16 / 2.42 |
| no corner fade, no vignette | 10.36 / 3.10 |
| no smear, no pooling | 12.04 / 3.29 (they follow the picture; without them edges are sharper) |
| no wobble, no steps | 2.51 / 1.76 |
| those and no grain, corners, vignette | 1.16 / 0.19 (what the scene itself leaves: the LOD dither) |
| **as shipped**: no wobble, steps by the pixel's value, grain 0.03 / 0.01 | 2.15 / 1.35 |

So the wobble was nearly all of it, the paper-following wash steps the rest. What was done:
- the wobble is gone (`WC_UV` only reads the paper; `WATERCOLOR.wobble` no longer exists);
- the wash steps no longer read the paper (`steps[2]` is where a step's soft edge starts);
- the grain is fainter (`grain` 0.04 / 0.025 to 0.03 / 0.01): it is fixed to the screen, so it only tints;
- the water's marbling is calmer (`water`: 16 bands at 0.7 to 10 at 0.55): the bands drift with the ripples.
  The meter's `time` number did not single the water out (lake, 1/30 s: 1.72 / 0.10 against the default's
  1.92 / 0.28); this one is by eye, on the owner's "too wavy".

What still does not move with the world: the paper's grain and cloudiness and the pale corners (a faint
tint, about 1.4 of 255 on flat colour), as the default's vignette does not. What moves with it, as in the
default: the banded light, the stepped leaf light, painted shadow edges, the world's mottle, smear and
pooling (they follow the picture's own edges). `shimmer`, `time` and `step` are at or under the default's.

### Cost
The rule set for it: no more GPU than the default High. **This is counted and timed on a CPU rasteriser, not
measured on a GPU** (there is none here).

Texture reads per pixel, High, against the default:

| | default | watercolour |
| --- | --- | --- |
| grade pass (full size) | 1 scene (+1 shafts, +1 bloom) | 1 scene + 4 scene (pool, smear) + 2 paper (256 px, tiling) |
| light shafts (half size each way, only facing the sun) | 28 reads a pixel there (7 a screen pixel) | none: no pass, no buffer |
| bloom (quarter size and down) | bright pass 4 reads, 8 blur draws, 1 composite: 10 buffers | none |
| terrain (35 to 55% of the screen) | up to 4 colour + 4 normal, and the colour again within 16 m (parallax) | up to 4 colour, coarser mips |
| noise arithmetic | none | one 4-hash value noise per fragment of bark, props, riders, timber, water (not terrain, not foliage) |

Low has no shafts, bloom or parallax to give up: there the grade gains its six reads and the terrain loses
its normal reads.

`tools/gpucost.cjs --views 120,496,1558` (forest, meadow, stream; 844 x 390 at ratio 1), `--extra
style=default` then `style=watercolor`, back to back at the final code:

| High | default | watercolour |
| --- | --- | --- |
| post chain draws a frame | 12 | 1 |
| post buffers besides the scene | 11 (shafts 422 x 195, ten bloom levels) | 0 |
| colour-pass draw calls, day | 174 / 149 / 156 | 179 / 154 / 156 |
| fragments written (x screen), day | 1.61 / 1.43 / 1.58 | 1.62 / 1.43 / 1.58 |
| SwiftShader scene ms, day | 1935 / 638 / 511 | 1626 / 488 / 392 |
| SwiftShader frame ms, day | 2030 / 832 / 802 | 1927 / 690 / 523 |
| SwiftShader scene ms, sunset | 1708 / 913 / 838 | 1925 / 821 / 689 |
| SwiftShader frame ms, sunset | 2066 / 1222 / 1240 | 1777 / 1044 / 663 |

| Low, day (forest / meadow) | default | watercolour |
| --- | --- | --- |
| fragments written (x screen) | 1.65 / 1.19 | 1.70 / 1.19 |
| SwiftShader scene ms | 810 / 476 | 676 / 340 |
| SwiftShader frame ms | 805 / 454 | 784 / 305 |

Read it like this: the shadow pass is untouched; draw calls and triangles differ by a few (the style changes
no geometry; what had streamed in differs between runs); overdraw is the same; the post chain goes from 12
draws and 11 buffers to 1 draw and none. The frame is 5 to 47% quicker on this rasteriser in every view; the
scene pass alone is slower in one (forest at sunset, +13%) and quicker in the rest. The milliseconds are a
CPU's, a median of three, on a machine other jobs were using (the same default view read 1526 to 1935 across
runs): they say the style is not dearer here and prove nothing about a phone. A great lake and the mountain
lookout were measured only on an earlier version of the style (which still had the map blur).

Pop-in (`tools/popmeter.cjs`, px changed per metre ridden): no worse than the default in any of the three
runs made. Day, High, z 180, 39 m: 519 (one LOD event of 8,538 px) against 32. Sunset, High, z 690, 4 s: 135
against 36. Sunset, Low, z 690, 4 s: 5219 against 2900 (Low's sunset is the default's known worst). The runs
are short, and the day one was made before the map blur was dropped. From above, 45 m ahead, the hand-over
from real shadows to the dapple shows no ring by day or at sunset, on High or Low
(`handover_*_watercolor.png`).

### What it looks like, and what falls short
Shots (SwiftShader, ratio 1; phone 844 x 390 and wide 1600 x 740, day and sunset, each as `_watercolor` and
`_default`): start, meadow, forest, stream, lake, lookout, vista, flow, title, Workshop; also the great
lake's water, Low, Medium and Ultra, the speed blur on, the shadow hand-over from above, and an iPad's size.

- **Reads as painted**: meadows, the lookout, the stream and lake (marbled water), boulders, an aspen wood
  from above, and every sunset view.
- **The tread reads at a glance** in every phone shot by day; it stays the palest ribbon. In the shade at the
  start it reads by its sunlit patches, a little less plainly than in the default.
- **Falls short of the reference**:
  - Shapes are still the game's: photo-scanned props and ez-tree leaf cards under a painted light. The
    reference's bold, simplified, hand-drawn shapes (rounded bushes with a painted edge, drawn stonework,
    grass as a few strokes) would need new textures or models, not a shader.
  - A sunset loses the default's glow round the sun (no shafts, no bloom): calmer and more violet, less dramatic.
  - Distant tree lines keep a stipple (the LOD cross-fade dither and small sky holes in crowns, which the
    pooling outlines); most visible in the wide shots.
  - The **Workshop** is drawn straight to the canvas without the grade: it gets the banded light and nothing
    else, so it looks nearly as before.
  - The small HUD text top left (battery, TOP / BEST) is a little fainter over the pale horizon wash than
    over the default sky, which is already low contrast there.
  - The rider is the darkest thing on screen by day (dark clothes, flat shade): readable against the pale
    tread, less so against dark forest shade.
  - Close to the camera at the wide size, the ground still shows the pebbles of the photographs.

### Not verified
No GPU and no phone here: frame rate, the look on a real screen (colour, how the grain reads
at ratio 1.5 on a 6 inch screen), and the feel in motion are unverified: `tools/swim.cjs` measures still
frames a lens shift apart on a CPU rasteriser at ratio 1, not what a moving picture does to a stomach. The far tread seen down a vista's valley was not shot (the view
tried did not show the valley). With shafts and bloom gone, two rungs of the `adapt.js` ladder shed nothing
in this style (as on Low).

## Ink and wash (pen-and-ink sketchbook)

The same game drawn like a field sketchbook of a trail: confident dark pen lines on trunks, rocks, riders
and the trail's edges, hatched shade, soft muted watercolour washes, white paper in the highlights and the
distance fading into the page. Same game, same layout: a rendering change only (no `land.js`, physics,
picker or collider was touched).

**Switch.** `?style=ink` (`INK` in `src/timeofday.js`; its knobs are constants in `post.js` and
`terrain.js`). Works with every preset (Low to Ultra) and both times of day. `?nopost` has no ink (the look
is drawn in the post pass). (On its own branch it was the default, and Node was on it too; here Node is on
`default` like every other style.)

### How it is drawn

1. **`post.js`, the grade** (`INK_GLSL`, the one full-screen pass to the screen that already existed). With
   ink no sun-shaft or bloom buffers are made at all; the scene target keeps its depth (`DepthTexture`, the
   same one the sunset's fans use, resolved from the multisampled buffer). Per pixel:
   - **Lines**: the second difference of 1 / depth one pixel either side, across and down, relative to
     the pixel's own. 1 / depth is linear across any plane on screen, so ground seen at a grazing angle
     (most of the frame) gives no line, and silhouettes and creases do (`INK_LINE` 0.15 to 0.5). Three depth
     taps, not five: in a 2 x 2 quad `dFdx` / `dFdy` already hold one neighbour's difference, so only the
     neighbour on the other side is read. The line weight fades out from 30 to 100 m (`INK_LINE_FADE`;
     it was 55 to 160, and every hole through a far crown was a line). A line is about two pixels of the
     buffer wide at any size (thinner-looking at 1600 x 740 than on the phone).
   - **Washes**: the colour tone-mapped by the renderer's own ACES (`toneMapping()`), its value lifted and
     gathered into soft bands (`INK_BANDS` 0.75), its colour muted (`INK_SAT` 0.45) and multiplied onto
     the paper; the highlights are the paper itself. The paper's noise granulates the pigment.
   - **Hatching**: diagonal strokes fixed to the page (`INK_HATCH_GAP` 4.5 phone pixels apart, a little
     wobbly) coming in under 0.4 of the wash's value, crossed under 0.2 (`INK_HATCH`), at half strength.
   - **Distance**: everything fades into the paper from 40 m, most of the way (85%) by 300 m
     (`INK_FADE`); the sky is paper with a fifth of its colour.
   - **Paper**: warm cream (warmer at a sunset), a fibre and blotch noise fixed to the screen, the page's
     edges a shade darker.
   - Hatching and paper sizes are in phone pixels: `shared.uInkPx` is the buffer's height / 390 (the same
     on the phone at ratio 1.5, an iPad or a desktop, and it follows the adapt ladder's resolution).
2. **`terrain.js`** (ink only): the ground photos read two mips coarser (`INK_TEX_BLUR` 4) so the ground is
   a wash and not a photo; no normal maps and no parallax (a flat wash has nothing for them to show: that is
   two to three texture reads a pixel fewer on the ground); a **pen line along both edges of the tread**
   (`INK_EDGE_PX` 1.3 phone pixels wide on screen, wobbling with the edge's own noise, gone by 110 m), and
   the tread paler (`INK_TREAD_LIFT`, 0.35 by day, 0.7 at a sunset) so it stays paper in shade where the
   rest hatches. The trail's edge is not a depth edge, so the post lines could not draw it.
3. **The Workshop** draws through the same grade (`Post.renderOther`, no fans), so the bench is ink too.
4. **The HUD** (`index.html`, `<style id="ink">`, colours only): the riding HUD, speed picker, jump and
   pause buttons in dark pen with a paper halo (white text was lost on the paper). The menus keep their
   dark glass panels (light text on them reads; restyling every menu colour was not tried).

### Knobs

`post.js`: `INK_PAPER`, `INK_COLOR`, `INK_LINE`, `INK_LINE_FADE`, `INK_BANDS`, `INK_SAT`,
`INK_HATCH`, `INK_HATCH_GAP`, `INK_FADE`. `terrain.js`: `INK_TEX_BLUR`, `INK_EDGE_PX`, `INK_EDGE_FADE`,
`INK_TREAD_LIFT`.

### Cost

Measured with `tools/gpucost.cjs` (software GL, 844 x 390 at ratio 1, `--extra style=default` against
`style=ink` on the same build; 3 s of autopilot, two friends). SwiftShader milliseconds are noise here (the
scene alone moved 30% between runs of identical geometry) and say nothing about a phone.

| view | draw calls colour + shadow + post | triangles | fragments / px | post buffers |
| --- | --- | --- | --- | --- |
| High day z 120 (forest) | 174 + 78 + **12 -> 1** | 1.318M + 0.451M, same | 1.61, same | scene, shafts, 10 bloom -> scene (+ its depth) |
| High day z 1040 (mountain, lookout, vista) | 155 -> 154 + 57 + **12 -> 1** | 0.757M, same | 1.45, same | as above |
| High sunset z 1040 | 155 -> 157 + 61 + **12 -> 1** | 0.756M -> 0.775M (streaming noise) | 1.46, same | the depth was there already (fans) |
| Low day z 120 | 176 + 77 + 1 -> 1 | 0.649M + 0.233M, same | 1.65, same | scene -> scene + depth |

The scene draws the same geometry with the same overdraw; what changes is per pixel. Texture reads per
screen pixel, counted from the shaders as `docs/features/graphics-pass.md` does (High on the phone, 1266 x 585):

| | default High | ink High | default Low | ink Low |
| --- | --- | --- | --- | --- |
| post: scene resolve | 1 | 1 | 0 (no MSAA) | 0 |
| post: depth resolve | 0 by day (1 at a sunset) | 1 | 0 | 0 (the depth is the scene's own) |
| post: shafts | +7 riding into the sun | none | none | none |
| post: bloom | 2.5 | none | none | none |
| post: grade | 2 (+6 speed blur) | 4: scene + 3 depth taps (+6 speed blur) | 1 | 4 |
| terrain (54% of the forest view): normal maps, parallax within 16 m | 2 to 3, +2 to 3 near | 0 | 2 to 3 (no parallax) | 0 |
| **total a screen pixel, away from the sun** (terrain reads times its 54% share) | **about 6 to 6.5** | **about 6** | **about 2.2** | **about 4** |
| **into the sun** | **about 14** | **about 6** | | |

So on High the ink look costs about what the default does riding away from the sun (a little less by these
counts: the bloom and the terrain's normal maps and parallax pay for the depth and its taps) and about half
the post reads riding into the sun (no shafts). It also does more arithmetic in the grade (four value-noise
lookups, the tone map, the hatching) at full size; that is ALU, not counted above, and not timed on a GPU.
**On Low it costs more than default Low** (about +1.8 reads a pixel: Low has no shafts or bloom to give up),
still well under High. The grade's edge test was cut from five depth taps to three (the 2 x 2 quad's
`dFdx` / `dFdy` is already one neighbour's difference) to keep it there.

### Pop-in

`tools/popmeter.cjs` (z 660, 4 s, day; px changed per metre ridden; one run each, and one event dominates):

| | default | ink |
| --- | --- | --- |
| High | 48 (forest 33; worst event 660 px) | 271 with the first line fade, 226 with the second (forest 217; worst 4052 px) |
| Low | 214 (forest 111, forest shadows 98) | 180 (102, 69) |

**On High the ink look makes the LOD0 to LOD1 crown swap (`pop-in.md`) about six times as visible**: the
crown's leaves change, and in ink each changed leaf is re-outlined and may cross a hatch threshold. Looked at
(before / after of the worst event): stipple-like changes over one crown 20 to 30 m off. Fading lines out
sooner took a sixth off; flattening the bands (0.45) did not help (296, within the run-to-run spread). Not
fixed. Things fixed to the camera (the hatching and paper are fixed to the screen) are invisible to the
meter; how the page-fixed hatching looks while riding was not seen (no GPU, stills only).

### What it looks like

Pairs (`<view>_<day|sunset>_<844|1600>_<default|ink>.png`, 80 shots, High, software GL) were made for the
start, a meadow (z 496), the dense forest (z 120), the stream (z 1558), the first great lake (z 3640), the
mountain's lookout (z 1040), a vista (`?start=vista`), a flow section (`?start=flow`), the Workshop and the
title screen. Seen in them:
- **Reads as a sketch** in the forest, the start, the meadow, the vista and the flow section: pen outlines
  on riders, trunks, ferns and fences, hatched shade, pale washes, the far trees fading into paper. Best at
  a sunset: the long shadow stripes become cross-hatching with paper-orange light between.
- **The trail reads at a glance** in every view: a pale (paper) ribbon with a pen line along each edge.
  In deep sunset shade the tread is hatched too, lighter than its banks; the edge lines carry it.
- **Weak spots**: grass cards and leaf crowns draw scribbly dark tufts (their alpha-tested edges are depth
  edges); the lake by day is so pale the water barely shows (it is beyond the fade's start); the 1600 x 740
  lines are one pixel at that size, thinner than on the phone; the title screen's dark glass and gradient
  sit over the paper (not restyled); speed digits over dark trees lose a little against the paper halo.
- Six shots (two default, four ink) first came out washed into fog / paper: the haze had not eased in by
  the third frame on a loaded machine (the default's look the same way: white fog). Retaken, they are normal.
  Shots live in the helper's scratch folder; the ink half was retaken after the last tuning. The default style's shots match the pre-change ones within the
  build's own run-to-run noise (`tools/imgdiff.mjs`: 1.0 to 7.1 mean difference against main, 3.1 to 6.5
  between two runs of this build), and every ink line of code is behind `INK`. Headless tests: 572 passed,
  0 failed (`tests/timeofday.test.mjs` holds the style parse).

### Not verified

No GPU or phone here (SwiftShader): frame rate, how the colours look on a phone's screen, and anything
that moves. Lines and hatching thresholded per pixel can crawl or flicker while riding (the hatching is
fixed to the page, so the world slides under it: a "shower door" look that is part of the style but may
read as swimming); alpha-tested leaves and the LOD cross-fade's dither draw scribbly lines in crowns.

## Adding a style

A single style: add its knobs and name to `STYLES` and `STYLE_NAMES` in `src/timeofday.js` (the test wants
the same keys in both; a `time` overlay must name every time of day and only keys the presets have), export
what the renderers read, and give it its own section here. A renderer must leave its GLSL out entirely in
the default style: check the default's shader text against the build before (`gl.getShaderSource` of every
program). To put it in the journey as well, give it a column in `JOURNEY_STYLES` and its numbers in
`journeyStyleLook`, and make each of its parts a uniform that skips its work at 0.
