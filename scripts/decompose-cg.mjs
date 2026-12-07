// For N crosschecked graduates: does CoinGecko's reserve_in_usd equal SOL side x SOL price + token side x token price?
import fs from 'node:fs';
const cc = JSON.parse(fs.readFileSync('data/deep/crosscheck.json', 'utf8')).filter((x) => x.cg_listed_today);
const grads = JSON.parse(fs.readFileSync('data/graduates.json', 'utf8'));
const N = Number(process.argv[2] || 3);
const rpc = async (m, p) => { for (let i = 0; i < 6; i++) { const r = await fetch('https://api.mainnet-beta.solana.com', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: m, params: p }) }); const j = await r.json(); if (j.result) return j.result; await new Promise((x) => setTimeout(x, 2000 * (i + 1))); } throw new Error('rpc'); };
const picks = [cc[0], cc[Math.floor(cc.length / 2)], cc[cc.length - 1]].slice(0, N);
for (const p of picks) {
  const g = grads[p.pool];
  let j; for (let i = 0; i < 6 && !j?.data; i++) { j = await (await fetch(`https://api.geckoterminal.com/api/v2/networks/solana/pools/${p.pool}`)).json(); if (!j?.data) await new Promise((x) => setTimeout(x, 8000)); }
  const a = j.data.attributes;
  const [q, b] = [await rpc('getTokenAccountBalance', [g.quoteVault]), await rpc('getTokenAccountBalance', [g.baseVault])];
  const quote = Number(q.value.uiAmountString), base = Number(b.value.uiAmountString);
  const sol = Number(a.quote_token_price_usd), px = Number(a.base_token_price_usd);
  const quoteUsd = quote * sol, baseUsd = base * px;
  console.log(JSON.stringify({ pool: p.pool.slice(0, 8), cg_reserve_in_usd: Number(a.reserve_in_usd), chain_sol_side: quote, sol_price: sol, sol_side_usd: +quoteUsd.toFixed(2), chain_token_side: base, token_price_usd: px, token_side_usd: +baseUsd.toFixed(2), sum_usd: +(quoteUsd + baseUsd).toFixed(2), sum_vs_cg: +((quoteUsd + baseUsd) / Number(a.reserve_in_usd)).toFixed(3), cg_vs_2x_sol_side: +(Number(a.reserve_in_usd) / (2 * quoteUsd)).toFixed(1), token_side_share_of_cg: +(baseUsd / Number(a.reserve_in_usd)).toFixed(3) }));
  await new Promise((x) => setTimeout(x, 3000));
}
