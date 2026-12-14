# How Forest Light was built

The reference is [commit c0712c4](https://github.com/TheScootAI/trail-float/commit/c0712c466baddfae5efbda183ca62f7677737f04) on `codex/original-forest-light`. The parent was `31dda9d`. The values below belong to that camera, scene scale and tone mapper. Use them to understand the decisions. Tune new work from actual game views.

## Three scenes to study

**Trailhead, day, z=0.** Cover the upper half of the image. Can you follow the dirt from under the wheel? Then look at the upper half. Can you tell where you will be in a couple of seconds? The ground shader reused existing noise at several scales so the edge wandered while the playable width stayed fixed. The dirt became warmer, the shoulder darker and the surface normal less pronounced along the compacted centre.

**Meadow, day, z=496.** The first lighting pass made white flowers bloom into bright smudges. Reducing the flower card material to 0.59 of its previous linear colour kept more petal detail. That correction left the sky and rider alone. The peaks behind the trees gained detail while haze kept them lighter and softer than the nearby trees.

**Forest, sunset, z=120.** The original already had shafts and long shadows. Compare the dark clothing against the foliage and look for detail in the trail at the edge of the glare. The new pass adjusted sky fill, haze and colour grading. It preserved the sunset direction and board headlight. Check the long shadows across the dirt before moving any light.

## Where to make a change

| Area | Reference code | Decision and reason |
|---|---|---|
| Daylight | `src/timeofday.js` → `STYLES.default.time.day` | Linear sun RGB went from [1, 0.90, 0.74] to [1, 0.81, 0.55]. Strength rose from 4.2 to 5.8 while hemisphere strength fell from 1.9 to 1.68. This separates pools of light from cooler shade. Keep enough fill for dark clothing. |
| Ground | `src/world/terrain.js` → `packedDirt` | Reuse the dirt mask and existing noise reads. Reduce normal variation by up to 32% in the worn centre. Use the board direction for an elongated contact patch and a smaller one for the tire. Fade both as clearance increases from 5 to 56 cm. |
| Rider | `src/rider/skin.js` → `riderSky` | Weight a soft blue reflection by upward-facing normals and view angle. Check the helmet, shoulder and shirt folds in shade. Keep the original textures and roughness. |
| Plants | `src/world/groundcover.js` → `addLupines`, `bloom` | Reuse the plant shader. Respect existing water, sign, trail and rock exclusions. Compare cell data with the feature off and on after excluding the new decorative layer. |
| Distance | `src/world/env.js` → `skyFrag`, `tRanges` | Sample the baked relief by bearing and elevation. Repeat horizontally. Use gradients of the continuous viewing direction to avoid an obvious seam at the angle wrap. Test a full camera turn. |
| Contact shading | `src/post.js` → `horizonPair`, `contactShade` | Compare four pairs of opposite depth samples to avoid darkening a uniform slope. Reject large depth gaps at silhouettes. Fade from 10 to 24 m. Reuse the sunset depth target. Desktop High and Ultra only. The first adaptive step skips the taps, though the depth target can still cost bandwidth. |

## What Blender contributed

**Near the wheel, spend geometry on the silhouette.** The lupine has two unequal flower spikes. A spiral of folded violet blossoms narrows toward pale buds. Palmate leaf fans and dark roots make it legible from above. Blender triangulated the mesh and exported packed positions, normals, vertex colours and indices. One 532-triangle mesh, about 14 KiB, repeats in a single instanced layer with at most 128 clumps and a maximum 28 m reach. A separate cell seed prevents the flowers from consuming the random draws that place rocks.

**At the horizon, bake information the sky shader can relight.** The generator samples ridged noise around a closed circle. At each bearing it projects successively more distant ridges, keeping newly visible heights. A 4096 × 192 WebP stores relief in red, snow in green, distance in blue and coverage in alpha. Treat it as data. Day and sunset can share the same roughly 179 KiB download. Decoded RGBA8 storage alone is about 3 MiB before mipmaps.

When intentionally regenerating these assets, use the reference checkout or the equivalent paths on the current branch. The following commands replace generated outputs. Run only the one you need and inspect its diff.

```sh
blender -b --factory-startup --python-exit-code 1 --python tools/lupine.py
blender -b --factory-startup --python-exit-code 1 --python tools/ranges.py
```

Blender 5.3 produced the reference assets. Playing the committed build does not require Blender.

## Apply the method to a different subject

Suppose the owner asks for more convincing creek banks. First capture a crossing from normal riding height. If the water appears pasted onto the terrain, isolate the shoreline. Look for a hard intersection, missing wet-to-dry transition, or reflected sky that disagrees with the scene. Try a broken band of damp soil based on the existing water boundary. Preserve ford depth and traction. Add a small instanced rock or sedge only if a missing silhouette is still visible from the chase camera. Reject the change if it makes a safe crossing look blocked, flickers while carving, or changes a collider.

## Check the same scene twice

On the reference build, append these queries to the local game URL. Each row in the visual sheet pairs `forestlight=0` with `forestlight=1`. The sheet uses the game canvas without the HTML interface. Normal browser screenshots include that interface.

```text
?play&frames=4&style=default&rider=rootbeer&friends=&q=high&touch=0&z=0&time=day&forestlight=1
?play&frames=4&style=default&rider=rootbeer&friends=&q=high&touch=0&z=496&time=day&forestlight=1
?play&frames=4&style=default&rider=rootbeer&friends=&q=high&touch=0&z=120&time=sunset&forestlight=1
```

Use a fresh test profile for consistent settings. Remove `frames=4` to ride. The switch compares the whole Forest Light pass. To judge a new edit, keep Forest Light enabled in both captures and compare the checkout before and after the edit. If a newer world generator moves a scene, locate the equivalent checkpoint and record it.

For a shader or material change, start with `node tools/testsum.mjs original-shader timeofday styles paper meadowcards`. For a placement change, also check the previously generated transforms and collider data. The original comparison found identical pre-existing placement across 483 sampled cells. Repeat the check for your own work before claiming the same result.
