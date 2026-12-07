# For the CoinGecko field of SUBMISSION-analytics.md (file not created yet, written Dec 10)

Add this to the answer on what role the CoinGecko API plays:

> Liquidity removals after migration were counted two ways: from the chain (Withdraw transactions on each pool's LP mint) and from CoinGecko's liquidity_events endpoint. Across the 1,000 graduates sampled the two agree. The same 3 pools have a removal dated before their label date, with the same transaction hashes and the same amounts (the largest removal per pool was 6%, 11% and 25% of the SOL side at migration). CoinGecko lists one more removal, in a fourth pool, dated after that pool's label date; the chain count looks only at removals before the label date, so it does not include it. Measured Dec 7 2026. CoinGecko's liquidity_events endpoint was therefore validated against chain data on this sample, and the study uses it as the second source for post-migration liquidity pulls.

Other CoinGecko uses to name in that field (numbers to be refreshed from the final run before Dec 15): collector history from the onchain pool endpoints; pool OHLCV (minute and hourly candles) as the price-based source for pools the chain path cannot cover; the cross-check against 50 graduates today; liquidity_events as above.
