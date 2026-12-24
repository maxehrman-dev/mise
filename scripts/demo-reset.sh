#!/usr/bin/env bash
# Restart the local demo server on PORT (default 3100) from a clean sandbox.
# Run `DEMO_MODE=true DATA_BACKEND=pglite npm run build` first: the build writes the
# sandbox snapshot, and every start copies from it, so nothing needs reseeding.
set -e
PORT="${PORT:-3100}"
[ -f data/sandbox.tar.gz ] || { echo "No snapshot. Run: DEMO_MODE=true DATA_BACKEND=pglite npm run build" >&2; exit 1; }
fuser -k "$PORT/tcp" 2>/dev/null || true
sleep 1
mkdir -p .mise
DEMO_MODE=true DATA_BACKEND=pglite nohup npx next start -p "$PORT" > .mise/server.log 2>&1 &
for i in $(seq 1 30); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/week")" = "200" ] && exit 0
  sleep 1
done
echo "server did not start" >&2; exit 1
