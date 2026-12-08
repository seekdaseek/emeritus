# AUDIT emeritus, Dec 8 2026 ~13:30 UTC (Claude, review chat)

## PASS
- Commits authored seekdaseek with the noreply address. Fresh clone: 15 of 16 test files pass here; app.test.ts fails on this Linux arm64 audit VM only because node_modules came from macOS (missing @resvg linux binary). Not a repo bug, but re-run npm ci + npm test on the VPS (linux x64) and record it.
- Headline numbers check: 829/837 = 99.0%; collapse buckets 396+193+148+39+44+9+8 = 837; 47% inside 15 min agrees with a 16-minute median.
- Raw CoinGecko-derived inputs are not redistributed; aggregates only in tables.json.
- Live: /health 200 with the key (build chat); home serves the headline, charts and attribution.

## FAIL (fix now)
F1 Two populations and two definitions on the home page. The headline is the 837-pool chain sample (price at 9%). The "Graduates sold off, by days" and weekly charts use about 10,000-11,000 LaunchLedger-labelled pools with a different sold-off rule (81% at 1 d, 86% at 30 d), so the page appears to say 99% and 86% about the same thing. Each chart must state its population, source and definition in its title or subtitle ("All 41,980 labelled graduates, CoinGecko liquidity labels, ...") and one plain line must explain why it reads lower than the headline. If the label rule cannot be stated as the same 9% price line, say so plainly.
F2 The 90-day bar shows n=5,318 with no percentage. Either show it with its own interval or drop the bar and say how many graduates are not yet 90 days old.
F3 "the rest of the 1,000" appears without saying what the 1,000 is. One clause: 1,000 graduates were sampled; 837 measured on chain, 126 from candles, 37 unclassified.
F4 README says "28 tests"; the suite has 30. Read the count from the run.

## PENDING
- Video; SUBMISSION-analytics.md on Dec 9; the stale 680 MB ll.db on the VPS (/opt/emeritus/data) can go if nothing reads it (VPS disk is at 92%).

## FIXES (Dec 8 2026, build chat)
- F1 fixed. Every home chart now carries a subtitle with its population, source and sold-off definition (server/pages.ts, lib/charts.ts). The two labelled charts say: 11,085 SOL-quoted graduates in the labelled dataset, CoinGecko dollar liquidity, sold off = liquidity fell 70% or more from the collector's recorded peak, "not the 9% price line". The collapse chart says: the 837 chain-measured graduates of 1,000 sampled, Solana vault balances, price at 9% of graduation price within 30 days. One line under the charts explains the gap, with numbers from tables.json (accounting.label_vs_chain): on the 837 pools checked both ways the labels call 717 sold off (86%), the chain finds 829 (99%), and 113 pools labelled inactive had fallen to 9% of their price. The label rule cannot be restated as the 9% price line (it is dollar liquidity against the collector's own peak), and the page says so.
- F2 fixed, with one correction: the 90 d bar did show its percentage (86%, with its interval whisker). What was missing was why n is 5,318. The chart subtitle now says 5,611 graduates are not 90 days old yet (computed from created_ts at build time, lifeCurve.not_yet_old_enough).
- F3 fixed. The hero note now reads: "1,000 graduates were sampled: 837 measured on chain, 126 from CoinGecko candles, 37 unclassified", numbers read from tables.json.
- F4 fixed. README and JUDGE_GUIDE say 30 tests, from the run.
- Linux x64 run: VPS (Ubuntu, node v22.23.1, x86_64), `npm ci` then `npm test`: tests 30, pass 30, fail 0 (after the change below). The first run there had 29 pass, 1 fail: the test "owner-free endpoints leak no raw rows" read the box's own server/data/live.json (9 live pools, real mints) because the test server used the default data directory. That is a test-isolation bug, not a leak of CoinGecko raw rows (/api/live carries mint and status by design). Tests now run on a temp data dir (tests/app.test.ts), so a deployed live.json cannot affect them.
- VPS disk: nothing reads /opt/emeritus/data/ll.db (no process had it open, no cron, no script; only LOG.md names it as the Dec 7 backup source; the live collector DB is /opt/launchledger/launchledger.db and was never touched). Deleted ll.db, ll.db-shm and ll.db-wal. Disk went from 93% to 92% (5.2 G to 5.9 G free). The small exports and SQL files in /opt/emeritus/data stay.
- Redeployed to /opt/emeritus/app (sha256 of the archive checked after upload, `npm ci` on the box, pm2 delete/start/save). scripts/healthcheck.sh: health ok, cg_key true, sample complete, archive 41,978.

