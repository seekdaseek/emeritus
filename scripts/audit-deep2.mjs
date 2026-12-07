// Chain pass 2 over the same proven-graduate sample. Reuses pass 1 (data/deep/results.json) for the migration baseline,
// signature, label timestamp and LP-mint facts, and measures, for every pool, from chain reserves:
//   price line:   p = quote/base <= PRICE_FRAC x p0 (p0 = quote/base in the migration tx)   <- headline definition
//   reserve line: quote reserve <= 30% of its migration value                                <- "exit liquidity left"
// Fixes over pass 1:
//   1. everything is bounded by the label's horizon (pass 1 let its last scan point be TODAY's reserve);
//   2. a sample point needs BOTH vault balances (pass 1 accepted a transaction with no base-vault entry, which made
//      the classifier read the base side as 0).
// First crossings come from a coarse scan (indexes 0, 8*4^k, midpoint, horizon) plus bisection to <=300 s; a dip that
// recovers between scan points can be missed (stated in the method). Output: data/deep/chain2.json (resumable).
// Usage: node scripts/audit-deep2.mjs [--workers 3] [--txgap 850]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const argv = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const WORKERS = Number(argv('--workers', '3')), RPC = argv('--rpc', 'https://api.mainnet-beta.solana.com');
const MAXP = 40, RESERVE_FRAC = 0.3, PRICE_FRAC = RESERVE_FRAC ** 2;
const GAPS = { getTransaction: Number(argv('--txgap', '850')) }; const GAP = 120;
const nextSlotBy = {}; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function rpc(method, params, tries = 7) {
  for (let i = 0; i < tries; i++) {
    const gp = GAPS[method] ?? GAP; const slot = Math.max(Date.now(), nextSlotBy[method] || 0); nextSlotBy[method] = slot + gp; if (slot > Date.now()) await sleep(slot - Date.now());
    try {
      const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(40000) });
      if (r.status === 429) { nextSlotBy[method] = Date.now() + 3000 * (i + 1); continue; }
      const j = await r.json();
      if (j.error) { if (/rate|limit|too many|long-term storage|try again/i.test(j.error.message || '')) { nextSlotBy[method] = Date.now() + 3000 * (i + 1); await sleep(1500 * (i + 1)); continue; } return { error: j.error.message }; }
      return { result: j.result };
    } catch { await sleep(1000 * (i + 1)); }
  }
  return { error: 'rpc failed after retries' };
}
const getTx = (sig) => rpc('getTransaction', [sig, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 1 }]);
const bal = (tx, v) => {
  const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey || k); const idx = keys.indexOf(v); if (idx < 0) return null;
  const e = (tx.meta?.postTokenBalances || []).find((x) => x.accountIndex === idx); return e ? Number(e.uiTokenAmount.uiAmountString) : null;
};

