# Headlight

The owner (2026-12-03): "How hard would it be to have the lights in the front of the onewheel
actually cast light on the sunset setting? There are some points that are a bit dark and it would
look cool to have the headlight showing light. But is that costly for the GPU?", then "Yes go
ahead with both" (the other half, Easy / Harder labels on the Time picker, is not this feature).

At a sunset, on High and Ultra, the player's board lights the ground ahead of it: one real
three.js `SpotLight`, no shadows, warm white. Friends' boards, the Workshop's bench board and day
have none.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "How hard would it be to have the lights in the front of the onewheel actually cast light on the sunset setting? There are some points that are a bit dark and it would look cool to have the headlight showing light. But is that costly for the GPU?" then "Yes go ahead with both"; then a narrow beam aimed far out ("The race a little to hard now. ... Also the light is great. I think it needs to light the ground less and light the distance more. I was riding into the the sunset and the ground was all lit up, seemed like I would not be able to see the light there in that situation. It is good, just some tweaks." quote: the ground "all lit up" riding into the sunset).
- **Why Sunset, High and Ultra only, one SpotLight, no shadows**: the GPU cost (in this doc); Day is unchanged.

## Code

- `src/timeofday.js`: the `headlight` field of each time preset (`null` by day; the sunset's spec:
  colour, intensity in candela, distance, half-angle, penumbra, decay, where the lamp sits and
  where it aims), `headlightWanted(time, qualityName, params)` (decided once at boot),
  `headlightLevel(state, shed)` (0 or 1 each frame), `HEADLIGHT_QUALITIES`. No three.js, no DOM:
  `tests/timeofday.test.mjs` pins both functions and that day has `headlight: null`.
- `src/rider/board.js`: `addHeadlight(board, spec)` puts the light and its target in the deck's
  frame (`tilt`), so it pitches, rolls, flies and tumbles with the board; `aimHeadlight(h, sign,
  level)` turns it to the end the board travels toward (`sim.travelSign`) and sets its intensity.
- `src/main.js`: `HEADLIGHT` (after `pickQuality`), `installShaderPatches(quality, { headlight })`,
  the light made after `makeBoard()` for the player's board only, `aimHeadlight` every frame in
  `present()` from `state`, the wipe-out and `adaptive.level.shed`; `__tf.headlight`.
- `tests/headlight.test.mjs`: the beam points the way of travel at any heading, forward and switch,
  from the leading end, down; off is intensity 0 with the light still in place.
- `tools/gpucost.cjs --js '...'`: run a line in the page before the ride (how the shed case below
  was measured: `--js '__tf.adaptive.rung = 1'`).
- `src/world/env.js` (`installShaderPatches`): with the headlight only, the spot loop in
  `lights_fragment_begin` calls `RE_Direct` only `if ( directLight.visible )`. three shades every
  spot on every lit pixel even where it adds nothing; `getSpotLightInfo` already knows (outside the
  cone, past `distance`, or intensity 0 all leave `visible` false), so the BRDF is skipped there.
  When the light is off the branch is the same for the whole screen. Warns if the chunk changed.

## Rules that must not break

- **A light is baked into every shader program** (`NUM_SPOT_LIGHTS`), so whether there is one is
  decided at boot, like the time of day and the preset, and never changes mid-ride. Off is
  intensity 0 (a light with intensity 0 still counts; `visible = false` would not and would
  recompile everything). `renderer.info.programs.length` stays the same when it is switched.
- **Day is untouched**: no light, and the chunk patch is not applied (its text is not in any
  program). Proved below by every program's source.
- **Only High and Ultra**, and it is the **first thing shed**: off whenever the adapt ladder is
  below rung 0 (`shed > 0`, the rung that drops the speed edge blur), and then **off for the rest
  of the ride** (`headlightShed` in `main.js`, cleared by a fresh ride): a GPU on the edge would
  otherwise fade it in and out each time the ladder probes back up. So a phone whose readout shows
  `high -1` or lower has no headlight. No rung of its own, so
  `tests/adapt.test.mjs` is unchanged. Low and Medium never have it (`?headlight=1` forces it on
  any preset at a sunset, `?headlight=0` off).
