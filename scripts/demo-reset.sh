#!/usr/bin/env bash
# Stop a local demo server on PORT (default 3100), reseed, and start it again.
set -e
PORT="${PORT:-3100}"
fuser -k "$PORT/tcp" 2>/dev/null || true
sleep 1
DATA_BACKEND=pglite npm run seed --silent
DEMO_MODE=true DATA_BACKEND=pglite nohup npx next start -p "$PORT" > .mise/server.log 2>&1 &
for i in $(seq 1 60); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/week")" = "200" ] && exit 0
  sleep 2
done
echo "server did not start" >&2; exit 1
