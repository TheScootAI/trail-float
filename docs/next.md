# Next up (read this first in a new session)

The owner's standing to-do after the 2026-11-30 work, in the owner's words. Delete an item when it is done.

1. **Try Blender on Rootbeer's face and pads, and redo the HowLau model.** (the owner: "yes try it on Rootbeer's face and pads and redo the Howlau model after we restart"). Why: after the restart the `blender` MCP (`.mcp.json`, `docs/blender.md`) is picked up; start Blender first with `bash tools/blender_up.sh` (it needs `blender xvfb python3-numpy python3-requests` and `uv`; if the container was rebuilt, install them first: lines in `docs/blender.md`). The owner must approve the project `blender` MCP server.
   - **Rootbeer** (`docs/features/rootbeer.md`, `tools/rider_rootbeer.mjs`): what is still off is the face (the base's handlebar moustache is much bigger than the photo's short grey stubble) and the pads (plain rounded caps, not the bulky ones with logos). The photo and the turnaround sheets are NOT in the repo (public repo, the owner's likeness): ask the owner to attach the photo again.
   - **HowLau** (`docs/features/characters.md`, `tools/rider_howlau.mjs`): redo the model; ask the owner what is wrong with it, and for the photo.
   - Budget: the owner allows a little extra for character models ("If there is one thing to up the budget on slightly i would say it is the character models if need be"); keep the rider rig and the `.glb` -> `.glb.wasm` pipeline (`tools/build_riders.mjs`); check from the chase camera, the back, the riding pose and the ragdoll.
   - The cloud has no GPU and the installs vanish with the container; scripted `blender -b` / the `bpy` module also work without the MCP.
