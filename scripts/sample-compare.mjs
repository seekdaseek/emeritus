// Decision rule set Dec 8 (before the run): of the 60 re-measured pools, if no more than 3 end with a bracket over 5 minutes AND
// the median absolute shift in crossing time is under 60 seconds, the pools measured before the bisection fix count as narrow.
// A pool whose re-measure fails or finds no crossing counts as NOT narrow (against the rule).
import fs from 'node:fs';
const old = JSON.parse(fs.readFileSync('data/deep/chain2.json', 'utf8')), nw = JSON.parse(fs.readFileSync('data/deep/chain2-sample.json', 'utf8'));
const sel = JSON.parse(fs.readFileSync('data/deep/chain2-sample-selection.json', 'utf8'));
let wide = 0, failed = 0, shifts = [], rows = [];
for (const p of sel) {
  const n = nw[p]?.price, o = old[p]?.price;
  if (!n || !n.crossed) { failed++; rows.push([p.slice(0, 8), 'no crossing on re-measure', nw[p]?.errors?.[0] || '']); continue; }
  const sh = Math.abs(n.ts - o.ts); shifts.push(sh); if (n.bracketSec > 300) wide++;
  rows.push([p.slice(0, 8), 'bracket', n.bracketSec, 'old ts', o.ts, 'new ts', n.ts, 'shift s', sh]);
}
shifts.sort((a, b) => a - b); const med = shifts.length ? (shifts[(shifts.length - 1) >> 1] + shifts[shifts.length >> 1]) / 2 : null;
const notNarrow = wide + failed;
const rule = notNarrow <= 3 && med != null && med < 60;
rows.filter((r) => r[1] !== 'bracket' || r[2] > 300 || r[8] >= 60).forEach((r) => console.log(r.join(' ')));
console.log(JSON.stringify({ sampled: sel.length, re_measured_with_crossing: shifts.length, failed_or_no_crossing: failed, bracket_over_5min: wide, not_narrow_total: notNarrow, median_abs_shift_sec: med, p90_shift_sec: shifts[Math.floor(shifts.length * 0.9)], max_shift_sec: shifts.at(-1), rule_met_old_pools_count_as_narrow: rule }, null, 1));
console.log(rule ? 'RULE 1: old pools go into the timing as narrow' : 'RULE 2: re-measure all old pools before the headline');
