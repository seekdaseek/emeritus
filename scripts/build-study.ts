// Builds docs/RESULTS.md (machine-written) and data/tables.json (aggregates only) from the local data files.
// Usage: node scripts/build-study.ts [--data data] [--out .]
import fs from 'node:fs';
import path from 'node:path';
import { loadPools, loadGrads, loadDeep, loadVenues, loadTraits } from '../lib/load.ts';
import * as S from '../lib/study.ts';
import { rate, quantile } from '../lib/stats.ts';
import { renderResults } from '../lib/results-md.ts';

const args = process.argv.slice(2);
const arg = (k: string, d: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const root = path.resolve(arg('--out', '.'));
const data = path.resolve(root, arg('--data', 'data'));

const pools = loadPools(data), grads = loadGrads(data), deep = loadDeep(data), venues = loadVenues(data), traits = loadTraits(data);
const deepSum = S.deepSummary(deep);
const life = S.lifeCurve(pools, grads);

// Bad numbers, each from a file in data/: the step-1 audit (peak inflation, undetermined) and the CoinGecko cross-check.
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
    const cc = JSON.parse(fs.readFileSync(path.join(data, 'deep/crosscheck.json'), 'utf8')) as any[];
    const ok = cc.filter((x) => x.cg_listed_today && x.chain_usd_now != null);
    const ratios = ok.map((x) => x.cg_reserve_usd_today / Math.max(x.chain_usd_now, 1e-9));
    out.coingecko_today_vs_chain = { n: ok.length, listed: rate(cc.filter((x) => x.cg_listed_today).length, cc.length), median_ratio: quantile(ratios, 0.5), p10: quantile(ratios, 0.1), p90: quantile(ratios, 0.9), cg_more_than_2x_chain: rate(ratios.filter((r) => r > 2).length, ratios.length), note: 'CoinGecko reserve_in_usd values both sides of the pool at its token price; the chain figure is 2 x the SOL side. A pool sold into holds mostly worthless token, so the gap is the token side.' };
  } catch { out.coingecko_today_vs_chain = null; }
  return out;
}

const tables = {
  generated: new Date().toISOString(),
  machine_written: true,
  attribution: 'Data by CoinGecko (onchain API) and Solana RPC. Graduation records from the LaunchLedger collector, running since 2026-07-22.',
  sample: { target: deepSum.target, done: deepSum.n, complete: deepSum.complete },
  headline: S.headline(deepSum),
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
