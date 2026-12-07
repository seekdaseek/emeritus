// Turns data/audit/results.json into the tables for docs/AUDIT-LABELS.md.
// Usage: node scripts/summarize-audit.mjs   (prints markdown)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const res = Object.values(JSON.parse(fs.readFileSync(path.join(ROOT, 'data/audit/results.json'), 'utf8')));
const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/audit/sample.json'), 'utf8'));
const byId = Object.fromEntries(sample.map((s) => [s.id, s]));

// Wilson 95% interval
const wilson = (k, n) => {
  if (!n) return [0, 0];
  const z = 1.96, p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [(c - m) / d, (c + m) / d];
};
const pct = (k, n) => (n ? (100 * k / n).toFixed(0) + '%' : '-');
const ci = (k, n) => { const [a, b] = wilson(k, n); return n ? `${pct(k, n)} (${(a * 100).toFixed(0)}-${(b * 100).toFixed(0)}%)` : '-'; };

const groups = ['pump:lp_removed', 'pump:liquidity_collapsed', 'pump:inactive', 'pump:active', 'nonpump:lp_removed'];
const classes = ['withdrawn', 'dumped', 'still_live', 'undetermined'];
const out = [];
out.push('| group (30-day label) | n | withdrawn | dumped | still live at day 30 | undetermined |');
out.push('|---|---|---|---|---|---|');
for (const g of groups) {
  const rows = res.filter((r) => `${r.grp}:${r.label}` === g);
  const n = rows.length;
  const c = Object.fromEntries(classes.map((k) => [k, rows.filter((r) => r.cls === k).length]));
  out.push(`| ${g.replace(':', ' / ')} | ${n} | ${classes.map((k) => ci(c[k], n)).join(' | ')} |`);
}
out.push('');
// graduate definition check
out.push('Graduate check (LP mint first tx contains a pump.fun Migrate instruction), pump-mint pools:');
const pumpRows = res.filter((r) => r.grp === 'pump');
out.push(`- ${pumpRows.filter((r) => r.graduate).length} of ${pumpRows.length} sampled pump-mint PumpSwap pools were created by a pump.fun migration; ${pumpRows.filter((r) => r.graduate === false).length} were not; ${pumpRows.filter((r) => r.graduate === undefined).length} unknown.`);
const np = res.filter((r) => r.grp === 'nonpump');
out.push(`- ${np.filter((r) => r.graduate).length} of ${np.length} sampled non-"pump"-suffix pools were created by a pump.fun migration.`);
out.push('');
out.push('LP burned at creation (burn instruction inside the creation tx), by group:');
for (const g of groups) {
  const rows = res.filter((r) => `${r.grp}:${r.label}` === g);
  out.push(`- ${g}: ${rows.filter((r) => r.lpBurnedInCreationTx).length}/${rows.length}`);
}
out.push('');
out.push('Chain liquidity at graduation vs the dataset peak (ratio = dataset peak USD / (2 x quote vault SOL x SOL price)); needs data/audit/sol-daily.json:');
try {
  const sol = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/audit/sol-daily.json'), 'utf8'));
  const days = Object.keys(sol).map(Number).sort((a, b) => a - b);
  const price = (ts) => { let best = null; for (const d of days) { if (d <= ts) best = sol[d]; } return best; };
  const ratios = [];
  for (const r of res) {
    if (!r.quoteIsSol || !r.quoteBaseline || !r.creationTs) continue;
    const s = byId[r.id]; const ev = JSON.parse(s.evidence); const sp = price(r.creationTs); if (!sp) continue;
    const chainUsd = 2 * r.quoteBaseline * sp;
    ratios.push({ id: r.id, ratio: ev.peak_liquidity_usd / chainUsd, grp: r.grp, label: r.label });
  }
  ratios.sort((a, b) => a.ratio - b.ratio);
  const q = (p) => ratios.length ? ratios[Math.min(ratios.length - 1, Math.floor(p * ratios.length))].ratio.toFixed(2) : '-';
  out.push(`- n=${ratios.length}; ratio quartiles: p10 ${q(0.1)}, p25 ${q(0.25)}, median ${q(0.5)}, p75 ${q(0.75)}, p90 ${q(0.9)}; share above 2x: ${pct(ratios.filter((x) => x.ratio > 2).length, ratios.length)}`);
} catch (e) { out.push('- (no SOL price file)'); }
out.push('');
out.push('Undetermined reasons:');
const why = {};
for (const r of res.filter((x) => x.cls === 'undetermined')) { const k = (r.why || '').replace(/[0-9.]+/g, '#').slice(0, 70); why[k] = (why[k] || 0) + 1; }
for (const [k, v] of Object.entries(why).sort((a, b) => b[1] - a[1])) out.push(`- ${v} x ${k}`);
console.log(out.join('\n'));
