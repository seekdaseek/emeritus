# emeritus LOG
- 2026-12-07 Step 1 started. Read BRIEF v2, TRACKER, RESEARCH-analytics/common, LaunchLedger label.mjs/db.mjs/env.mjs.
- Backup: sqlite3 .backup of /opt/launchledger/launchledger.db to /opt/emeritus/data/ll.db on the VPS (live collector untouched).
- Re-verified counts (see docs/AUDIT-LABELS.md): pump-suffix PumpSwap 30d decided 12,755 (brief said 12,678); non-pump 29,225 decided.
- Sample: scripts/sample.sql (40 per label, fixed hash order). Audit: scripts/audit-labels.mjs (api.mainnet-beta.solana.com; publicnode refuses indexed calls). First design compared against today's reserves, wrong for 30-day labels, discarded; rewritten to read reserves at the label's own timestamp.
- Wrote docs/LABELS.md, docs/AUDIT-LABELS.md. STOP for review.
