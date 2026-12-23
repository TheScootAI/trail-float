#!/bin/bash
# Stop the Blender started by tools/blender_up.sh.
PIDFILE="${TMPDIR:-/tmp}/blender-mcp.pid"
[ -f "$PIDFILE" ] && kill "$(cat "$PIDFILE")" 2>/dev/null
pkill -f "blender.*blender_server.py" 2>/dev/null
rm -f "$PIDFILE"
echo "blender-mcp stopped"
