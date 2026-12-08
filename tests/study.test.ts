import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../lib/study.ts';
import { wilson, quantile, weekStart, rate } from '../lib/stats.ts';
import { rows, grads, deep } from './fixtures/study-fixture.ts';

test('stats: wilson interval known value, quantile, week start', () => {
  const [lo, hi] = wilson(50, 100); assert.ok(Math.abs(lo - 0.4038) < 0.001 && Math.abs(hi - 0.5962) < 0.001);
  assert.deepEqual(wilson(0, 0), [0, 0]);
  assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5);
  assert.equal(weekStart(Date.parse('2026-08-09T23:59:59Z') / 1000), '2026-08-03'); // Sunday belongs to the week of Mon Aug 3
  assert.equal(weekStart(Date.parse('2026-08-10T00:00:00Z') / 1000), '2026-08-10');
  assert.equal(rate(0, 0).p, null);
});

test('population: graduates need the migration proof and a SOL quote, suffix is not enough', () => {
  const p = S.population(rows, grads);
  assert.equal(p.graduates.n, 6); assert.equal(p.graduates.sol_quoted, 5); // g6 is USDC-quoted
  assert.deepEqual(p.graduates.by_label30, { lp_removed: 0, liquidity_collapsed: 3, inactive: 1, active: 1 });
  assert.equal(p.pump_suffix_not_graduates.n, 2); assert.equal(p.pump_suffix_not_graduates.by_label30.lp_removed, 2);
  assert.equal(p.other_not_graduates.n, 1);
  assert.equal(p.suffix_pools.n, 8); assert.equal(p.share_of_suffix_pools_that_are_graduates.k, 6);
});

test('weekly cohorts: counts and 7-day sold-off share per Monday week', () => {
  const w = S.weeklyCohorts(rows, grads);
  assert.deepEqual(w.map((x) => [x.week, x.graduates]), [['2026-08-03', 3], ['2026-08-10', 2]]);
  assert.equal(w[0].sold_off7.k, 2); assert.equal(w[0].decided7, 3);
  assert.equal(w[1].sold_off7.k, 0); assert.equal(w[1].by_label7.inactive, 1); // g5's 7d label is inactive
});

test('cohort odds fall back from (week, band) to band when the cell is too small', () => {
  const t = S.cohortOdds(rows, grads, 2);
  const o = S.oddsFor(t, '2026-08-03', 10000);
  assert.equal(o.basis, 'same week, similar liquidity at graduation'); assert.equal(o.sold_off.k, 2); assert.equal(o.n, 2);
  const f = S.oddsFor(S.cohortOdds(rows, grads, 30), '2026-08-03', 10000);
  assert.match(f.basis, /all weeks/);
});

test('deep summary: classes, timing quartiles and crossing types on known data', () => {
  const d = S.deepSummary(deep, 6);
  assert.equal(d.n, 6); assert.equal(d.complete, true);
  assert.equal(d.classes.dumped.k, 3); assert.equal(d.classes.withdrawn.k, 1); assert.equal(d.classes.undetermined.k, 1);
  assert.equal(d.collapse.hours_from_migration.n, 4);
  assert.equal(d.collapse.hours_from_migration.median, 2.25); // between 1.5 and 3
  assert.equal(d.collapse.hours_from_migration.p25, 1.25); assert.equal(d.collapse.hours_from_migration.p75, 4.75);
  assert.equal(d.collapse.crossing_transaction.sell.k, 2); assert.equal(d.collapse.crossing_transaction.withdraw.k, 1);
  assert.equal(d.collapse.crossed_within.h1.k, 1); assert.equal(d.collapse.crossed_within.h24.k, 4);
});

test('headline stays empty until the chain pass is complete, then states counts, timing and pulls', () => {
  assert.equal(S.headline(S.deepSummary(deep, 1000)), null);
  const h = S.headline(S.deepSummary(deep, 6), 3);
  assert.ok(h && h.count === 3 && h.of === 6);
  assert.match(h.sentence, /9% of their graduation price/); assert.match(h.sentence, /pulled from only 3, and never at graduation/);
  assert.match(S.headline(S.deepSummary(deep, 5), 0).sentence, /pulled from none/);
  const w = S.headline(S.deepSummary(deep, 6), 3, { from: '22 July', to: '6 November 2026', horizon_days: 30 });
  assert.equal(w.sentence, 'Of 6 pump.fun graduates from 22 July to 6 November 2026 we checked on chain, 3 fell to 9% of their graduation price within 30 days, half of them within 2.3 hours of graduating. Liquidity was pulled from only 3, and never at graduation.');
  assert.equal(S.headline(S.deepSummary(deep, 1000, { complete: true }), 0)?.of, 6);
});

test('timing quartiles use only crossings located within 5 minutes; wide ones still count as crossed', () => {
  const rec = [{ label: 'a', cls: 'dumped', crossed: true, crossHours: 1, bracketSec: 60 }, { label: 'a', cls: 'dumped', crossed: true, crossHours: 2 }, { label: 'a', cls: 'dumped', crossed: true, crossHours: 500, bracketSec: 900 }];
  const d = S.deepSummary(rec, 3);
  assert.equal(d.collapse.hours_from_migration.n, 2); assert.equal(d.collapse.hours_from_migration.median, 1.5);
  assert.equal(d.collapse.crossed.k, 3); assert.equal(d.collapse.crossed_within.h24.k, 2);
});

test('boost split refuses to compare when the pre-Jul-29 side is small', () => {
  const b = S.boostSplit(rows, grads, 200);
  assert.equal(b.comparable, false); assert.match(b.note, /too few to compare/);
  assert.equal(b.post.graduates, 5);
});

test('control: curve-only view is 100% by construction and chain shares come from the deep sample', () => {
  const c = S.control(S.deepSummary(deep, 6), S.lifeCurve(rows, grads));
  assert.match(c.curve_only_view, /100%/); assert.equal(c.after_graduation_chain.crossed_within_24h.k, 4);
});

test('collapse bins: counts per time window and the never-crossed bin', () => {
  const d = S.deepSummary(deep, 6);
  const m = Object.fromEntries(d.collapse.bins.map((b: any) => [b.label, b.k]));
  assert.equal(m['15 min to 1 h'], 1); // 0.5 h
  assert.equal(m['1 to 6 h'], 2); // 1.5 h and 3 h
  assert.equal(m['6 to 24 h'], 1); // 10 h
  assert.equal(m['never crossed'], 1);
});
