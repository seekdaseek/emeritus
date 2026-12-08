// Recover the migration baseline for pools where pass 1 could not read it from the LP mint's first transaction.
// The pool account's own oldest transaction is the one that created it. Accept it only if it contains a pump.fun
// Migrate instruction and both vault balances (the same proof as the graduate test). Output: data/deep/baseline-fix.json
import fs from 'node:fs';
const RPC = 'https://api.mainnet-beta.solana.com', PUMP = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function rpc(m, p) { for (let i = 0; i < 7; i++) { await sleep(1300); const x = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: m, params: p }) }); if (x.status === 429) { await sleep(4000 * (i + 1)); continue; } const j = await x.json(); if (j.error) { await sleep(2500 * (i + 1)); continue; } return j.result; } return null; }
const r = JSON.parse(fs.readFileSync('data/deep/results.json', 'utf8')), g = JSON.parse(fs.readFileSync('data/graduates.json', 'utf8'));
const out = fs.existsSync('data/deep/baseline-fix.json') ? JSON.parse(fs.readFileSync('data/deep/baseline-fix.json', 'utf8')) : {};
for (const x of Object.values(r).filter((x) => !(x.quoteBaseline > 0) && !x.sigsCapped)) {
  if (out[x.pool]) continue;
  const G = g[x.pool]; const rec = { pool: x.pool };
  let before, last = null, pages = 0, lastPage = [];
  for (; pages < 40; pages++) { const s = await rpc('getSignaturesForAddress', [x.pool, { limit: 1000, ...(before ? { before } : {}) }]); if (!s) { rec.error = 'sigs failed'; break; } if (s.length) { last = s.at(-1); lastPage = s; } if (s.length < 1000) break; before = s.at(-1).signature; }
  if (!rec.error && !last) rec.error = 'no pool signatures';
  if (!rec.error) {
    const t = await rpc('getTransaction', [last.signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 1 }]);
    if (!t) rec.error = 'oldest tx unavailable';
    else {
      const keys = t.transaction.message.accountKeys.map((k) => k.pubkey || k);
      const get = (v) => { const ix = keys.indexOf(v); const e = (t.meta.postTokenBalances || []).find((b) => b.accountIndex === ix); return e ? Number(e.uiTokenAmount.uiAmountString) : null; };
      let q = get(G.quoteVault), b = get(G.baseVault);
      const migrate = (t.meta.logMessages || []).some((l) => /Instruction: Migrate/.test(l)) || keys.includes(PUMP);
      rec.sig = last.signature; rec.ts = t.blockTime; rec.migrate = migrate; rec.err = t.meta.err; rec.how = 'oldest transaction, post balances';
      if (migrate && !(q > 0 && b > 0) && pages < 39) { // vaults not in the creating transaction: first later transaction that has both, using its PRE balances (the state before it)
        const asc = lastPage.filter((x) => !x.err).reverse().slice(1, 9);
        for (const sg of asc) {
          const u = await rpc('getTransaction', [sg.signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 1 }]); if (!u) continue;
          const k2 = u.transaction.message.accountKeys.map((k) => k.pubkey || k);
          const val = (arr, v) => { const ix = k2.indexOf(v); const e = (u.meta[arr] || []).find((z) => z.accountIndex === ix); return e ? Number(e.uiTokenAmount.uiAmountString) : null; };
          const pq = val('preTokenBalances', G.quoteVault), pb = val('preTokenBalances', G.baseVault), aq = val('postTokenBalances', G.quoteVault), ab = val('postTokenBalances', G.baseVault);
          if (pq > 0 && pb > 0) { q = pq; b = pb; rec.how = 'pre-state of first later transaction ' + sg.signature.slice(0, 8); break; }
          if (aq > 0 && ab > 0) { q = aq; b = ab; rec.how = 'post-state of first later transaction ' + sg.signature.slice(0, 8); break; }
        }
      }
      rec.q = q; rec.b = b;
      rec.ok = !!(q > 0 && b > 0 && migrate && !t.meta.err);
      if (!rec.ok) rec.error = `q=${q} b=${b} migrate=${migrate}`;
    }
  }
  out[x.pool] = rec; console.log(x.pool.slice(0, 8), JSON.stringify(rec).slice(0, 200));
  fs.writeFileSync('data/deep/baseline-fix.json', JSON.stringify(out, null, 1));
}
