// Study computations. Pure functions: inputs are plain objects, outputs are aggregates only (no per-pool rows).
import { quantile, rate, weekStart } from './stats.ts';

export const LABELS = ['lp_removed', 'liquidity_collapsed', 'inactive', 'active'] as const;
export const SOLD_OFF = ['lp_removed', 'liquidity_collapsed'];
export const COLLAPSE_FRAC = 0.3;
export const BOOST_TS = Date.UTC(2026, 6, 29) / 1000; // pump.fun BOOST live Jul 29 2026 (The Block)

export const HOUR_BINS = [{ max: 0.25, label: 'first 15 min' }, { max: 1, label: '15 min to 1 h' }, { max: 6, label: '1 to 6 h' }, { max: 24, label: '6 to 24 h' }, { max: 168, label: '1 to 7 days' }, { max: Infinity, label: 'after 7 days' }];
export interface PoolRow { pool: string; mint: string; created_ts: number; t0_liq: number; label30: string; label1?: string; label7?: string; label90?: string; }
export interface GradInfo { g?: boolean; quote?: string; base?: boolean; }
export interface DeepRec {
  label: string; cls?: string; crossed?: boolean; crossHours?: number; crossType?: string;
  errors?: string[]; bracketSec?: number; migrationTs?: number; withdrawTxs?: unknown[];
}
export interface VenueRow { dex: string; horizon_days: number; label: string; n: number; }
export interface TraitRow { pool: string; t0_liq: number | null; enriched: boolean; mint_auth_null: boolean; freeze_auth_null: boolean; top10_pct: number | null; }

const count = (rows: PoolRow[], key: 'label30' | 'label1' | 'label7' | 'label90') => {
  const c: Record<string, number> = { lp_removed: 0, liquidity_collapsed: 0, inactive: 0, active: 0 };
  for (const r of rows) { const l = r[key]; if (l && l in c) c[l]++; }
  return c;
};
const decided = (c: Record<string, number>) => LABELS.reduce((a, l) => a + c[l], 0);
const soldOffShare = (c: Record<string, number>) => rate(SOLD_OFF.reduce((a, l) => a + c[l], 0), decided(c));

/** Graduate rows: pool account created by the pump.fun migration authority, SOL quote. */
export function graduateRows(rows: PoolRow[], grads: Record<string, GradInfo>) {
  return rows.filter((r) => grads[r.pool]?.g && grads[r.pool]?.quote === 'So11111111111111111111111111111111111111112');
}

export function population(rows: PoolRow[], grads: Record<string, GradInfo>) {
  const g = rows.filter((r) => grads[r.pool]?.g);
  const gSol = graduateRows(rows, grads);
  const suffixNon = rows.filter((r) => !grads[r.pool]?.g && r.mint.endsWith('pump'));
  const nonSuffixNon = rows.filter((r) => !grads[r.pool]?.g && !r.mint.endsWith('pump'));
  return {
    labelled_pools: rows.length,
    graduates: { n: g.length, sol_quoted: gSol.length, by_label30: count(gSol, 'label30') },
    pump_suffix_not_graduates: { n: suffixNon.length, by_label30: count(suffixNon, 'label30') },
    other_not_graduates: { n: nonSuffixNon.length, by_label30: count(nonSuffixNon, 'label30') },
    suffix_pools: { n: rows.filter((r) => r.mint.endsWith('pump')).length },
    share_of_suffix_pools_that_are_graduates: rate(rows.filter((r) => r.mint.endsWith('pump') && grads[r.pool]?.g).length, rows.filter((r) => r.mint.endsWith('pump')).length),
  };
}

/** Dataset-label life table for proven PumpSwap graduates at 1/7/30/90 days. */
export function lifeCurve(rows: PoolRow[], grads: Record<string, GradInfo>, asOf = Math.floor(Date.now() / 1000)) {
  const g = graduateRows(rows, grads);
  const keys = [['label1', 1], ['label7', 7], ['label30', 30], ['label90', 90]] as const;
  return keys.map(([k, h]) => { const c = count(g, k); return { horizon_days: h, decided: decided(c), not_yet_old_enough: g.filter((r) => r.created_ts + h * 86400 > asOf).length, counts: c, sold_off: soldOffShare(c), active: rate(c.active, decided(c)) }; });
}

/** Dataset labels per venue and horizon. Graduation is NOT chain-verified for venues other than PumpSwap (stated in the output). */
export function venueLife(v: VenueRow[]) {
  const out: Record<string, { horizon_days: number; decided: number; sold_off: ReturnType<typeof rate>; active: ReturnType<typeof rate> }[]> = {};
  for (const dex of [...new Set(v.map((x) => x.dex))]) {
    out[dex] = [1, 7, 30, 90].map((h) => {
      const c: Record<string, number> = { lp_removed: 0, liquidity_collapsed: 0, inactive: 0, active: 0 };
      for (const x of v) if (x.dex === dex && x.horizon_days === h && x.label in c) c[x.label] += x.n;
      return { horizon_days: h, decided: decided(c), sold_off: soldOffShare(c), active: rate(c.active, decided(c)) };
    });
  }
  return out;
}

