#!/bin/sh
# Fails loudly (non-zero exit, message on stderr) unless /health is ok. Usage: scripts/healthcheck.sh [base-url]
URL="${1:-https://emeritus.ochinimus.app}"
OUT=$(curl -s --max-time 20 -w '\n%{http_code}' "$URL/health") || { echo "HEALTH FAIL: cannot reach $URL" >&2; exit 2; }
CODE=$(printf '%s' "$OUT" | tail -n1); BODY=$(printf '%s' "$OUT" | sed '$d')
if [ "$CODE" != "200" ]; then echo "HEALTH FAIL: HTTP $CODE from $URL/health: $BODY" >&2; exit 1; fi
echo "health ok: $BODY"
