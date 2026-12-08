// Combine the chain pass 2, CoinGecko OHLCV and liquidity_events results into class counts by source and definition.
// Nothing here touches the site; output is data/deep/combined.json and a printed report.
// Definitions (both sources measure the SAME thing, the price line):
//   dumped      price (SOL per token) touched <= 9% of its migration value at or before the label's horizon
//               (9% = the 30%-of-SOL-reserve line at constant k)
//   still_live  never touched it and the price at the horizon is >= 25% of migration price (half the reserve at constant k)
//   undetermined  anything else, and every pool a source cannot cover
//   pulled      a liquidity REMOVE event dated after migration and at or before the horizon (CoinGecko liquidity_events or chain
//               Withdraw): separate class, takes precedence over the price classes, always reported with the overlap
// "Exit liquidity left" is the separate reserve measure on the chain path: SOL reserve at the horizon vs at migration.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { wilson, quantile } from '../lib/stats.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = (f) => (fs.existsSync(path.join(ROOT, f)) ? JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')) : {});
const v1 = rd('data/deep/results.json'), c2 = rd('data/deep/chain2.json'), oh = rd('data/deep/ohlcv-all.json'), le = rd('data/deep/liqevents.json');
const PRICE_FRAC = 0.09, LIVE_PRICE = 0.25;

const chainClass = (c) => {
  if (!c || !c.price) return { cls: null, reason: c?.errors?.[0] || 'no chain pass 2 record' };
  if (c.price.crossed) return { cls: 'dumped' };
  if (c.priceFracH >= LIVE_PRICE) return { cls: 'still_live' };
  return { cls: 'undetermined', reason: 'never touched the line, ended between 9% and 25% of migration price' };
};
const ohlcvClass = (o) => {
  if (!o || o.status === undefined) return { cls: null, reason: 'no OHLCV record' };
  if (o.crossed === true) return { cls: 'dumped' };
  if (o.crossed === false) return o.horizonCloseFrac >= LIVE_PRICE ? { cls: 'still_live' } : { cls: 'undetermined', reason: 'never touched the line, ended between 9% and 25% of migration price' };
  return { cls: null, reason: o.reason || 'unresolved' };
};
const reserveClass = (c) => (!c || c.reserveFracH == null ? null : c.reserveFracH <= 0.3 ? 'exit_gone' : c.reserveFracH >= 0.5 ? 'exit_left' : 'exit_partly_left');

const rows = Object.values(v1).map((p) => {
  const c = c2[p.pool], o = oh[p.pool], l = le[p.pool];
  const cc = chainClass(c), oc = ohlcvClass(o);
  const horizon = p.at_ts;
  const rem = (l?.events || []).filter((e) => e.kind === 'remove' && e.ts > p.migrationTs + 120 && e.ts <= horizon);
  const chainW = p.withdrawTxs || [];
  const pulled = rem.length > 0 || chainW.length > 0;
  let source = null, cls = null, reason = null;
  if (cc.cls && cc.cls !== 'undetermined') { source = 'chain'; cls = cc.cls; }
  else if (oc.cls && oc.cls !== 'undetermined') { source = 'ohlcv'; cls = oc.cls; }
  else { source = 'none'; cls = 'undetermined'; reason = [cc.reason, oc.reason].filter(Boolean).join(' / '); }
  return { pool: p.pool, label: p.label, source, priceCls: cls, reason, chainCls: cc.cls, ohlcvCls: oc.cls, pulled, pulledSources: [rem.length ? 'coingecko' : null, chainW.length ? 'chain' : null].filter(Boolean),
    pulledQuote: [...rem.map((e) => e.quote), ...chainW.map((t) => t.quote_removed)].reduce((a, b) => Math.max(a, b), 0), pulledFrac: p.quoteBaseline ? Math.max(0, ...rem.map((e) => e.quote), ...chainW.map((t) => t.quote_removed)) / p.quoteBaseline : null,
    reserve: reserveClass(c), oldReserveCls: p.cls, c, o };
});

const N = rows.length;
const fmt = (k, n) => { const [a, b] = wilson(k, n); return `${k}/${n} = ${(100 * k / n).toFixed(1)}% (${(100 * a).toFixed(1)}-${(100 * b).toFixed(1)}%)`; };
const count = (arr, f) => arr.filter(f).length;
const out = { n: N };
console.log('pools', N);

// 1. counts by source
const bySource = {};
for (const s of ['chain', 'ohlcv', 'none']) { const r = rows.filter((x) => x.source === s); bySource[s] = { n: r.length, dumped: count(r, (x) => x.priceCls === 'dumped'), still_live: count(r, (x) => x.priceCls === 'still_live'), undetermined: count(r, (x) => x.priceCls === 'undetermined') }; }
out.bySource = bySource; console.log('by source', JSON.stringify(bySource));
const decided = rows.filter((x) => x.source !== 'none');
out.combined = { n: N, decided: decided.length, dumped: count(decided, (x) => x.priceCls === 'dumped'), still_live: count(decided, (x) => x.priceCls === 'still_live'), undetermined: N - decided.length };
console.log('combined decided', out.combined, '| dumped of all', fmt(out.combined.dumped, N), '| dumped of decided', fmt(out.combined.dumped, decided.length));
for (const s of ['chain', 'ohlcv']) { const r = rows.filter((x) => x.source === s); console.log(' ', s, 'dumped of source', fmt(count(r, (x) => x.priceCls === 'dumped'), r.length)); }