- **On while riding and paused, off on the title screen, the Ride over screen and the Workshop,
  and off in a wipe-out** (`headlightLevel`; `sim.crashed`, the ragdoll or the respawn fade): left
  on, the lamp lay against the fallen rider and lit the body into a white blob with a bloom halo.
  `present()` eases it over about a fifth of a second (a sync frame snaps), so a fall or a respawn
  does not switch it like a lamp. The ease runs on game time: paused, it holds where it was.
- **It follows the way of travel** (`sim.travelSign`, which has its own hysteresis: -1 under
  -0.8 m/s, +1 over -0.3): riding switch, it moves to the tail and points back (a real
  Onewheel swaps its white and red lights). The board's light-bar meshes do not swap colour (the
  white bar stays on the nose): an owner decision if it matters.
- Look only: no physics, nothing reads it.

## The beam

The owner, after the first version (2026-12-03): "the light is great. I think it needs to light the
ground less and light the distance more. I was riding into the the sunset and the ground was all lit
up, seemed like I would not be able to see the light there in that situation. It is good, just some
tweaks."

The lamp sits 0.3 m above the axle (0.44 m above the ground; the real light bar is at about
0.16 m) and 0.42 m out at the leading end, aimed at the ground **60 m** ahead (the axis 0.4 degrees
below level); half-angle **18 degrees**, penumbra **0.7** (full strength within 5.4 degrees of the
axis, then a smooth fall to the edge), **45 cd (was 90, then 60; 2026-12-05 "dim the headlight a little more."; 2026-12-05 the owner: "I like the distance for the headlight now.  It is just a tad too bright.  Is making the riders in front of me shine and it is brighter than the sunset."), reach 60 m, decay 0.5**.

