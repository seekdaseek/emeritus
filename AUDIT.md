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
