---
name: trail-float-art
description: Improve or critique Trail Float’s Original graphics using the approved Forest Light build as a visual reference. Use for Three.js lighting, terrain, vegetation, Blender assets, rider shading, horizon detail and gameplay-camera reviews.
---

# Trail Float art direction

Use the right column of [the comparison sheet](assets/Forest-Light.jpg) as the quality target. The owner liked [Forest Light at c0712c4](https://github.com/TheScootAI/trail-float/commit/c0712c466baddfae5efbda183ca62f7677737f04). Start with the current checkout. It may already have some of these changes. Keep later improvements intact.

**The rider should see the next turn before noticing the scenery.** At phone size, the trail must lead the eye from the wheel to the bend, even through a patch of sun. Give nearby things physical weight, let distant forms lose contrast, and reserve sharp details for places the rider passes close to.

## Start with an image

1. Read the request and the relevant project instructions. For a critique, give a critique. For an implementation, follow the requested branch and delivery scope. These instructions grant no permission to merge, publish, or change the live game.
2. Look at the current chase view in the requested location. Compare it to the closest reference row. If you lack a working renderer, use supplied captures and identify what remains unverified.
3. Identify the most visible defect and name an observable test for fixing it. Example — “The pale stones and white petals merge into one bright band. I should see separate flower heads without losing the sunlit stones.”
4. Change the smallest relevant part of the scene. Review it from the same camera, then in a different biome or time of day. Keep a change when you can point to the improvement and describe its cost.

## Choose the right tool

| What you see | What to try first | What would make you undo it |
|---|---|---|
| A grey trail disappears in shade | Separate warm, dry dirt from a cool, irregular verge. Smooth the worn centre slightly. | A ruler-straight stripe or a false rut that suggests a physical obstacle |
| The rider becomes a dark cutout | Let sky light catch upper-facing shoulders and the helmet. Keep the jacket black. | A glowing outline or a washed-out face |
| Plants float or form a repeating fence | Darken leaf bases, vary clump spacing and preserve gaps. Check the pivot against the terrain. | Plants over the riding line, sudden growth or a change to collision positions |
| The skyline looks flat | Separate near ridges, distant relief and haze. Bake distant detail if its silhouette scarcely changes with movement. | Scenery competes with the bend, a visible seam, or mountains blocking the sunset |
| Bright details lose texture | Reduce the offending material’s contribution before changing global exposure. | A dull scene elsewhere or crushed shade |
| A new effect looks good only at rest | Check several frames while moving. Simplify tiny patterns, distance transitions or depth sampling. | Flicker, crawling edges, a performance regression or distracting motion |

For actual values, the Blender process and a worked example, read [the implementation notes](references/technique.md). For the exact code behind one decision, search [the source changes](references/source.diff.txt) for the relevant symbol. That file is a study copy and omits the generated assets.

## Protect the game

- Default to **Original only**. At the reference commit the style ID is `default`. Check the current registry in `src/styles.js`. Gate lighting, shader text, asset requests and optional render targets. Keep shared time presets intact.
- Preserve physics, track dimensions, controls, cameras, spawn positions, saved settings and the other art styles unless the user changes the scope. Give decorative placement a separate seeded random stream.
- Use Blender where the shape, surface or parallax matters. Keep the generator and game-ready output together. Reuse the existing renderer’s wind, distance fade and instancing. An optional asset failure should leave a playable scene.
- Treat the phone view as a design constraint. Check what each effect costs in draw calls, pixels shaded, depth resolves, texture memory and download size. A desktop screenshot cannot establish phone frame rate.

## Prove the result

Capture the same views **before editing** and **after editing**. Use the existing playtest workflow and [the capture list](references/views.json) from the project root. The list uses a solo rider, plus a phone-sized moving view. Add the actual requested subject if it is elsewhere. Choose a scratch directory outside version control.

```sh
shots=$(mktemp -d)
views=.claude/skills/trail-float-art/references/views.json
node tools/shotset.cjs "$views" --out "$shots/before"
# Make the intended graphics change, then repeat with the same settings.
node tools/shotset.cjs "$views" --out "$shots/after"
node tools/imgdiff.mjs "$shots/before" "$shots/after" --out "$shots/difference"
```

The capture helper needs Playwright with Chromium. If unavailable, use local Chrome with the matching URLs in the notes. Open the images and read the console. Check for loading overlays, shader errors, missing props and stale builds. Pixel differences show where something changed. Judge whether it helped by looking at the frames.

Run `npm run build` and the relevant tests (`node tools/testsum.mjs <pattern>`; the full suite only when the owner asks). Compare failures to the starting commit on the same machine. Review intentional shader changes before refreshing a shader fingerprint. Leave unrelated gameplay expectations alone.

Show the strongest matched comparison, the hardest case you tested, and any remaining visual or performance uncertainty. Include the branch or local preview when requested. If you only reviewed screenshots, say so.

## This repo's flag pattern (Trail Float additions)

- Codex's reference build used `FOREST_LIGHT`; that name is reference only. In this repo the same work lives in **Clear Light**: the flag `CLEAR_LIGHT` (defined in `src/styles.js`, read by `src/world/env.js`, `terrain.js` and others), with Codex's lupines and baked horizon now part of it (`docs/features/clear-light.md`).
- Gate every new look line behind `CLEAR_LIGHT` (shader text as `CLEAR_LIGHT ? ... : ''`).
- A/B procedure: shoot the same views with `?clearlight=0` (the off switch: the old look) and with the default, using the `shotset.cjs` recipe above, and compare with `tools/imgdiff.mjs`. Look at both.
- The Original shader hash test must pass: `node tools/testsum.mjs original-shader` (`tests/original-shader.test.mjs`). Other art styles must not change; only the default style matters now.
