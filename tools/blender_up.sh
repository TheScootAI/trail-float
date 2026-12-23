#!/bin/bash
# Start Blender with the MCP for Blender addon's socket server (localhost only), then wait for the port.
#   bash tools/blender_up.sh        # prints "blender-mcp listening on localhost:9876"
#   BLENDER_PORT=9999 bash tools/blender_up.sh
# Blender runs under xvfb (the addon refuses `blender -b`: see tools/blender_server.py).
# Needs: blender, xvfb-run, python3-requests, python3-numpy (apt) and uv (for the addon file). docs/blender.md.
set -e
PORT="${BLENDER_PORT:-9876}"
SCRIPTS="${BLENDER_MCP_SCRIPTS:-${TMPDIR:-/tmp}/blender-mcp-scripts}"
LOG="${TMPDIR:-/tmp}/blender-mcp.log"
PIDFILE="${TMPDIR:-/tmp}/blender-mcp.pid"
HERE="$(cd "$(dirname "$0")" && pwd)"

up() { python3 -c "import socket,sys; s=socket.socket(); s.settimeout(0.3); sys.exit(s.connect_ex(('127.0.0.1',$PORT)))" 2>/dev/null; }
if up; then echo "blender-mcp already listening on localhost:$PORT"; exit 0; fi
for t in blender xvfb-run; do command -v $t >/dev/null || { echo "missing $t (apt-get install -y blender xvfb python3-numpy python3-requests)"; exit 1; }; done

# The addon file ships inside the PyPI package: copy it where Blender finds it as a script-path add-on.
if [ ! -f "$SCRIPTS/addons/blender_mcp_addon.py" ]; then
  command -v uvx >/dev/null || { echo "missing uvx (pip install uv)"; exit 1; }
  PKG="$(uvx --from mcp-for-blender python -c 'import blender_mcp,os;print(os.path.dirname(blender_mcp.__file__))' | tail -1)"
  mkdir -p "$SCRIPTS/addons"
  cp "$PKG/bundled/addon.py" "$SCRIPTS/addons/blender_mcp_addon.py"
fi

: > "$LOG"
BLENDER_USER_SCRIPTS="$SCRIPTS" BLENDER_PORT="$PORT" \
  setsid nohup xvfb-run -a blender --factory-startup --python "$HERE/blender_server.py" >"$LOG" 2>&1 &
echo $! > "$PIDFILE"
for i in $(seq 1 90); do
  if up; then echo "blender-mcp listening on localhost:$PORT (log: $LOG)"; exit 0; fi
  sleep 1
done
echo "Blender did not open port $PORT in 90 s; see $LOG"; tail -20 "$LOG"; exit 1
