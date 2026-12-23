# Run by tools/blender_up.sh inside Blender (under xvfb): enable the MCP for
# Blender addon and start its socket server on localhost. The addon refuses to
# start in `blender -b` (its commands run from a main-thread timer, which a
# background Blender never services), so Blender runs with a virtual display.
import os, sys
import bpy, addon_utils

MOD = "blender_mcp_addon"
PORT = int(os.environ.get("BLENDER_PORT", "9876"))

def start():
    addon_utils.enable(MOD, default_set=False, persistent=False)
    mod = sys.modules.get(MOD)
    if mod is None:
        print("BLENDER_MCP_FAILED addon did not load", flush=True)
        return None
    bpy.context.scene.blendermcp_port = PORT
    server = mod.BlenderMCPServer(host="localhost", port=PORT)  # loopback only
    bpy.types.blendermcp_server = server
    server.start()
    print("BLENDER_MCP_READY %d" % PORT, flush=True)
    return None

# Defer to the first timer tick so the window and scene exist.
bpy.app.timers.register(start, first_interval=1.0)
