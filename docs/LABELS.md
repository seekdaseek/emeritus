# How LaunchLedger labels a pool, in plain words

Source: `/opt/launchledger/lib/label.mjs`, thresholds in `lib/env.mjs`, rules restated in the collector README. This page was written from that code on Dec 7 2026. Nothing here is a claim about intent. A label only says what a pool's measured dollar liquidity and volume did.

## What gets measured, and when

- A pool enters the dataset when CoinGecko's onchain new-pools feed first lists it (`discovered_ts`).
- It is followed only if it crossed a traction line at discovery or within 48 hours: at least $5,000 liquidity and at least $1,000 24h volume. Pools that never crossed it carry no outcome label at all.
- The first reading is frozen (`t0_*` columns, never updated).
- Follow-up readings are taken in a window around day 1, 7, 30 and 90 (6 hours of tolerance). A pool normally has **three or four readings in total**, one per horizon. There is no hourly series.
- Every reading is `liquidity_usd` and `volume24h_usd` as reported by CoinGecko's onchain API for that pool. The collector never looks at the chain itself, except for token authorities at t0.

## The label rule (applied per horizon, in this order)

Let `peak` be the highest `liquidity_usd` seen from t0 up to the horizon (t0 value included), and `now` the reading nearest the horizon.

| order | label | rule |
|---|---|---|
| 0 | `unknown` | no reading in the last 6 hours before the horizon |
| 1 | `unresolvable` | the source answered but no longer lists the pool |
| 2 | `lp_removed` | liquidity fell 90% or more from `peak` AND is now under $1,000 |
| 3 | `liquidity_collapsed` | liquidity fell 70% or more from `peak` (still above $1,000) |
| 4 | `inactive` | not collapsed, and 24h volume under $100 |
| 5 | `active` | kept at least 50% of `peak` AND 24h volume at least $1,000 |
| 6 | `unknown` | none of the above matched (for example kept 60% and traded $500) |

Only readings up to the horizon are used (no look-ahead, tested).

## What the names really mean

- **`lp_removed` means liquidity measured in dollars fell 90%+ to under $1,000.** The name says the LP was taken out. The rule cannot tell that apart from a price crash on a pool whose LP nobody can take out. This is what the audit measures.
- **`liquidity_collapsed` is the same measurement with a looser line** (70% to 90%, or 90%+ but still over $1,000).
- **`inactive` means it traded under $100 in the last 24 hours while keeping its liquidity.** A dead token with a drained value of $900 on a 30% drop is `inactive`.
- **`active` means kept half its peak value and traded $1,000 in a day.** It says nothing about price.
- Dollar liquidity is the pool's reserves times CoinGecko's prices. It falls when LP is withdrawn, and also when the token's price falls (people selling the token into the pool pull the quote asset out of the pool, so the value on both sides shrinks).

## Known limits that matter for publication

1. Readings are about one per horizon, so "hours until collapse" cannot be computed from the checks table. Only chain transaction times can give it.
2. The peak is the maximum of at most four readings, so a pool that pumped and dumped between readings has a peak the collector never saw.
3. Selection: only pools over the $5,000 / $1,000 line are followed. "Graduates" in this study are those that were listed by CoinGecko and crossed that line.
4. `lp_removed` and `liquidity_collapsed` are measured on dollar liquidity, which counts the token side at its last trade price. Our own peak figure ran at a median 1.65 times the SOL-side value at graduation (see the audit), so headline numbers here use SOL reserves read from the chain.
