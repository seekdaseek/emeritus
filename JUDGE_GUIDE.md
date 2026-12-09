# Judge guide: check every headline number in five minutes

No number on the site is typed by hand. Each comes from `server/data/tables.json` (aggregates, committed), written by `node scripts/build-study.ts`. Open it with `jq` or any viewer. The first column is what the site says.

| site says | tables.json path | how to check it yourself |
|---|---|---|
| Headline: "Of 837 pump.fun graduates from 22 July to 6 November 2026 we checked on chain, 829 fell to 9% of their graduation price within 30 days, half of them within 16 minutes of graduating. Liquidity was pulled from only 3, and never at graduation. (Data provided by CoinGecko (onchain API) and Solana RPC.)" | `headline.count`, `headline.of`, `headline.sentence` | Equals `deep.classes.dumped.k` of `deep.n`. The date range and the 30-day horizon are in `window`. `lib/study.ts` function `headline` builds the sentence. Empty until `sample.complete` is true. |
| "Sold into, not pulled" | `accounting.pulls` | Pools with a liquidity removal after graduation (3 of 1,000, the same 3 on chain and on CoinGecko liquidity_events). Open any removal transaction on a block explorer (see below). |
| Median hours until price fell to 9% of graduation price | `deep.collapse.hours_from_migration.median` | Pick any pool, open its migration transaction and the crossing transaction on Solscan. The difference in block time is the figure for that pool (within 5 minutes). |
| Graduates are proven, not guessed | `population.graduates.n`, `population.share_of_suffix_pools_that_are_graduates` | In a pool account the `creator` field (bytes 11-43) equals PDA("pool-authority", mint) under program 6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P. `tests/chain.test.ts` reproduces it for a real pool. |
| Life curve (1/7/30/90 days) | `life_curve[]` | Counts of 30-day labels for graduates: `population.graduates.by_label30`. Label rules: `docs/LABELS.md`. |
| Weekly cards | `weekly[]` | `decided7` and `sold_off7` for the week on the card. |
| Undetermined share | `bad_numbers.undetermined_share_deep_sample` | Shown on the Method page; `deep.classes.undetermined`. |
| Collector peak vs chain | `bad_numbers.dataset_peak_vs_chain_graduation.median` | `scripts/summarize-audit.mjs` on the 200-pool audit prints it. |
| How dollar liquidity reads on a sold-into pool | `bad_numbers.liquidity_reading` | `scripts/decompose-cg.mjs 3` prints SOL side, token side and sum for three pools. |

## Verify a single pool on Solana (two minutes)

1. Take any mint, paste it into /lookup. It shows the pool address and whether it is a graduate.
2. Open the pool on Solscan. The first transaction on its LP mint is a pump.fun `MigrateV2` that creates the pool; the reserves in it are the baseline.
3. The LP mint has no `Withdraw` for a graduate, and its supply is 0: burned.
4. In the pool's transaction list, the first transaction after which the price (SOL vault balance divided by token vault balance) is at or below 9% of its value in the migration transaction is the crossing. Its instruction is `Sell` for almost every graduate.

## Run the tests

```
npm install && npm test
```

30 tests, no network: study numbers on a fixture with hand-counted answers, the graduate test on a real pool, a recorded withdraw transaction and a recorded sell transaction, lookup parsing, the live tracker, attribution on every chart and page, and that the public endpoints leak no pool or mint addresses.

## What is not claimed

Venues other than PumpSwap use the collector's labels and are marked unverified. Authority and holder data exist only for pools enriched since 31 Oct 2026, so no survivor pattern is claimed. The before/after BOOST comparison is stated as not comparable when the pre-Jul-29 side is small.