async function pass2(v1, g) {
  const rec = { pool: v1.pool, errors: [], at_ts: v1.at_ts };
  if (!(v1.quoteBaseline > 0 && v1.baseBaseline > 0 && v1.migrationSig)) { rec.errors.push('no pass-1 baseline'); return rec; }
  const q0 = v1.quoteBaseline, b0 = v1.baseBaseline, p0 = q0 / b0;
  let all = [], before, capped = false;
  for (let page = 0; page < MAXP; page++) {
    const r = await rpc('getSignaturesForAddress', [v1.pool, { limit: 1000, ...(before ? { before } : {}) }]);
    if (r.error) { rec.errors.push('pool sigs: ' + r.error); return rec; }
    all.push(...r.result); if (r.result.length < 1000) break; before = r.result.at(-1).signature;
    if (page === MAXP - 1) capped = true;
  }
  if (capped) { rec.errors.push(`pool too busy: more than ${MAXP * 1000} signatures`); rec.sigsCapped = true; return rec; }
  let S = all.filter((s) => !s.err && s.blockTime).reverse();
  const mi = S.findIndex((x) => x.signature === v1.migrationSig);
  S = mi >= 0 ? S.slice(mi + 1) : S.filter((x) => x.blockTime > v1.migrationTs);
  let hi = -1; for (let i = 0; i < S.length; i++) if (S[i].blockTime <= v1.at_ts) hi = i; else break; // last tx at or before the horizon
  rec.nSigsToHorizon = hi + 1; rec.nSigsAll = S.length;
  if (hi < 0) { rec.errors.push('no pool tx before horizon'); return rec; }
  S = S.slice(0, hi + 1);

  const cache = new Map();
  const at = async (i) => { // reserves after tx i, stepping to neighbours until both vaults are present
    for (const j of [i, i + 1, i - 1, i + 2, i - 2]) {
      if (j < 0 || j >= S.length) continue;
      if (cache.has(j)) return { i: j, ...cache.get(j) };
      const t = await getTx(S[j].signature); if (t.error || !t.result) continue;
      const q = bal(t.result, g.quoteVault), b = bal(t.result, g.baseVault); if (!(q != null && b > 0)) continue;
      const val = { q, b, logs: t.result.meta?.logMessages || [] }; cache.set(j, val); return { i: j, ...val };
    }
    return null;
  };
  const h = await at(S.length - 1);
  if (!h) { rec.errors.push('reserves at horizon unavailable'); return rec; }
  rec.horizonTs = S[h.i].blockTime; rec.qH = h.q; rec.bH = h.b; rec.priceFracH = (h.q / h.b) / p0; rec.reserveFracH = h.q / q0; rec.kFracH = (h.q * h.b) / (q0 * b0);

  const pts = new Set([0, S.length - 1]); for (let k = 8; k < S.length; k *= 4) pts.add(k); pts.add(Math.round((S.length - 1) / 2));
  const idxs = [...pts].filter((x) => x >= 0 && x < S.length).sort((a, b) => a - b);
  const meas = []; // {i, ts, price, reserve}
  for (const i of idxs) { const r = await at(i); if (r) meas.push({ i: r.i, price: (r.q / r.b) / p0, reserve: r.q / q0 }); }
  const first = async (key, line) => {
    const m = [...new Map(meas.map((x) => [x.i, x])).values()].sort((a, b) => a.i - b.i);
    const hit = m.find((x) => x[key] <= line); if (!hit) return { crossed: false };
    let a = -1; for (const x of m) { if (x.i >= hit.i) break; a = x.i; } let b = hit.i;
    while (b - a > 1 && (a < 0 || S[b].blockTime - S[a].blockTime > 300)) {
      const mid = a < 0 ? Math.floor(b / 2) : (a + b) >> 1; const r = await at(mid); if (!r) break;
      const val = key === 'price' ? (r.q / r.b) / p0 : r.q / q0; meas.push({ i: r.i, price: (r.q / r.b) / p0, reserve: r.q / q0 });
      if (val <= line) b = Math.min(b, r.i); else a = Math.max(a, r.i);
      if (r.i <= a && r.i >= b) break; if (b - a <= 1) break;
    }
    const x = await at(b); const lg = x ? x.logs : [];
    return { crossed: true, ts: S[b].blockTime, sig: S[b].signature, hours: (S[b].blockTime - v1.migrationTs) / 3600, type: lg.some((l) => /Instruction: Withdraw/.test(l)) ? 'withdraw' : lg.some((l) => /Instruction: Sell/.test(l)) ? 'sell' : lg.some((l) => /Instruction: Buy/.test(l)) ? 'buy' : 'other' };
  };
  rec.price = await first('price', PRICE_FRAC);
  rec.reserve = await first('reserve', RESERVE_FRAC);
  rec.minPriceSeen = Math.min(...meas.map((x) => x.price)); rec.minReserveSeen = Math.min(...meas.map((x) => x.reserve));
  return rec;
}

const grads = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/graduates.json'), 'utf8'));
const v1 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/deep/results.json'), 'utf8'));
const pools = Object.values(v1);
const outFile = path.join(ROOT, 'data/deep/chain2.json');
const done = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : {};
let cursor = 0, finished = 0;
async function worker() {
  while (cursor < pools.length) {
    const p = pools[cursor++]; const d = done[p.pool];
    if (d && !d.errors.some((e) => /rpc failed|exception/.test(e))) continue;
    let rec; try { rec = await pass2(p, grads[p.pool]); } catch (e) { rec = { pool: p.pool, errors: ['exception ' + e.message] }; }
    done[p.pool] = rec; finished++;
    if (finished % 5 === 0) fs.writeFileSync(outFile, JSON.stringify(done));
    console.log(finished, rec.price ? `price ${rec.price.crossed ? rec.price.hours.toFixed(2) + 'h ' + rec.price.type : 'never'} | reserve ${rec.reserve.crossed ? rec.reserve.hours.toFixed(2) + 'h' : 'never'}` : 'n/a', rec.errors[0] || '');
  }
}
if (import.meta.url === `file://${process.argv[1]}`) { await Promise.all(Array.from({ length: WORKERS }, worker)); fs.writeFileSync(outFile, JSON.stringify(done)); console.log('done', Object.keys(done).length); }
