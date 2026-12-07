<!-- MACHINE-WRITTEN by scripts/build-study.ts from data/tables.json. Do not edit by hand. -->

# Results: what happens after a Solana token graduates

Generated 2026-12-07T08:48:00.198Z. Data by CoinGecko (onchain API) and Solana RPC. Graduation records from the LaunchLedger collector, running since 2026-07-22.

**Headline pending:** the chain-checked sample has 47 of 1000 graduates so far. The headline is written only when it is complete.

## 1. Who graduated (exact counts, every labelled PumpSwap pool)

- Labelled PumpSwap pools: 41,980. Proven pump.fun graduates (pool created by the migration authority): 11,348, of which SOL-quoted 11,085.
- Pools whose mint ends in "pump": 12,678; graduates among them: 80.2% (79.5-80.9%). The suffix is not a graduate test.

| group | pools | lp_removed | liquidity_collapsed | inactive | active |
|---|---|---|---|---|---|
| graduates (SOL) | 11,085 | 114 | 9,558 | 1,367 | 46 |
| "pump" suffix, not graduates | 2,510 | 2,281 | 13 | 216 | 0 |
| other, not graduates | 28,122 | 22,175 | 164 | 5,783 | 0 |

Counts are 30-day dataset labels (see LABELS.md). The names `lp_removed` and `liquidity_collapsed` describe a fall in dollar value, not who caused it.

## 2. Chain-checked sample

47 of 1,000 randomly drawn SOL-quoted graduates, each classified from Solana reserves at the 30-day label's date.

| class | share (95% interval) |
|---|---|
| dumped | 68.1% (53.8-79.6%) |
| withdrawn | 0.0% (0.0-7.6%) |
| still_live | 0.0% (0.0-7.6%) |
| undetermined | 31.9% (20.4-46.2%) |

## 3. Time to collapse

Collapse: quote (SOL) reserve at or below 30% of its value in the migration transaction. Hours from the migration transaction to the first transaction at or below that line (located to within 5 minutes by scan and bisection).

- Crossed the line: 80.9% (67.5-89.6%). Among those (n=38): 25th percentile 6 min, **median 19 min**, 75th 1.2 h, 90th 2.3 h.
- Within 1 hour: 57.4% (43.3-70.5%); within 24 hours: 80.9% (67.5-89.6%); within 7 days: 80.9% (67.5-89.6%) (shares of the whole sample).
- The crossing transaction was a sell 89.5% (75.9-95.8%), a liquidity withdrawal 0.0% (0.0-9.2%), a buy 7.9% (2.7-20.8%), other 2.6% (0.5-13.5%).

## 4. Life table by venue (dataset labels)

Graduation is chain-proven only for PumpSwap. Other venues use the dataset labels as they are, so read them as upper bounds on how much was sold off.

| venue | 1d sold off | 7d | 30d | 90d |
|---|---|---|---|---|
| PumpSwap graduates (proven) | 81% (81-82%) | 87% (86-87%) | 87% (87-88%) | 86% (85-87%) |
| meteora-damm-v2 (unverified) | 77% (76-77%) | 77% (77-78%) | 76% (76-77%) | 82% (81-82%) |
| meteora-dbc (unverified) | 75% (74-76%) | 48% (47-49%) | 45% (44-46%) | 53% (52-54%) |
| raydium (unverified) | 43% (40-47%) | 56% (52-60%) | 66% (62-69%) | 68% (60-74%) |
| raydium-clmm (unverified) | 10% (8-13%) | 14% (11-16%) | 16% (13-19%) | 9% (6-12%) |

## 5. Survivors

Graduates still active at 30 days: 46. Median liquidity at graduation $12,424 against $18,759 for the rest. Authority data exists for only 1 survivors (collector enrichment began Oct 31), too few to claim a pattern.

## 6. Before and after pump.fun BOOST (Jul 29 2026)

Both sides have enough graduates to compare.

## 7. Control: the curve-only view

Counts only bonding-curve trades: every graduate reached the end of the curve, so by definition 100% of these tokens look successful.

Chain view after graduation: 57.4% (43.3-70.5%) had lost 70% of their SOL within 1 hour, 80.9% (67.5-89.6%) within 24 hours.

## 8. The numbers that make this look bad

- Undetermined: 31.9% (20.4-46.2%) of the chain-checked sample could not be classified (public RPC gaps, pools too busy to read back, mid-range reserves).
- The dataset's own peak liquidity is 1.61x the chain's graduation liquidity at the median (n=104); 39% (31-49%) are above 2x. This is why headline numbers use chain reserves.
- CoinGecko's pool liquidity today is 11.0x two times the pool's SOL side at the median (n=50). CoinGecko reserve_in_usd values both sides of the pool at its token price; the chain figure is 2 x the SOL side. A pool sold into holds mostly worthless token, so the gap is the token side.
