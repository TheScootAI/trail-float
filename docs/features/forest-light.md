# Forest Light and the `trail-float-art` skill

**Status (2026-12-14): the skill is installed; the Forest Light code is NOT in this checkout.** Codex made an Original-only lighting and detail pass ("Forest Light") on branch `codex/original-forest-light` (commit `c0712c4`, parent `31dda9d`, in the `trail-float` repository) and handed it over in a Gist (https://gist.github.com/TheScootAI/ed3cd290eee82ec0419d5c4b3c0a2840). The owner asked for the skill to be installed so graphics work can use the technique: `.claude/skills/trail-float-art/` (`SKILL.md`, `assets/Forest-Light.jpg` the before / after sheet, `references/technique.md`, `references/views.json` the capture list, `references/source.diff.txt` a study copy of the diff). The ZIP's SHA-256 was checked against the Gist's (`3501ac15...7521`) and its files match the Gist's individual files.

Nothing else was applied: the pass was not merged, no game code changed, and nothing was pushed to the game because of it. The owner's decision stays: Original only for now, the other art styles locked (`decisions.md`).

## What the pass did (from the Gist; values belong to that build)

- Daylight (`timeofday.js`): warmer, stronger sun (RGB [1, 0.81, 0.55], 5.8 against 4.2), less hemisphere fill (1.68 against 1.9).
- Ground (`terrain.js` `packedDirt`): warm worn dirt, cooler irregular verge, normals eased up to 32% along the worn centre, a board-direction contact patch.
- Rider (`skin.js` `riderSky`): a soft sky-blue lift on upward-facing normals, textures and roughness kept.
- Plants (`groundcover.js`): flower cards at 0.59 of their colour (no bloom smudges); a Blender-made instanced lupine (532 triangles, at most 128 clumps, 28 m reach, its own seeded stream so rock placement is unchanged).
- Distance (`env.js`): a baked 4096 x 192 mountain strip (`ranges.webp`, about 179 KiB), sampled by bearing and elevation in the sky shader.
- Contact shading (`post.js`): depth-pair ambient occlusion, 10 to 24 m, desktop High and Ultra only.
- All of it behind `FOREST_LIGHT` (`styles.js`: Original only, `?forestlight=0` for the old look) so the other styles' shaders and the Original shader fingerprint stay as they were.

## Using it here

- The skill's `views.json` captures pass `forestlight=1`. This checkout has no such switch, so the parameter is ignored: the captures show the CURRENT look. Use them as the before / after pair for any edit (`tools/shotset.cjs`, `tools/imgdiff.mjs`).
- Its example URLs (`z=0`, `496`, `120`) were for the reference world; check they still land on the same scenes after the world changes.
- Phone size is a design constraint (844 x 390); no GPU here, so frame rate is never verified.
- To take the pass itself: merge or port the commit deliberately (the Gist calls the diff a worked example, not a patch), keep Original's shader gating, and have the owner look at it first. Ask; the handoff gives no permission to merge, push or deploy.
