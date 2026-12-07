// Marks every PumpSwap pool in data/pools30.csv as graduate / not graduate from the pool account alone.
// A pump.fun migration creates the pool with creator = PDA(["pool-authority", mint]) of the pump program
// (6EF8rrec...). Only the pump program can sign for that address, so creator == PDA proves the pool was created by pump.fun.
// Needs @solana/web3.js (PublicKey only); path via WEB3_FROM. Output: data/graduates.json {pool: {g, idx, creator, lpSupply, gone}}
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePool } from './audit-labels.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(process.env.WEB3_FROM || '/Volumes/D/specula/package.json');
const { PublicKey } = require('@solana/web3.js');
const PUMP = new PublicKey('6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P');
const PUMPSWAP_ID = 'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA';
const RPC = 'https://api.mainnet-beta.solana.com';
const rows = fs.readFileSync(path.join(ROOT, 'data/pools30.csv'), 'utf8').trim().split('\n').slice(1).map((l) => l.split(','));
const outFile = path.join(ROOT, 'data/graduates.json');
const out = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : {};
const todo = rows.filter((r) => !(r[1] in out));
for (let i = 0; i < todo.length; i += 100) {
  const batch = todo.slice(i, i + 100);
  let res;
  for (let t = 0; t < 6 && !res; t++) {
    try {
      const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getMultipleAccounts', params: [batch.map((b) => b[1]), { encoding: 'base64' }] }) });
      if (r.status === 429) { await new Promise((x) => setTimeout(x, 2000 * (t + 1))); continue; }
      const j = await r.json(); if (j.result) res = j.result.value; else await new Promise((x) => setTimeout(x, 2000));
    } catch { await new Promise((x) => setTimeout(x, 2000)); }
  }
  if (!res) { console.log('batch failed at', i); continue; }
  batch.forEach((b, k) => {
    const v = res[k];
    if (!v) { out[b[1]] = { gone: true }; return; }
    if (v.owner !== PUMPSWAP_ID) { out[b[1]] = { notPumpswap: true }; return; }
    const p = parsePool(Buffer.from(v.data[0], 'base64'));
    let pda = null; try { pda = PublicKey.findProgramAddressSync([Buffer.from('pool-authority'), new PublicKey(b[2]).toBuffer()], PUMP)[0].toBase58(); } catch {}
    out[b[1]] = { g: pda === p.creator, base: p.base === b[2], idx: p.index, creator: p.creator, lpMint: p.lpMint, lpSupply: p.lpSupply, quoteVault: p.quoteVault, baseVault: p.baseVault, quote: p.quote };
  });
  if ((i / 100) % 20 === 0) { fs.writeFileSync(outFile, JSON.stringify(out)); console.log(i, '/', todo.length); }
  await new Promise((x) => setTimeout(x, 250));
}
fs.writeFileSync(outFile, JSON.stringify(out));
console.log('done', Object.keys(out).length);