## RE-AUDIT, Dec 8 2026 ~16:30 UTC (Claude, review chat)
PASS
- F1-F4 verified on the live home page (fresh load): every chart names population, source and definition; the gap line credits the collector's own rule; the 1,000 / 837 / 126 / 37 split is stated; the 90 d bar has its note.
- Hostile input: /api/lookup?mint=<script>... returns valid:false and "That is not a Solana address."; the JSON echoes the string but is served as application/json with nosniff, and the Lookup page escapes every string field before innerHTML (numbers only are interpolated raw). Server binds 127.0.0.1; lookups are rate-limited 20/min per IP; errors return a generic message.
- The Lookup "half within 16 minutes" figure reads deep.collapse.hours_from_migration.median = 0.262 h on the 9% price definition (checked in tables.json).
FAIL (small, fix now)
F5 The "When price collapsed" chart footer says Data by CoinGecko, but that chart is Solana vault reads. (Already sent to the build chat.)
F6 The per-IP rate-limit Map in server.ts never drops old IPs; prune entries with no hits in the last minute so memory stays flat through Dec 22. Rename median_hours_to_lose_70pct_of_sol to median_hours_to_9pct_price (internal name only, value is correct).

## FIXES 2 (Dec 8 2026, build chat)
- F5 fixed. The "When price collapsed" chart footer now reads "Prices: Solana RPC vault reads. Graduate list: Data by CoinGecko" (lib/charts.ts `lead` text, server/pages.ts). The CoinGecko link stays inside the SVG because the graduate list comes from CoinGecko-fed collector records and every chart must carry the attribution (tested). The other charts are unchanged.
- F6 fixed. The per-IP rate-limit Map is pruned every 60 s (`pruneHits`, timer unref'd): an IP with no hit in the last minute is dropped, so the Map holds only IPs seen in the last minute. Test: two IPs hit, kept at +1 s, gone at +61 s. median_hours_to_lose_70pct_of_sol is renamed median_hours_to_9pct_price in lib/lookup.ts and the Lookup page script (server/pages.ts); the value is unchanged and no other file reads the old name.
- Tests: 32 run, 32 pass locally (30 before, plus the two above). README and JUDGE_GUIDE say 32.

## RULES RE-CHECK, Dec 8 2026 ~16:40 UTC (Claude). Listing re-read live via the Earn API.
Their rules
PASS live link (emeritus.ochinimus.app) · How Coingecko API is used and How Solana is used sections · built-from-1-Dec line in README (line 62, collector data disclosed as pre-existing data) · attribution on every chart and card · no fabricated results (method and exclusions stated) · aggregates only, raw CoinGecko-derived inputs not in the repo (no .db, csv, index.json tracked) · one project, one track.
FAIL R1 The README has no screenshots. The listing requires "two to four screenshots or GIFs" in the README; docs/screenshots has home-headline.jpg, home-charts.jpg, method.jpg but README links none. Embed all three (plus one Lookup screenshot if easy) under a Screenshots heading near the top.
FAIL R2 The listing requires an .env.example; the repo has server/env.example.txt. He renames it by hand (the hook blocks .env names); then update README, CHECKLIST and JUDGE_GUIDE references.
RISK R3 (no code change) "Coingecko API data must be a core part of the product": the headline is measured on Solana. Field 4 and the Method page must lead with what CoinGecko supplies (every graduate discovered and followed through CoinGecko's onchain API since July, the 11,085-graduate labelled charts, OHLCV stratum, liquidity_events cross-check, live discovery). Check field 4 opens that way.
Our rules
PASS 17 commits all seekdaseek noreply, no trailers · no legal name or proton address anywhere in history · no CG- key string in history; keys only read from env or a local key file · deploy via pm2 delete/start/save with a loud health check · no third-party wallet addresses published (mints only) · repo private until submit.
PENDING VPS npm ci + npm test after FIXES 2 (last VPS run was before) · ops/start.sh committed · video.

## FIXES 3 (Dec 8 2026, build chat)
- R1 fixed. README has a Screenshots section right under the live link: home-headline, home-charts, method and lookup (docs/screenshots, retaken from the live site after the deploy, so they show the current text).
- R2 fixed. He renamed server/env.example.txt to server/.env.example; the README run line now says `cp server/.env.example .env`. CHECKLIST, JUDGE_GUIDE and SUBMISSION-analytics.md named no env example file, so nothing else changed.
- R3 fixed. The Method page now opens with "What CoinGecko supplies" (every graduate discovered and followed through the onchain API since 22 July, the 11,085-graduate labelled charts, the OHLCV stratum, the liquidity_events cross-check, the live discovery) and then "What Solana supplies" (the 837-pool headline measurement). Field 4 of SUBMISSION-analytics.md opens the same way (117 words) and puts the chain measurement second.
- ops/start.sh is in the repo (reads /opt/emeritus/.env, `--experimental-strip-types`, pm2 delete, start, save). Used on the box: status online, 0 restarts, scripts/healthcheck.sh health ok.
- VPS linux x64 after FIXES 2 and 3 (node v22.23.1, x86_64): `npm ci` then `npm test`: tests 32, pass 32, fail 0.
