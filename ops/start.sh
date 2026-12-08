#!/bin/sh
# Start emeritus under PM2 on the box. Reads /opt/emeritus/.env (PM2 freezes the environment at first start, so always delete + start).
# Usage on the VPS:  sh /opt/emeritus/app/ops/start.sh
set -e
ENV_FILE=${ENV_FILE:-/opt/emeritus/.env}
APP_DIR=${APP_DIR:-/opt/emeritus/app}
[ -r "$ENV_FILE" ] || { echo "start.sh: cannot read $ENV_FILE" >&2; exit 1; }
cd "$APP_DIR"
set -a; . "$ENV_FILE"; set +a
pm2 delete emeritus >/dev/null 2>&1 || true
pm2 start server/server.ts --name emeritus --interpreter node --node-args="--experimental-strip-types"
pm2 save
