// Cross-check 50 sampled graduates against CoinGecko onchain pool data today (keyless GeckoTerminal route; development use).
// For each pool: today's CoinGecko reserve_in_usd vs the chain's quote vault now (2 x SOL x SOL price), and the label's 30-day class.
// Output: data/deep/crosscheck.json
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const grads = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/graduates.json'), 'utf8'));
const rows = fs.readFileSync(path.join(ROOT, 'data/pools30.csv'), 'utf8').trim().split('\n').slice(1).map((l) => l.split(','));
const WSOL = 'So11111111111111111111111111111111111111112';
const pool = rows.filter((r) => grads[r[1]]?.g && grads[r[1]].quote === WSOL).map((r) => ({ id: +r[0], pool: r[1], label: r[6], peak: +r[8], h: (+r[0] * 2654435761) % 1000003 })).sort((a, b) => a.h - b.h).slice(0, 50);
const sol = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/audit/sol-daily.json'), 'utf8')); const solNow = sol[Math.max(...Object.keys(sol).map(Number))];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
for (let i = 0; i < pool.length; i += 30) {
  const b = pool.slice(i, i + 30); let j;
  for (let t = 0; t < 5 && !j; t++) { const r = await fetch(`https://api.geckoterminal.com/api/v2/networks/solana/pools/multi/${b.map((x) => x.pool).join(',')}`); if (r.status === 429) { await sleep(8000 * (t + 1)); continue; } j = await r.json(); }
  const by = {}; for (const d of (j?.data || [])) by[d.attributes.address] = d.attributes;
  for (const p of b) {
    const a = by[p.pool];
    const qb = await (await fetch('https://api.mainnet-beta.solana.com', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTokenAccountBalance', params: [grads[p.pool].quoteVault] }) })).json();
    const q = qb.result ? Number(qb.result.value.uiAmountString) : null; await sleep(300);
    out.push({ pool: p.pool, label30: p.label, cg_listed_today: !!a, cg_reserve_usd_today: a ? Number(a.reserve_in_usd) : null, chain_quote_sol_now: q, chain_usd_now: q == null ? null : 2 * q * solNow });
  }
  await sleep(6000);
}
fs.writeFileSync(path.join(ROOT, 'data/deep/crosscheck.json'), JSON.stringify(out));
const ok = out.filter((x) => x.cg_listed_today && x.chain_usd_now != null);
const ratio = ok.map((x) => x.cg_reserve_usd_today / Math.max(x.chain_usd_now, 1e-9)).sort((a, b) => a - b);
console.log('listed', out.filter((x) => x.cg_listed_today).length, '/', out.length, 'compared', ok.length, 'ratio CG/chain median', ratio[ratio.length >> 1], 'p10', ratio[Math.floor(ratio.length * .1)], 'p90', ratio[Math.floor(ratio.length * .9)]);
console.log('within 25%:', ratio.filter((r) => r > .75 && r < 1.25).length, 'CG>2x chain:', ratio.filter((r) => r > 2).length, 'CG<0.5x chain:', ratio.filter((r) => r < .5).length);
