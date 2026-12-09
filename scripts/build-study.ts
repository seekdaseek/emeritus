// Builds docs/RESULTS.md (machine-written) and data/tables.json (aggregates only) from the local data files.
// Usage: node scripts/build-study.ts [--data data] [--out .]
import fs from 'node:fs';
import path from 'node:path';
import { loadPools, loadGrads, loadDeep, loadVenues, loadTraits } from '../lib/load.ts';
import * as S from '../lib/study.ts';
import { rate } from '../lib/stats.ts';
import { renderResults } from '../lib/results-md.ts';

const args = process.argv.slice(2);
const arg = (k: string, d: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const root = path.resolve(arg('--out', '.'));
const data = path.resolve(root, arg('--data', 'data'));

const pools = loadPools(data), grads = loadGrads(data), deep = loadDeep(data), venues = loadVenues(data), traits = loadTraits(data);
const readJson = (f: string) => { try { return JSON.parse(fs.readFileSync(path.join(data, f), 'utf8')); } catch { return null; } };
const combined = readJson('deep/combined.json'), c2 = readJson('deep/chain2.json'), v1 = readJson('deep/results.json');
const chainComplete = Boolean(c2 && v1 && Object.keys(v1).every((k) => c2[k]));
const deepSum = S.deepSummary(deep, 1000, { complete: chainComplete });
const sampleTxt = (() => { try { const t = fs.readFileSync(path.join(data, 'deep/chain2-sample-result.txt'), 'utf8'); return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); } catch { return null; } })();
const fx = readJson('deep/baseline-fix.json') || {};
const measured = v1 && c2 ? Object.values(v1).filter((p: any) => c2[p.pool]?.price && (c2[p.pool].price.crossed || c2[p.pool].priceFracH >= 0.25)) as any[] : [];
const migTs = measured.map((p) => p.migrationTs || fx[p.pool]?.migrationTs).filter(Boolean).sort((a: number, b: number) => a - b);
const dayFmt = (ts: number) => new Date(ts * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const horizons = measured.filter((p) => p.migrationTs).map((p) => Math.round((p.at_ts - p.migrationTs) / 86400));
const win = migTs.length && horizons.length ? { from: dayFmt(migTs[0]).replace(/ 2026$/, ''), to: dayFmt(migTs.at(-1)), horizon_days: Math.max(...horizons) } : null;
// Counts that account for all 1,000 sampled graduates, so no pool disappears from the study silently.
const labelOf = (p: any) => p.label as string;
const dumpedPools = measured.filter((p) => c2[p.pool].price.crossed);
const labelVsChain = {
  n: measured.length, chain_dumped: dumpedPools.length,
  labels_call_sold_off: measured.filter((p) => ['lp_removed', 'liquidity_collapsed'].includes(labelOf(p))).length,
  chain_dumped_but_labelled_inactive: dumpedPools.filter((p) => labelOf(p) === 'inactive').length,
  chain_dumped_but_labelled_active: dumpedPools.filter((p) => labelOf(p) === 'active').length,
};
const accounting = combined ? {
  label_vs_chain: labelVsChain,
  sampled: combined.n,
  chain_measured: combined.bySource.chain.n, chain_dumped: combined.bySource.chain.dumped, chain_still_live: combined.bySource.chain.still_live,
  ohlcv_stratum: { n: combined.bySource.ohlcv.n, dumped_lower_bound: combined.bySource.ohlcv.dumped, still_live_not_presented_as_live: combined.bySource.ohlcv.still_live, note: 'Price from CoinGecko candles; execution prices sit above chain spot near the line, so dumped is a lower bound and never-crossed is not evidence of life.' },
  unclassified: { n: combined.bySource.none.n, reasons: combined.undeterminedReasons },
  excluded_no_baseline: { recovered: 8, excluded: 6, reasons: 'four pools too busy to reach their migration transaction, two with no readable vault balances' },
  bracket: { crossed: combined.bracket.crossed_pools, recorded: combined.bracket.recorded, pre_fix_no_recorded_bracket: combined.bracket.not_recorded_older_code_path, within_5min_recorded: combined.bracket.within_5min_recorded, wider_than_5min: combined.bracket.wider_than_5min, counted_narrow_total: combined.bracket.counted_narrow_total, recorded_distribution_sec: combined.bracket.recorded_distribution_sec },
  prefix_sample: sampleTxt,
  pulls: { n: combined.pulled.n, by: combined.pulled.by, also_dumped: combined.pulled.overlapWithDumped },
  definition_matrix_chain: combined.definitionMatrix, exit_liquidity_left: combined.exitLeft, k_at_horizon_over_k_at_migration: combined.kFrac,
} : null;
const life = S.lifeCurve(pools, grads);

// Bad numbers, each from a file in data/: the step-1 audit (our collector's peak vs the chain, undetermined) and the liquidity decomposition.
function badNumbers() {
  const out: Record<string, unknown> = { undetermined_share_deep_sample: deepSum.undetermined_share };
  try {
    const sol = JSON.parse(fs.readFileSync(path.join(data, 'audit/sol-daily.json'), 'utf8')) as Record<string, number>;
    const days = Object.keys(sol).map(Number).sort((a, b) => a - b);
    const sample = JSON.parse(fs.readFileSync(path.join(data, 'audit/sample.json'), 'utf8')) as any[];
    const byId = Object.fromEntries(sample.map((s) => [s.id, s]));
    const audit = Object.values(JSON.parse(fs.readFileSync(path.join(data, 'audit/results.json'), 'utf8'))) as any[];
    const ratios: number[] = [];
    for (const r of audit) {
      if (!r.quoteIsSol || !r.quoteBaseline || !r.creationTs) continue;
      let sp: number | null = null; for (const d of days) if (d <= r.creationTs) sp = sol[d];
      if (!sp) continue;
      ratios.push(JSON.parse(byId[r.id].evidence).peak_liquidity_usd / (2 * r.quoteBaseline * sp));
    }
    out.dataset_peak_vs_chain_graduation = S.inflation(ratios);
  } catch (e) { out.dataset_peak_vs_chain_graduation = null; }
  try {
    const rows = fs.readFileSync(path.join(data, 'deep/decomposition.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    out.liquidity_reading = {
      note: 'On a pool being sold into, dollar liquidity counts the token side at its last trade price, so exit depth is better read from the SOL side, which is what this study measures.',
      examples: rows.map((r: any, i: number) => ({ label: 'Pool ' + 'ABC'[i], sol_side_usd: r.sol_side_usd, token_side_usd: r.token_side_usd, sum_usd: r.sum_usd, reported_usd: r.cg_reserve_in_usd, token_side_share_of_reported: r.token_side_share_of_cg })),
    };
  } catch { out.liquidity_reading = null; }
  return out;
}

const tables = {
  generated: new Date().toISOString(),
  machine_written: true,
  attribution: 'Data provided by CoinGecko (onchain API) and Solana RPC. Graduation records from the LaunchLedger collector, running since 2026-07-22.',
  sample: { target: deepSum.target, done: deepSum.n, complete: deepSum.complete },
  headline: S.headline(deepSum, combined?.pulled?.n ?? 0, win),
  window: win,
  accounting,
  population: S.population(pools, grads),
  life_curve: life,
  venue_life: S.venueLife(venues),
  weekly: S.weeklyCohorts(pools, grads),
  cohort_odds: S.cohortOdds(pools, grads),
  deep: deepSum,
  survivors: S.survivors(pools, grads, traits),
  boost: S.boostSplit(pools, grads),
  control: S.control(deepSum, life),
  bad_numbers: badNumbers(),
};
fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
fs.writeFileSync(path.join(data, 'tables.json'), JSON.stringify(tables, null, 1));
fs.mkdirSync(path.join(root, 'server/data'), { recursive: true });
fs.writeFileSync(path.join(root, 'server/data/tables.json'), JSON.stringify(tables, null, 1)); // aggregates only: shipped with the app
fs.writeFileSync(path.join(root, 'docs/RESULTS.md'), renderResults(tables as any));
console.log('tables.json written; sample', deepSum.n, '/', deepSum.target, 'headline', tables.headline ? 'set' : 'empty');