export function weeklyCohorts(rows: PoolRow[], grads: Record<string, GradInfo>) {
  const g = graduateRows(rows, grads);
  const by: Record<string, PoolRow[]> = {};
  for (const r of g) (by[weekStart(r.created_ts)] ||= []).push(r);
  return Object.keys(by).sort().map((w) => {
    const c30 = count(by[w], 'label30'), c7 = count(by[w], 'label7');
    return { week: w, graduates: by[w].length, decided30: decided(c30), sold_off30: soldOffShare(c30), decided7: decided(c7), sold_off7: soldOffShare(c7), active7: rate(c7.active, decided(c7)), by_label7: c7 };
  });
}

/** Liquidity bands from quartiles of graduates' t0 liquidity, and outcome odds per (band) and (week, band) with n floor. */
export function cohortOdds(rows: PoolRow[], grads: Record<string, GradInfo>, minN = 30) {
  const g = graduateRows(rows, grads).filter((r) => r.t0_liq > 0);
  const liqs = g.map((r) => r.t0_liq);
  const edges = [0.25, 0.5, 0.75].map((q) => quantile(liqs, q) as number);
  const band = (liq: number) => (liq < edges[0] ? 0 : liq < edges[1] ? 1 : liq < edges[2] ? 2 : 3);
  const key = (w: string, b: number) => `${w}|${b}`;
  const cells: Record<string, PoolRow[]> = {};
  for (const r of g) (cells[key(weekStart(r.created_ts), band(r.t0_liq))] ||= []).push(r);
  const table = Object.entries(cells).map(([k, v]) => {
    const [week, b] = k.split('|'); const c = count(v, 'label30');
    return { week, band: Number(b), n: v.length, decided: decided(c), sold_off: soldOffShare(c), active: rate(c.active, decided(c)) };
  }).filter((x) => x.decided >= minN);
  const bands = [0, 1, 2, 3].map((b) => {
    const v = g.filter((r) => band(r.t0_liq) === b); const c = count(v, 'label30');
    return { band: b, n: v.length, decided: decided(c), sold_off: soldOffShare(c), active: rate(c.active, decided(c)) };
  });
  return { edges, bands, table, min_n: minN };
}

/** Look up odds for a cohort: (week, band) if it has enough pools, else band alone, else all graduates. */
export function oddsFor(t: ReturnType<typeof cohortOdds>, week: string, liq: number) {
  const b = liq < t.edges[0] ? 0 : liq < t.edges[1] ? 1 : liq < t.edges[2] ? 2 : 3;
  const cell = t.table.find((x) => x.week === week && x.band === b);
  if (cell) return { basis: 'same week, similar liquidity at graduation', ...cell };
  const bd = t.bands[b];
  return { basis: 'similar liquidity at graduation, all weeks', week: null, ...bd };
}

/** The chain-checked sample: classes, collapse timing, how the collapse happened. */
export function deepSummary(deep: DeepRec[], target = 1000, opts: { complete?: boolean } = {}) {
  const done = deep.filter((d) => d.cls);
  const n = done.length;
  const cls = (c: string) => rate(done.filter((d) => d.cls === c).length, n);
  const crossed = done.filter((d) => d.crossed && typeof d.crossHours === 'number');
  const allHours = crossed.map((d) => d.crossHours as number);
  // Timing quartiles use crossings located to within 5 minutes; wider-bracket pools still count as crossed in every rate and bin.
  const hours = crossed.filter((d) => d.bracketSec == null || d.bracketSec <= 300).map((d) => d.crossHours as number);
  const byLabel: Record<string, { n: number; classes: Record<string, number> }> = {};
  for (const d of done) { const b = (byLabel[d.label] ||= { n: 0, classes: {} }); b.n++; b.classes[d.cls as string] = (b.classes[d.cls as string] || 0) + 1; }
  const type = (t: string) => rate(crossed.filter((d) => d.crossType === t).length, crossed.length);
  const within = (h: number) => rate(allHours.filter((x) => x <= h).length, n);
  return {
    target, n, complete: opts.complete ?? n >= target,
    classes: { withdrawn: cls('withdrawn'), dumped: cls('dumped'), still_live: cls('still_live'), undetermined: cls('undetermined') },
    by_label30: byLabel,
    collapse: {
      definition: `price (SOL per token) at or below ${Math.round(COLLAPSE_FRAC ** 2 * 100)}% of its value in the migration transaction (the point where the SOL reserve is at ${COLLAPSE_FRAC * 100}% at constant k)`,
      crossed: rate(crossed.length, n),
      hours_from_migration: { p25: quantile(hours, 0.25), median: quantile(hours, 0.5), p75: quantile(hours, 0.75), p90: quantile(hours, 0.9), n: hours.length },
      crossing_transaction: { sell: type('sell'), withdraw: type('withdraw'), buy: type('buy'), other: type('other') },
      crossed_within: { h1: within(1), h24: within(24), h168: within(168) },
      bins: HOUR_BINS.map((b, i) => ({ label: b.label, k: allHours.filter((x) => x > (i ? HOUR_BINS[i - 1].max : -1) && x <= b.max).length })).concat([{ label: 'never crossed', k: done.filter((d) => d.crossed === false).length }]),
    },
    undetermined_share: cls('undetermined'),
    sold_off_on_chain: rate(done.filter((d) => d.cls === 'dumped' || d.cls === 'withdrawn').length, n),
  };
}

