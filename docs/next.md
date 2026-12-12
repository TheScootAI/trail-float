# Next up (read this first in a new session)

The owner's standing to-do after the 2026-11-30 work, in the owner's words. Delete an item when it is done.

1. **Look at the Blender-made riders and say what is still off** (the owner: "yes try it on Rootbeer's face and pads and redo the Howlau model after we restart"; "Do rootbeer first"). Both are done (2026-11-30) and the owner has not seen them yet: Rootbeer (moustache mesh removed, a short grey-white beard painted, knee pads and elbow guards modelled in Blender: `docs/features/rootbeer.md`, "The pads") and HowLau (a quarter-zip shell, helmet, guards, watch: `docs/features/characters.md`).
   - Left on Rootbeer if the owner asks: square-framed sunglasses instead of the wrap-around band, real logos on the pads and helmet stickers, a tanned skin tone, a face shaped like his (the base's is kept). Left on HowLau: a likeness face, the real crest and helmet emblem, the open-zip V collar, pad logos.
   - The owner's photos are NOT in the repo (public repo, likenesses): ask the owner to attach them again for any redo.
   - Blender: start it with `bash tools/blender_up.sh` (it needs `blender xvfb python3-numpy python3-requests` and `uv`; if the container was rebuilt, install them first: lines in `docs/blender.md`, with what bit the first time). Scripted `blender -b` also works without the MCP.
   - Budget: the owner allows a little extra for character models ("If there is one thing to up the budget on slightly i would say it is the character models if need be"); keep the rider rig and the `.glb` -> `.glb.wasm` pipeline (`tools/build_riders.mjs`); check from the chase camera, the back, the riding pose and the ragdoll.
   - The cloud has no GPU and the installs vanish with the container.

## Look at later (owner, 2026-12-12: "Just keep in mind to look at later for now")

- **Forest upgrade idea: TreeGen Studio / `ProcThreeTree`** (https://github.com/SamG-Coder/ProcThreeTree, editor https://samg-coder.github.io/ProcThreeTree/, MIT per the author's thread https://twitter-thread.com/t/2131571758138605893 by @SamGCoder). Procedural plants for Three.js: 561 presets in the README (the thread says 131 species), regional/biome tags, Mobile / Game / Balanced / Close-up detail levels, two-triangle impostors for distant trees, exported GLBs, trunk collision capsules, optional wind rigs. Only the README was read; nothing was run or measured.
  - Possible plan: use it offline as a baking tool (like `tools/bake_valley_cards.mjs`), not a runtime dependency: bake 6 to 10 species at the Mobile / Game LODs plus impostors, compare triangles, draw calls and look against the current trees on the phone preset, behind a switch, replace nothing until the owner has seen it.
  - Watch: it may only suit the Original style; the iPad memory budget; our collider layout is pinned by tests (keep our own colliders); do it after the pop-in work (`popfar`) since both touch the forest code.