// 2. pulled
const pulledRows = rows.filter((x) => x.pulled);
out.pulled = { n: pulledRows.length, by: { coingecko: count(pulledRows, (x) => x.pulledSources.includes('coingecko')), chain: count(pulledRows, (x) => x.pulledSources.includes('chain')), both: count(pulledRows, (x) => x.pulledSources.length === 2) }, overlapWithDumped: count(pulledRows, (x) => x.priceCls === 'dumped'), p50Frac: quantile(pulledRows.map((x) => x.pulledFrac).filter((v) => v != null), 0.5) };
console.log('pulled', fmt(pulledRows.length, N), JSON.stringify(out.pulled));

// 3. definitions on the chain path: price line vs reserve line
const cp = rows.filter((x) => x.c?.price && x.c?.reserve);
const matrix = {}; for (const x of cp) { const a = x.chainCls, b = x.c.reserve.crossed ? 'reserve_crossed' : 'reserve_not_crossed'; const k = `${a} | ${b}`; matrix[k] = (matrix[k] || 0) + 1; }
out.definitionMatrix = matrix; console.log('chain path price-class vs reserve-line-crossed', matrix);
out.exitLeft = {}; for (const x of cp) out.exitLeft[x.reserve] = (out.exitLeft[x.reserve] || 0) + 1; console.log('exit liquidity left at horizon', out.exitLeft);
const kf = cp.map((x) => x.c.kFracH).filter((v) => v > 0); out.kFrac = { n: kf.length, p10: quantile(kf, 0.1), p50: quantile(kf, 0.5), p90: quantile(kf, 0.9) }; console.log('k at horizon / k at migration', JSON.stringify(out.kFrac));

// 4. timing, separate by source
const tm = (a) => ({ n: a.length, q1: quantile(a, 0.25), median: quantile(a, 0.5), q3: quantile(a, 0.75) });
// bracket = width in seconds of the interval the crossing was narrowed to. Pools measured by the earlier code path (before the
// bisection fix) have no recorded bracket; they are shown as their own group and also as a sensitivity row.
const cr = rows.filter((x) => x.c?.price?.crossed);
const withB = cr.filter((x) => typeof x.c.price.bracketSec === 'number'), noB = cr.filter((x) => typeof x.c.price.bracketSec !== 'number');
const narrowB = withB.filter((x) => x.c.price.bracketSec <= 300);
// Pre-fix pools (no recorded bracket) count as narrow: the 60-pool re-measure rule was met (1 of 60 over 5 min, median shift 0 s). See docs/SAMPLE.
const narrow = [...narrowB, ...noB], wide = withB.filter((x) => x.c.price.bracketSec > 300);
const bs = withB.map((x) => x.c.price.bracketSec);
out.bracket = { crossed_pools: cr.length, recorded: withB.length, not_recorded_older_code_path: noB.length, within_5min_recorded: narrowB.length, counted_narrow_total: narrow.length, wider_than_5min: wide.length,
  recorded_distribution_sec: { p25: quantile(bs, 0.25), median: quantile(bs, 0.5), p75: quantile(bs, 0.75), p90: quantile(bs, 0.9), max: Math.max(...bs) },
  wider_hours_to_cross_median: quantile(wide.map((x) => x.c.price.hours), 0.5), wider_still_counted_as_dumped: wide.filter((x) => x.priceCls === 'dumped').length };
console.log('bracket', JSON.stringify(out.bracket));
out.timingChainPrice = tm(narrow.map((x) => x.c.price.hours));
out.timingChainPriceAllCrossed_sensitivity = tm(cr.map((x) => x.c.price.hours));
out.timingChainReserve = tm(rows.filter((x) => x.c?.reserve?.crossed).map((x) => x.c.reserve.hours));
out.timingOhlcvOnly = tm(rows.filter((x) => x.source === 'ohlcv' && x.o?.crossHours != null).map((x) => x.o.crossHours));
console.log('timing hours chain price', JSON.stringify(out.timingChainPrice), '| chain reserve', JSON.stringify(out.timingChainReserve), '| ohlcv-only pools', JSON.stringify(out.timingOhlcvOnly));

// 5. chain vs OHLCV agreement where both measured the same pool
const both = rows.filter((x) => x.chainCls && x.ohlcvCls);
const agree = {}; for (const x of both) { const k = `${x.chainCls} | ${x.ohlcvCls}`; agree[k] = (agree[k] || 0) + 1; }
out.agreement = agree; console.log('chain vs ohlcv class where both exist', agree);
const tdiff = rows.filter((x) => x.c?.price?.crossed && x.o?.crossHours != null).map((x) => (x.o.crossHours - x.c.price.hours) * 60);
out.timingDiffMin = { n: tdiff.length, p10: quantile(tdiff, 0.1), median: quantile(tdiff, 0.5), p90: quantile(tdiff, 0.9), within2: count(tdiff, (v) => Math.abs(v) <= 2) }; console.log('ohlcv minus chain crossing time, minutes', JSON.stringify(out.timingDiffMin));

// 6. remaining undetermined by reason
const reasons = {}; for (const x of rows.filter((r) => r.source === 'none')) { const k = x.reason || '?'; reasons[k] = (reasons[k] || 0) + 1; }
out.undeterminedReasons = reasons; console.log('remaining undetermined by reason', reasons);
fs.writeFileSync(path.join(ROOT, 'data/deep/combined.json'), JSON.stringify(out, null, 1));
