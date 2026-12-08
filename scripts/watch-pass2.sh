#!/bin/sh
# Watchdog for chain pass 2: if no pool has been saved for 15 minutes (data/deep/chain2.json not modified), kill the
# worker by the pid it wrote and start it again (resumable: finished pools are skipped). Stops when the log says "done".
cd /Volumes/D/longtail/emeritus || exit 1
LIMIT=900
start() { nohup caffeinate -i node scripts/audit-deep2.mjs --workers 3 --txgap 850 >> data/deep/chain2.log 2>&1 & sleep 3; echo "$(date -u +%FT%TZ) watchdog: started pass 2" >> data/deep/watch.log; }
while :; do
  if tail -1 data/deep/chain2.log | grep -q '^done'; then echo "$(date -u +%FT%TZ) watchdog: pass 2 done" >> data/deep/watch.log; exit 0; fi
  PID=$(cat data/deep/chain2.pid 2>/dev/null)
  if [ -z "$PID" ] || ! ps -p "$PID" -o command= 2>/dev/null | grep -q 'audit-deep2.mjs'; then start
  else
    AGE=$(( $(date +%s) - $(stat -f %m data/deep/chain2.json) ))
    if [ "$AGE" -gt "$LIMIT" ]; then
      echo "$(date -u +%FT%TZ) watchdog: no pool saved for ${AGE}s, restarting pid $PID" >> data/deep/watch.log
      kill "$PID" 2>/dev/null; sleep 5; kill -9 "$PID" 2>/dev/null; rm -f data/deep/chain2.pid; touch data/deep/chain2.json; start
    fi
  fi
  sleep 60
done
