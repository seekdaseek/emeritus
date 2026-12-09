# emeritus

**What happens after a Solana token graduates.** CoinGecko's June 2026 study of 18.67M pump.fun tokens counted bonding-curve trades only and said so. emeritus measures the part it excluded: the tokens that made it out to PumpSwap, followed on chain.

**Of 837 pump.fun graduates from 22 July to 6 November 2026 we checked on chain, 829 fell to 9% of their graduation price within 30 days, half of them within 16 minutes of graduating. Liquidity was pulled from only 3, and never at graduation. (Data provided by CoinGecko (onchain API) and Solana RPC.)**

Live: https://emeritus.ochinimus.app

## Screenshots

![Home: the headline sentence and the sample it names](docs/screenshots/home-headline.jpg)
![Home: the collapse chart, with population, source and definition under the title](docs/screenshots/home-charts.jpg)
![Method: what CoinGecko supplies and what Solana supplies, then the numbers that make this look bad](docs/screenshots/method.jpg)
![Lookup: a pump.fun graduate read live from Solana](docs/screenshots/lookup.jpg)

## The finding

The headline on the home page is machine-written from the finished sample (`data/tables.json`, `docs/RESULTS.md`). Direction, measured on the first 200 pools: a pump.fun graduate's liquidity is almost never pulled. Its LP is burned in the migration transaction, so nobody can withdraw it. The SOL leaves because holders sell into the pool. Creator withdrawals belong to pools created directly for a pump.fun mint, which are not graduates. The numbers and intervals are in `docs/AUDIT-LABELS.md` and, for the full sample, `docs/RESULTS.md`.

## What is in the repo

| path | what |
|---|---|
| `lib/chain.ts` | PumpSwap pool parsing and the graduate test: pool created by pump.fun's migration authority PDA for its own mint |
| `lib/study.ts`, `scripts/build-study.ts` | the study: life tables, time to collapse, chain classes, cohorts, control, bad numbers. Writes `docs/RESULTS.md` and `data/tables.json` (aggregates only) |
| `scripts/audit-deep.mjs` | chain audit of a random 1,000-graduate sample (reserves at the migration, at day 30, and the first crossing of 9% of the graduation price) |
| `scripts/flag-graduates.mjs`, `scripts/audit-labels.mjs` | graduate flag for every labelled PumpSwap pool; the first 200-pool audit |
| `server/` | the site: Home, Lookup, Live, Method, share cards, widget |
| `lib/lookup.ts`, `lib/live.ts`, `lib/cards.ts`, `lib/charts.ts` | lookup, hourly live tracker, PNG cards, SVG charts |
| `docs/LABELS.md`, `docs/AUDIT-LABELS.md`, `docs/RESULTS.md` | label rules in plain words, the label audit, machine-written results |
| `ops/start.sh`, `scripts/healthcheck.sh` | PM2 start from the box's env file; health check that fails loudly |
| `JUDGE_GUIDE.md` | every headline number to its source, checkable in five minutes |

## Run it

Node 22.18 or newer (TypeScript runs without a build step).

```
npm install
npm test                     # 30 tests, no network
node scripts/build-study.ts  # needs the data/ files (see below), writes tables.json and RESULTS.md
cp server/.env.example .env   # then set values; the app reads real environment variables
PORT=3051 LIVE=0 node server/server.ts
```

The raw inputs (`data/pools30.csv`, `data/graduates.json`, `data/deep/results.json`) are not in the repo: they are derived from CoinGecko pool data, whose terms forbid redistributing it. `server/data/tables.json` (aggregates only) is committed, so the site and the tests run from a clean clone. Regenerating from scratch needs the LaunchLedger collector database; `scripts/*.sql` show the exports.

## How the headline is counted

Dumped means the pool's price (SOL per token) fell to 9% of its migration-transaction value, read from vault balances on Solana (9% is the point where the SOL reserve is at 30% at constant k; the reserve line is reported separately as exit liquidity left). Headline counts and timing come from the chain path only: 837 of the 1,000 sampled graduates were measured from chain reserves, 829 dumped and 8 still live. The 306 pools with a recorded crossing bracket plus 523 measured before the bracket was recorded give 829 crossings; a 60-pool re-measure of the 523 (1 over 5 minutes, median shift 0 s) let them count as narrow, so the timing uses 816 crossings located to within 5 minutes. 126 pools measured from CoinGecko candles are a separate stratum (dumped is a lower bound); 37 could not be classified. Details and numbers: Method page and docs/RESULTS.md.

## Two sources for liquidity removals

Liquidity removals after migration were counted two ways: from the chain (Withdraw transactions on each pool's LP mint) and from CoinGecko's liquidity_events endpoint. Across the 1,000 graduates sampled the two agree. The same 3 pools have a removal dated before their label date, with the same transaction hashes and the same amounts (the largest removal per pool was 6%, 11% and 25% of the SOL side at migration). CoinGecko lists one more removal, in a fourth pool, dated after that pool's label date; the chain count looks only at removals before the label date, so it does not include it. Measured Dec 7 2026. The check is `scripts/liq-events.mjs` against the chain results in `scripts/audit-deep.mjs`.

## How CoinGecko API is used

- **Discovery and history.** The collector (LaunchLedger, running since 2026-07-22) discovers every Solana pool through CoinGecko's onchain new-pools feed and follows pools that crossed $5,000 liquidity and $1,000 volume at 1, 7, 30 and 90 days with the onchain pool endpoints. The 41,980 labelled PumpSwap pools and the weekly cohorts in the study come from that history.
- **Live page.** `lib/live.ts` polls onchain new pools hourly, keeps PumpSwap and Meteora DAMM v2 pools, and for DAMM v2 refreshes values through the pools multi endpoint.
- **Lookup.** For a mint not in the archive, `lib/lookup.ts` asks the token's pools endpoint to find its pool.
- **Reading liquidity.** `scripts/decompose-cg.mjs` splits a pool's reported dollar liquidity into its SOL side and token side for three sampled graduates; the Method page explains why exit depth is read from the SOL side.
- Without `CG_API_KEY` the app uses the keyless route, for development only. Every chart, card and page carries "Data provided by CoinGecko" with a link, and a test fails if one does not.

## How Solana is used

Solana is the source of the headline numbers, not decoration. For every sampled graduate the audit reads, from finalized transactions: the pump.fun migration transaction (the SOL and token reserves at graduation), the LP mint (burned, or withdrawn), the pool's vault balances at day 30, and the first transaction that took the price (SOL per token, from both vaults) to 9% or less of its graduation value, with its type (sell, buy or withdraw). Lookup reads the pool account, LP supply, vault balance and mint and freeze authority live. Graduate status itself is a Solana fact: the pool account's creator is the pump program's `pool-authority` PDA, an address only that program can sign for.

## Disclosure

The graduation records come from our own collector (LaunchLedger), running since 22 July 2026 on CoinGecko's onchain API. Everything in this repository was built from 1 December 2026 for Long Tail. CoinGecko's June 2026 study is the starting point; this measures the part it excluded.

## Limits, stated

- Only aggregates and single-mint answers are published. No bulk row export.
- Our own bad numbers, the undetermined share and the collector's peak inflation, are published on the Method page, not hidden.
- Venues other than PumpSwap use the collector's labels and are marked unverified.
