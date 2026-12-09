<!-- MACHINE-WRITTEN by scripts/build-study.ts from data/tables.json. Do not edit by hand. -->

# Results: what happens after a Solana token graduates

Generated 2026-12-08T13:26:11.462Z. Data provided by CoinGecko (onchain API) and Solana RPC. Graduation records from the LaunchLedger collector, running since 2026-07-22.

**Of 837 pump.fun graduates from 22 July to 6 November 2026 we checked on chain, 829 fell to 9% of their graduation price within 30 days, half of them within 16 minutes of graduating. Liquidity was pulled from only 3, and never at graduation.** (Data provided by CoinGecko (onchain API) and Solana RPC.)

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

1,000 randomly drawn SOL-quoted graduates; 837 measured from Solana vault balances at the 30-day label's date (the chain path, which carries the headline). 126 measured from CoinGecko candles are a separate price-based stratum (116 dumped, a lower bound); 37 could not be classified.

Shares of the chain-measured pools only; pools that could not be classified are counted in the paragraph above, not in these rates.

| class | share (95% interval) |
|---|---|
| dumped | 99.0% (98.1-99.5%) |
| still_live | 1.0% (0.5-1.9%) |

## 3. Time to collapse

Dumped: price (SOL per token) at or below 9% of its value in the migration transaction (the point where the SOL reserve is at 30% at constant k). Hours from the migration transaction to the first transaction at or below that line. Quartiles use the 816 crossings located to within 5 minutes (306 with a recorded bracket, 523 measured before it was recorded and counted narrow after a 60-pool re-measure: 1 over 5 minutes, median shift 0 s). 13 wider ones still count as dumped.

- Crossed the line: 99.0% (98.1-99.5%). Among those (n=816): 25th percentile 7 min, **median 16 min**, 75th 1.2 h, 90th 5.8 h.
- Within 1 hour: 70.4% (67.2-73.4%); within 24 hours: 92.7% (90.7-94.3%); within 7 days: 98.0% (96.8-98.7%) (shares of the whole sample).
- The crossing transaction was a sell 87.2% (84.8-89.3%), a liquidity withdrawal 0.1% (0.0-0.7%), a buy 8.1% (6.4-10.1%), other 4.6% (3.4-6.2%).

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

Chain view after graduation: 70.4% (67.2-73.4%) had fallen to 9% of their graduation price within 1 hour, 92.7% (90.7-94.3%) within 24 hours.

## 8. The numbers that make this look bad

- Not in the headline: 163 of 1,000 sampled graduates (37 unclassified: pools too busy to read back, no migration baseline, ended between 9% and 25% of price; 126 in the candle-based stratum).
- The dataset's own peak liquidity is 1.61x the chain's graduation liquidity at the median (n=104); 39% (31-49%) are above 2x. This is why headline numbers use chain reserves.

## 9. Reading dollar liquidity

On a pool being sold into, dollar liquidity counts the token side at its last trade price, so exit depth is better read from the SOL side, which is what this study measures.

| pool | SOL side (USD) | token side (USD) | sum (USD) | reported liquidity (USD) |
|---|---|---|---|---|
| Pool A | 174 | 1,714 | 1,888 | 1,841 |
| Pool B | 136 | 1,523 | 1,660 | 1,487 |
| Pool C | 17 | 1,773 | 1,790 | 1,721 |