export function survivors(rows: PoolRow[], grads: Record<string, GradInfo>, traits: Record<string, TraitRow>) {
  const g = graduateRows(rows, grads);
  const act = g.filter((r) => r.label30 === 'active'), oth = g.filter((r) => r.label30 !== 'active' && r.label30 !== undefined);
  const describe = (set: PoolRow[]) => {
    const t = set.map((r) => traits[r.pool]).filter(Boolean);
    const enr = t.filter((x) => x.enriched);
    const top = t.map((x) => x.top10_pct).filter((x): x is number => typeof x === 'number' && !Number.isNaN(x));
    return {
      n: set.length, median_t0_liquidity_usd: quantile(set.map((r) => r.t0_liq).filter((x) => x > 0), 0.5),
      with_authority_data: enr.length, mint_authority_revoked: rate(enr.filter((x) => x.mint_auth_null).length, enr.length),
      freeze_authority_revoked: rate(enr.filter((x) => x.freeze_auth_null).length, enr.length),
      with_holder_data: top.length, median_top10_holder_pct: quantile(top, 0.5),
    };
  };
  return { definition: 'graduates still labelled active at 30 days vs all other graduates; odds, not a score', active: describe(act), others: describe(oth) };
}

export function boostSplit(rows: PoolRow[], grads: Record<string, GradInfo>, minN = 200) {
  const g = graduateRows(rows, grads);
  const pre = g.filter((r) => r.created_ts < BOOST_TS), post = g.filter((r) => r.created_ts >= BOOST_TS);
  const cp = count(pre, 'label30'), cq = count(post, 'label30');
  const enough = decided(cp) >= minN;
  return {
    boost_live: '2026-07-29', corpus_start: '2026-07-22',
    pre: { graduates: pre.length, decided30: decided(cp), sold_off: soldOffShare(cp) }, post: { graduates: post.length, decided30: decided(cq), sold_off: soldOffShare(cq) },
    comparable: enough,
    note: enough ? 'Both sides have enough graduates to compare.' : `Only ${decided(cp)} decided graduates exist before Jul 29 (the collector started Jul 22): too few to compare, so no before/after claim is made.`,
  };
}

/** The control: the curve-only view (a token is alive if it graduated) against what the chain shows after. */
export function control(deep: ReturnType<typeof deepSummary>, life: ReturnType<typeof lifeCurve>) {
  return {
    curve_only_view: 'Counts only bonding-curve trades: every graduate reached the end of the curve, so by definition 100% of these tokens look successful.',
    after_graduation_chain: { crossed_within_1h: deep.collapse.crossed_within.h1, crossed_within_24h: deep.collapse.crossed_within.h24, crossed_within_7d: deep.collapse.crossed_within.h168 },
    after_graduation_dataset_labels: life.map((x) => ({ horizon_days: x.horizon_days, sold_off: x.sold_off })),
  };
}

export function inflation(ratios: number[]) {
  return { n: ratios.length, median: quantile(ratios, 0.5), p75: quantile(ratios, 0.75), p90: quantile(ratios, 0.9), share_above_2x: rate(ratios.filter((x) => x > 2).length, ratios.length) };
}

/** Headline: filled only when the chain pass is complete. Chain path only; names the sample, the date range and the horizon. */
export function headline(d: ReturnType<typeof deepSummary>, pulled = 0, win: { from: string; to: string; horizon_days: number } | null = null) {
  if (!d.complete) return null;
  const dumped = d.classes.dumped.k, med = d.collapse.hours_from_migration.median;
  const fmt = (x: number) => x.toLocaleString('en-US');
  const when = med == null ? '' : `, half of them within ${med < 1 ? Math.round(med * 60) + ' minutes' : med.toFixed(1) + ' hours'} of graduating`;
  const tail = pulled === 0 ? 'Liquidity was pulled from none of them.' : `Liquidity was pulled from only ${fmt(pulled)}, and never at graduation.`;
  const from = win ? ` from ${win.from} to ${win.to}` : '', within = win ? ` within ${win.horizon_days} days` : '';
  return {
    count: dumped, of: d.n,
    sentence: `Of ${fmt(d.n)} pump.fun graduates${from} we checked on chain, ${fmt(dumped)} fell to 9% of their graduation price${within}${when}. ${tail}`,
  };
}
