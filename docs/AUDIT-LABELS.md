# Label truth audit (Step 1), Dec 7 2026

Machine inputs: `scripts/sample.sql`, `scripts/audit-labels.mjs`, `scripts/summarize-audit.mjs`, `data/audit/results.json` (one record per pool, with the transaction signatures used). Definitions of the labels: `docs/LABELS.md`.

## Method

200 pools from a copy of LaunchLedger (`.backup` of the live DB, collector untouched), picked by a fixed hash of the pool id, 40 each from: PumpSwap pools with a base mint ending in "pump" labelled at 30 days `lp_removed`, `liquidity_collapsed`, `inactive`, `active`; and 40 `lp_removed` PumpSwap pools whose mint does not end in "pump". For each pool, from Solana RPC (api.mainnet-beta, finalized history):

1. **Graduate?** The pool's LP mint has a first transaction. Graduate = that transaction contains a pump.fun `Migrate` instruction.
2. **LP fate.** Every transaction on the LP mint (first 15 after creation): is there a PumpSwap `Withdraw`, dated before the label's own timestamp, and how much of the quote vault did it remove? Was the LP burned inside the creation transaction?
3. **Reserves at the label's horizon.** Quote (SOL) and base vault balances after the last successful pool transaction at or before the timestamp of the label's last reading (not today's balances), against the balances in the creation transaction.
4. **Class.** `withdrawn`: a withdraw removed 50% or more of the quote side. `dumped`: no such withdraw, quote vault at 30% or less of its at-graduation size and base vault at least as large as at graduation (the pool absorbed the token). `still live`: quote vault at 50% or more. Everything else, and every failed call: `undetermined`. Thresholds are constants in the script.

The first version compared against today's balances and was discarded: a 30-day label must be judged on day 30, not four months later.

## Result: the label named `lp_removed` and the label named `liquidity_collapsed` are two different events

Share of each sample by what the chain says (95% Wilson interval in brackets):

| group (30-day label) | n | withdrawn | dumped | still live at day 30 | undetermined |
|---|---|---|---|---|---|
| pump-suffix / `lp_removed` | 40 | 98% (87-100%) | 0% (0-9%) | 0% (0-9%) | 3% (0-13%) |
| pump-suffix / `liquidity_collapsed` | 40 | 0% (0-9%) | 70% (55-82%) | 0% (0-9%) | 30% (18-45%) |
| pump-suffix / `inactive` | 40 | 20% (10-35%) | 55% (40-69%) | 0% (0-9%) | 25% (14-40%) |
| pump-suffix / `active` | 40 | 3% (0-13%) | 0% (0-9%) | 53% (37-67%) | 45% (31-60%) |
| non-pump / `lp_removed` | 40 | 100% (91-100%) | 0% (0-9%) | 0% (0-9%) | 0% (0-9%) |

Split by whether the pool was a real pump.fun graduate (sampled pump-suffix pools only, counts):

| label | real graduates | not graduates | graduate outcome |
|---|---|---|---|
| `lp_removed` | 0 | 39 (1 unknown) | none: all 39 had the LP withdrawn |
| `liquidity_collapsed` | 37 | 1 (2 unknown) | 27 dumped, 10 undetermined, 0 withdrawn |
| `inactive` | 30 | 9 | 22 dumped, 8 undetermined (graduates); 8 withdrawn (non-graduates) |
| `active` | 38 | 2 | 20 still live, 17 undetermined, 1 withdrawn |

## What this means

1. **A pump.fun graduate's liquidity is not pulled. It is sold into.** In 103 of the 105 sampled migration pools the LP supply is zero today and no Withdraw transaction exists for it, which means the LP was burned (86 burn inside the migration transaction itself, the rest in a later transaction on the LP mint). The other two kept part of the LP supply and are `active` pools. Among sampled graduates labelled collapsed or inactive, 49 were classed dumped and none withdrawn. The word "rug" or "LP removed" is wrong for them. Their pool's quote side (SOL) leaves because holders sell; the pool's base side balloons.
2. **The "ends in pump" shortcut is not a graduate test.** 51 of 160 sampled pump-suffix PumpSwap pools (32%) were not created by a migration. They are pools someone created directly for a pump.fun mint, with the LP in the creator's hands, and 39 of the 40 sampled `lp_removed` pump-suffix pools are exactly these. So the brief's "19.0% of graduates had LP removed" is mostly non-graduates: among real graduates the sample found zero `lp_removed` labels in 40 pulled from that label.
3. **Rough population re-count (estimate, not measured on all pools).** Taking the sampled non-graduate shares (39/40 of `lp_removed`, about 1/40 of collapsed, 9/40 of inactive) and applying them to the 12,755 decided pump-suffix pools, real graduates are about 9,400 of them, roughly 87% collapsed (dumped), 12% inactive, 0.4% active. The full-population classifier run is Step 2.
4. **Non-pump PumpSwap `lp_removed` is real withdrawal.** 40 of 40: a Withdraw transaction removed all of the quote side before the label's date.
5. **`inactive` hides collapses.** 55% of sampled pump-suffix `inactive` pools had their quote reserve at 30% or less of its starting size on chain. The label kept them out of `collapsed` because the dataset's own peak is not the chain's graduation size (next point).
6. **Dataset peaks overstate the chain's graduation liquidity.** For 104 SOL-quoted sampled pools, the dataset's peak liquidity divided by (2 x SOL quote reserve at creation x SOL price that day) has median 1.65, p75 4.2, p90 9.2, and 39% are above 2x. One pool carried a $605,282 t0 value against a pool that held under 1 SOL on chain by the end. Drops measured from an overstated peak overstate the fall. SOL price came from the daily candles of one Raydium SOL/USDC pool via GeckoTerminal, an approximation.

## Undetermined, stated plainly

| group | undetermined |
|---|---|
| 200 sampled | 41 of 200 (21%): 1 `lp_removed`, 12 `liquidity_collapsed`, 10 `inactive`, 18 `active`, 0 non-pump |

Reasons for the 41 (counts from the summary script, which also counts 3 `creation tx` and RPC failures): horizon transaction unavailable on the public RPC 13, pool too busy to reach the label's date inside the page cap 11, reserves moved but no withdraw and not a clear dump 10, creation transaction unavailable 3, other RPC failures 3, unclassifiable remainder. `active` is hit hardest (45% undetermined) because busy pools need thousands of signatures to reach day 30. The first 30 `active` pools were searched to 40,000 signatures, the rest to 12,000; both caps were not enough for busy pools.

## Caveats on this audit

- The sample is 40 per label, not proportional. Group rates describe the label, not the population, and the interval widths are wide.
- Reserves at the horizon come from the last pool transaction before the label's last reading. A pool can change between that reading and the transaction.
- The classifier looks at the first 15 post-creation LP transactions. One pool exceeded that. One `active` graduate was classed withdrawn because several partial withdrawals added up past 50% of the at-graduation reserve while it kept trading; that is a likely classifier false positive and is counted as it came out.
- Today's CoinGecko pool state was not cross-checked in this pass.

## Names for publication

| dataset label | what it measures | publication name |
|---|---|---|
| `lp_removed` | value of the pool fell 90%+ to under $1,000 | "pool emptied". Say "liquidity withdrawn" only for pools where the withdraw transaction is shown (all of non-graduates in the sample). Never for a graduate. |
| `liquidity_collapsed` | value fell 70%+ | "sold off" for graduates (LP burned, reserves absorbed the token). |
| `inactive` | kept value, volume under $100 | "went quiet". 55% of it was already sold off on chain. |
| `active` | kept half its value and traded $1,000 | "still trading". Half confirmed live on chain, the rest not reachable. |
| graduate | base mint ends in "pump" | not usable. Use the migration test (LP mint's first transaction has a pump.fun `Migrate`). |
