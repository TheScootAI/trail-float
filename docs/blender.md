# Blender and its MCP (for authoring and inspecting models)

Blender is for making or inspecting 3D assets (the rider characters are `.glb` files restyled by
`tools/rider_*.mjs`; the props are scanned meshes). The game itself never needs it.

## What is installed (cloud container; none of it is in the repo or survives a new session)

- Blender 4.0.2, `/usr/bin/blender` (apt: `blender xvfb python3-numpy python3-requests`; numpy is needed by the
  glTF exporter, requests by the MCP addon).
- `bpy` 5.3.0 as a Python module in `/opt/blender-env/venv` (Blender as a library, no addon, no UI; glTF export works).
- `uv` / `uvx` (`/root/.local/bin`), which runs the MCP server from PyPI (`mcp-for-blender` 2.4.0).
- Network: PyPI and apt work; github.com and download.blender.org are blocked, which is why Blender comes from apt.
- To persist it, put in the cloud environment's setup script:
  `apt-get install -y blender xvfb python3-numpy python3-requests` and `pip install uv`
  (the MCP server and the addon file are fetched from PyPI by `uvx` on first use).

## The MCP

Package `mcp-for-blender` (formerly `blender-mcp`, github.com/ahujasid/mcp-for-blender; `uvx blender-mcp` still
works). Two halves: an addon runs a socket server inside Blender (localhost:9876), and `uvx mcp-for-blender`
speaks MCP over stdio and forwards to it. The repo's `.mcp.json` registers it as `blender` (a new session
picks it up; approve the project server when asked). Without `uvx` the server just fails to start; nothing else breaks.
`.mcp.json` sets `DISABLE_TELEMETRY=true`.

Start and stop Blender first (the MCP tools fail with "could not connect" while it is down):

    bash tools/blender_up.sh      # waits for the port; BLENDER_PORT=9999 to change it
    bash tools/blender_down.sh

The addon refuses `blender -b` (its commands run from a timer on Blender's main thread, which a background
Blender never services), so `blender_up.sh` runs the normal Blender under `xvfb-run` with
`tools/blender_server.py`, which enables the addon and binds loopback only. The addon file is copied from the
PyPI package into `$TMPDIR/blender-mcp-scripts/addons/` on first start. Log: `/tmp/blender-mcp.log`.

Tools the server lists (12): `get_addon_status`, `disable_telemetry`, `get_scene_info`, `execute_blender_code`,
`record_trajectory_feedback`, `look` (screenshot / quick render), `generate_3d`, `generate_gaussian_world`,
`generate_image`, `generate_video`, `search_assets`, `import_asset`. The last six need outside services and keys
(Poly Haven, Sketchfab, fal and so on) and were not tried.

Tested over stdio with the python `mcp` client (2026-11-30): `get_addon_status` (up to date, protocol 17),
`get_scene_info`, `execute_blender_code` (added a cube; exported a 4.8 KB `.glb` with
`bpy.ops.export_scene.gltf`), `look` (returned an EEVEE image in 7 s on software GL). Draco is not available
in Blender 4.0.2's glTF exporter here (it logs an error and exports uncompressed).

## Without the MCP

Scripting works on its own and needs no server: `blender -b --python script.py`, or
`/opt/blender-env/venv/bin/python` with `import bpy`.

## Ideas for the riders

A rider is a `.glb`: import it in Blender (`bpy.ops.import_scene.gltf`) to inspect meshes, bones, materials and the
triangle count, or to author a new look, then export `.glb`. The look of a shipped rider stays defined by its
`tools/rider_<name>.mjs` step (CLAUDE.md), so author in Blender, then reproduce it in the step or feed the result
to `tools/build_riders.mjs`. The claude.ai artifact host cannot serve `.glb`: rider files ship as `.glb.wasm`.

## Security

`execute_blender_code` runs arbitrary Python in Blender, as the user running it. Keep the port on
localhost (the addon refuses a non-loopback bind unless its preferences allow it; `blender_server.py` never does)
and never forward or expose it.