- The ground within 1.3 m of the lamp is outside the cone, and the ground reaches the beam's full
  strength only about 4 m out (5.4 degrees below the axis). On level ground the most any ground
  gets is about 9 (three's units: cd x falloff x cos) at 2 m, against 25 from the old beam at 1 m (its peak 29)
  (`tests/headlight.test.mjs` pins it: less than 0.7 of what a trunk 30 m out gets, from 1.3 to 12 m).
- Decay 0.5 (not 2) is what lets it reach: an upright face on the axis gets 40 at 5 m, 28 at 10 m,
  14 at 30 m, 9 at 40 m, 3 at 50 m (the sunset's sun is 5.6). The tread far ahead is lit at a
  grazing angle, so it is trunks, bushes, ferns and friends down the trail that catch it.
- Decay 1 (12 degrees, 300 cd, aimed 30 m) lit the tread 3 to 15 m out but hardly anything past 20 m
  (the far box: +0.7 to +1.8 at z 3130 and z 150, against +3.6 to +8.4 now); on paper it puts more
  on a friend 6 m ahead (50 against 37 on the axis), though the wider cone here lights more of a
  friend's body.
- It pitches with the deck: at full throttle (the nose 0.085 rad down) the near box is still +1.2,
  the near ground at most a strip just past the nose; in pushback (0.11 rad up) the beam lifts
  about 6 degrees into the trees (not shot with these numbers).
- Impostors do not take it: on High they fade in from `lod1` 72 m (times a per-tree factor in
  `forest.js`) less its 10 m band, about 62 m, so at most the last few metres of the reach, where
  the light is down to 3 or less, meet the swap.

Measured (sunset, High, 844 x 390, solo, the sun in front: `?friends=` so nobody stands in the
boxes): mean luminance, 0 to 255 on the sRGB values, of three boxes of the frame, the light's share
above the same view without it (`?headlight=0`): **near** (the bottom centre: legs and ground 0 to 3 m),
**mid** (the centre: tread and bushes 3 to 15 m), **far** (the upper centre, 20 m and beyond).

| view | near: old / new | mid: old / new | far: old / new |
| --- | --- | --- | --- |
| z 3130 (riding straight into the sun, pines) | +31.8 / +2.7 | +13.0 / +19.7 | +1.6 / +3.6 |
| z 3130 at full throttle (nose down) | +35.2 / +1.2 | +16.1 / +30.0 | +1.9 / +5.8 |
| z 150 (pine forest, sun ahead) | +23.7 / +2.7 | +11.1 / +26.3 | +0.1 / +8.4 |
| z 700 (aspens, open) | +21.8 / +1.9 | +6.0 / +12.0 | +0.3 / +0.1 |

Two runs of the same solo view agree to about 0.3 in each box; the far box is mostly bright sky
and sun haze, so lit trunks there show as a few points. With the two friends along the friend
5 to 10 m ahead is lit warm (bright on a white shirt, not a white blob as 120 cd made it).

What was tried before (sunset, High, 844 x 390, chase camera):
- A 34 degree cone aimed 7 m ahead, 40 cd: a faint pool, hard to see. At 400 cd: a hot white
  blob at the nose with a bloom halo. A low lamp with decay 2 puts most of its light on the first
  metre or two (ground irradiance falls as height / distance cubed: at 1 m it is about 50 times
  what it is at 4 m).
- A narrow beam (7 degrees, aimed 20 m out, 600 to 1000 cd), so the near ground is outside the
  cone: from above it is a clean streak 3 to 8 m ahead, but **from the chase camera it is entirely
  behind the rider** (a 1 m wide pool 4 to 8 m past the rider is inside the rider's silhouette).
- What was kept first: a wide soft cone (40 degrees aimed 12 m out, decay 2). The pool spread
  round the rider's legs on the ground ahead, and ferns, grass and trunks either side caught it,
  which is what showed from behind; riding into the sun that pool was all there was (the owner's
  note above), so it was replaced by the beam described first.

## Friends keep their colour (2026-12-22, `LOOK2`; `?look=0` is the beam above)

At a sunset a friend 8 to 11 m ahead was a white ghost (Gent's pink coat, HowLau's grey shirt), a sign lost its brown, leaves
went mint, and the beam lay on the trail as a pool with a sharp pointed tip. An upright face 10 m out got 28 of the lamp's light where the
sunset's sun is 5.6. `TIME.headlight` keeps its reach, brightness and aim; `BEAM` (`timeofday.js`) is laid over it:

- `most` 4 near by, 30 far off: the most light on any surface, square on, eased into (`x / sqrt(1 + (x / most)^2)`). Where friends ride the
  lamp never outshines the sun.
- `cap` 0.2 near by, 0.6 far off: the most a surface may send back, by its colour's brightest channel, eased the same way, so all three channels go
  down together and the hue stays. A pale coat, a sign, a white rail or a leaf meets it; dark bark hardly does. The ground has its own,
  `ground` 0.6, so the beam still shows on the tread.
- `far` 12 to 26 m: over these metres both ceilings open up. With one ceiling everywhere trunks and bushes down the trail lost a third or more of
  the beam, and the owner asked it to "light the distance more".
- `near` 0.8 to 4.5 m from the lamp: it comes up over these metres (the pointed tip was where the cone met the ground).
- `angle` 22, `penumbra` 1, the cone's falloff squared: the same core as 18 degrees at 0.7 (within 8% of it out to 9 degrees off the axis) and
  a tail in place of an edge.

No material was touched: it is one step in the spot loop, just before the material takes the light. WebGL: `board.js` `beamGLSL`,
put in by `installBeam` after `installShaderPatches` (it needs the `directLight.visible` guard that puts in). WebGPU: `gpu/lights.js` `BeamLightNode`.
Only the headlight takes it, not the Workshop's lamp: `decay < 1` in the GLSL (that lamp has 2), `light.isOwBeam` in TSL. Foliage is what has
neither `owRim` nor `owGround`; it takes light from the side too, so its share is worked out that way.

Measured (classic, High, 844 x 390, mean RGB; old beam / now / no headlight):

| patch | old | now | none |
| --- | --- | --- | --- |
| Gent's coat, 11 m (z 1880) | 241 208 183 | 158 102 101 | 94 55 70 |
| his black hair | 151 126 123 | 65 56 63 | 17 13 24 |
| tread 3 to 5 m (z 3560, from above) | 217 168 103 | 193 136 81 | 155 93 55 |
| tread 8 m | 185 128 81 | 179 123 76 | 155 95 58 |
| tread past the friends | 166 107 61 | 166 107 60 | 163 104 58 |

The beam's share of the picture, solo, mean luminance of three boxes (the same frame with the lamp at 45 cd less the lamp at 0; x 300 to 544; near
y 275 to 390, mid 175 to 265, far 95 to 170): z 150 near 0 / mid 8.1 / far 7.0 before, 0 / 3.6 / 7.4 now; z 700 0 / 7.3 / 1.8 before, 0 / 5.7 /
2.4 now. What mid lost is the pool behind the pointed tip and the bushes 5 to 15 m out that went mint.

Cost: a few arithmetic steps on pixels inside the cone; no texture, draw call or program more. Tests: `headlight.test`.
Not checked: a phone, a real GPU, the beam moving through a turn.

## Which materials take it

Every `MeshStandardMaterial` and `MeshLambertMaterial` in the scene takes the spot from three's
own light loop, with no change: the terrain and the tread (`terrain.js`; the sunset's `groundLift`
and `rim` are only in the sun's loop and do not apply to the spot), tree bark and crowns
(`trees.js`, LOD0 and LOD1, instanced; crowns and ground cover use the leaf lighting,
`patchLeafLighting`, which replaces Lambert's `RE_Direct` for every light, so lit grass and ferns
glow a little through), ground cover cards and props, roots, structures (bridges, cabins), signs,
landmarks, skills, rocks and boulders, riders and boards, folk and critters (Lambert, skinned).
**Not lit by it** (custom `ShaderMaterial` or `MeshBasicMaterial`): water (`water.js`) and the great
lake, tree impostors (beyond its 60 m reach on High and Ultra), the sky, motes and sun fans, the ambulance's
unlit parts and lights, cabin window glass, wildlife's blob shadows. None is patched: water is
the one that might show (riding into a ford at a sunset), and a spot term there would be a new
copy of three's lighting in the water shader.

## Cost (software GL, a proxy: no GPU here)

`node tools/gpucost.cjs --q high --time sunset --views 150,700,1040`, 844 x 390, three ways: no light
(`--extra headlight=0`), the light on, the light there but shed (`--js '__tf.adaptive.rung = 1'`).

| view | draw calls (colour + shadow + post), triangles | SwiftShader scene ms: none / on / shed |
| --- | --- | --- |
| z 150 (pine forest) | 175 + 74 + 12, 1.197M + 0.528M: the same all three ways | 2568 / 2318 / 2464 |
| z 700 (aspens) | 173 + 76 + 12, 1.011M + 0.859M: the same | 2600 / 2567 / 2510 |
| z 1040 (mountain) | 157 + 61 + 12, 0.783M + 0.222M: the same | 654 / 783 / 661 |

No draw call, triangle, render target or shadow map is added (no shadows: a shadowed spot would be
a second shadow pass). Fragments and cover are unchanged too (it adds no geometry). The time is
within the run-to-run spread (the machine was shared with other sessions): SwiftShader cannot see
the difference. What it costs on a GPU is arithmetic in the fragment shader of every lit material:
one more iteration of three's spot loop (a normalize, a dot, a smoothstep) on every pixel, and the
BRDF (GGX on Standard, the leaf lighting on foliage) only on pixels inside the cone and its 60 m
reach (the patched `if ( directLight.visible )`: it reads three's own cone and distance test, so it
has no numbers of its own to keep in step). Measured (`?nopost`, the spot at decay 0 and
10,000 cd so every pixel it reaches saturates, against it at 0): the first beam (40 degrees, 20 m)
9.8% of the screen in the pine forest (z 150), 4.5% in the aspens (z 700) (re-measured 9.1% / 5.0%);
the far beam (18 degrees, 60 m) **5.3% / 2.1%**: a narrower cone covers less of the screen than the
old wide pool, though it reaches three times as far. No texture reads. The guard is in all 33 lit programs of 64 at z 700. Shed (or on the title screen, or in a wipe-out) the BRDF
is skipped on every pixel with a branch that is the same across the screen. Program count with the
light: 64 against 64 without at z 700 on High (the spot is a define, not new programs), and switching
it off and on mid-ride compiles nothing (`renderer.info.programs.length` 64, 64, 64). So the cheap
fake (a glow decal) was not needed. Not timed on a phone.

The far beam, the same command: the same draw calls and triangles at all three views, scene ms
2262 / 2490 / 671 (within the spread above). Programs at z 700 on High (after one more frame):
63 with it on, 63 with it switched to 0, 63 with no headlight, as before the change.

## Day is unchanged

- Every compiled program's vertex and fragment source, the lights in the scene (hemisphere and sun)
  and the program count, base commit against this one: day High z 496 identical (63 programs);
  day High z 700 and Low z 1558 identical apart from one program's `SHADER_NAME` line (which
  character material compiled a shared program first: it changes between two runs of the base
  too). Sunset on Low (no headlight): identical, 57 programs.
- Screenshots (`tools/shotset.cjs`, 844 x 390), base against base (the noise floor) and base
  against this: day High z 150 4.16 / 1.99 mean difference, z 496 0.22 / 0.05, Low z 1558 0.10 /
  0.01, sunset Low z 150 3.03 / 0.48: all within the base's own run-to-run noise.
- The far beam changes only the sunset preset's `headlight` numbers, which nothing reads by day or
  on Low and Medium. Screenshots before / after it against this build twice (the noise floor): day
  High z 150 3.77 / 0.49, z 496 0.56 / 2.17, sunset Low z 150 0.83 / 3.32; program counts equal.

## Checked / not checked

- **Checked** in screenshots (sunset, High, 844 x 390, with and without): the pine forest in shade
  (z 150), the aspens (z 700), a brush run (z 2800), the mountain climb (z 930), a wipe-out (z 150:
  the blob that made it go off), the title screen (intensity 0), Low (no light), the look-back
  camera (R1: the pool is the bright patch at the bottom edge, the rider's front softly lit). The trail still
  reads at a glance in each. (That was the first, wide beam.)
- **Checked for the far beam** (sunset, High, 844 x 390): riding into the sun at z 3130 and z 150,
  the aspens at z 700, solo and with friends, level and at full throttle
  (nose down): no pool at the legs; a warm streak up the tread from 2 to
  3 m past the nose, ferns and bushes 5 to 15 m out lit, trunks about 20 to 35 m down the trail lit (a
  difference picture against no light shows them); friends ahead lit warm. No console errors. In
  full open sun (z 2050, the trail in direct light) it barely reads (near +4.4, mid +4.2): the sun
  there is brighter than the beam.
- **Not checked**: anything on a phone's screen or GPU, the frame rate, how it looks while riding
  (the beam sweeping through a turn), a friend right in front of the lamp (decay 0.5: one 2 m ahead
  gets about 64, brighter than one at 6 m), riding switch on screen (only by the test), fords and the
  great lake (water does not take it), Ultra and Medium shots, the pause menu, the look-back camera
  with the far beam, a climb (the deck pitches with part of the slope, so on a steep climb under
  throttle the beam meets the ground nearer: z 930 not shot).

Moved from CLAUDE.md 2026-12-03, full text: Must not break: decided at boot, never added or removed mid-ride (off = intensity 0); day and Low/Medium have no light and no patch; off on the title screen, in a wipe-out and once the adapt ladder sheds (rest of the ride).

## Rules that must not break (moved from CLAUDE.md)

Must not break: decided at boot, never added or removed mid-ride (off = intensity 0); day and Low/Medium have no light and no patch; off on the title screen, in a wipe-out and once the adapt ladder sheds.

Must not break (moved from CLAUDE.md): decided at boot, never added or removed mid-ride; day and Low/Medium have no light.

## The CLAUDE.md entry in full

Moved here word for word on 2026-12-03 to make room in CLAUDE.md (the owner's quotes stay there too).

Then: "The race a little to hard now. ... Also the light is great. I think it needs to light the ground less and light the distance more. I was riding into the the sunset and the ground was all lit up, seemed like I would not be able to see the light there in that situation. It is good, just some tweaks.": the beam is now a narrow, nearly level cone aimed 60 m out (half-angle 18°, decay 0.5), the ground at the feet stays dark (`tests/headlight.test.mjs`).

### As CLAUDE.md had it (shortened there 2026-12-04, verbatim)

(the owner: "How hard would it be to have the lights in the front of the onewheel actually cast light on the sunset setting? There are some points that are a bit dark and it would look cool to have the headlight showing light. But is that costly for the GPU?"; "Yes go ahead with both") Sunset, High and Ultra: one SpotLight (no shadows) on the player's board. `timeofday.js` `headlightWanted` / `headlightLevel`, `board.js` `addHeadlight`, `env.js` spot guard; `tests/headlight.test.mjs`.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Headlight":

```text
(the owner: "How hard would it be to have the lights in the front of the onewheel actually cast light on the sunset setting? There are some points that are a bit dark and it would look cool to have the headlight showing light. But is that costly for the GPU?"; "Yes go ahead with both") Sunset, High and Ultra: one SpotLight, no shadows. `timeofday.js` `headlightWanted` / `headlightLevel`, `board.js` `addHeadlight`, `env.js` spot guard; `tests/headlight.test.mjs`.
```
