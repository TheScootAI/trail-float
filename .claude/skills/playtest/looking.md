# Looking at a shot

How to judge the PNGs `shotset.cjs` writes. A screenshot counts as evidence only after you have
opened it: say nothing about a picture you have not read, and name its path when you report it.

## Is it a picture at all?

- Nearly all black, one flat colour, or a flat band across part of the frame usually means the
  camera sits inside a trunk, rock or the ground, or the shot fired before anything loaded. Move the
  camera (`t.view`, `t.chase.snap`) and shoot again; do not report it as a result.
- Sunset is meant to be dark. Before calling a sunset frame broken, shoot the same view at
  `"time": "day"` and compare.
- Read the console lines first (section 3 of the skill): a shader error renders black or pink.

## The views a change owes

1. What the owner sees: 844 x 390, chase camera, at a place where the change shows.
2. A close view of the thing changed (`t.view` from a few metres). Small things at the phone size
   need cropping and enlarging before judging (the Wildlife recipe in `recipes.md`).
3. If it moves, a frame mid-motion (mid-run, mid-crash, mid-jump), not only the rest pose.
4. If many copies are placed, judge ONE first, then several places: the ground differs under each
   (the "check every instance" rule). Name places by kind and index (`node tools/where.mjs <kind>`;
   `?start=<kind>:<n>` with the kinds in `KINDS`, `src/checkpoints.js`), not a bare z: z positions
   move whenever `land.js` changes.

## Before and after

Change one thing and hold everything else: same views file, same preset, same time of day, same
rider. Shoot both builds into two folders, then `node tools/imgdiff.mjs <before> <after> --out <dir>`
says how much changed and where. Light, style and preset are baked in at boot, so each variant is its
own page load (its own view with its own `q`), never a switch mid-page.

## Lighting, shadows, art styles

- Judge the light on what it falls on (ground, trunks, the rider), not on the source. Pick a view
  with something that casts a shadow, so the direction shows.
- Day AND sunset, Low AND High (the pop-in rule), post on (the time-of-day rule).
- A shadow that floats off its object or speckles a surface is bias set for another scale; a blurry
  one usually means the shadow camera covers far more than the view sees.

## Shape, size, read

- Outline first: at the distance it is seen, does the thing read as what it is? Texture cannot fix a
  wrong silhouette. Things that share the trail need different light and dark patterns, not only
  different shapes (the squirrel and the fox, `docs/lessons.md`).
- Size against something known in the same frame: the rider (1.76 m, `RIDER_HEIGHT` in `skin.js`), the tread, a trunk.
  An imported model's units are a claim until a bounding box confirms them.
- The trail must read at a glance on the phone preset.

## When it will not come right

Two fixes of the same look that did not help mean the approach is wrong (construction, asset, camera
or light), not the numbers. Say so and change the approach instead of stacking adjustments.
