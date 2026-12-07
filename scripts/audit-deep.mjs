// Deep chain audit of a random sample of proven graduates (see scripts/flag-graduates.mjs).
// Usage: node scripts/audit-deep.mjs [--n 1000] [--workers 4] [--gap 120]
// Output: data/deep/results.json (resumable). Per pool:
//   - baseline reserves from the migration transaction (first transaction on the LP mint)
//   - every successful pool signature (cap MAXP pages of 1000)
//   - reserves after the last tx at or before the 30-day label's timestamp
//   - first crossing of quote reserve <= COLLAPSE_FRAC x baseline, located by a coarse scan plus bisection over the
//     transaction list (a dip that recovers between scan points can be missed; stated in the method), and the type of
//     the crossing transaction (Sell / Buy / Withdraw) read from its logs
//   - Withdraw transactions on the LP mint dated before the label's timestamp
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classify } from './audit-labels.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const argv = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const N = Number(argv('--n', '1000')), WORKERS = Number(argv('--workers', '4')), GAP = Number(argv('--gap', '120'));
const RPC = argv('--rpc', 'https://api.mainnet-beta.solana.com');
const MAXP = 40, COLLAPSE_FRAC = 0.3;
const WSOL = 'So11111111111111111111111111111111111111112';

const nextSlotBy = {}; const GAPS = { getTransaction: Number(argv('--txgap', '320')) };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
const vault = (tx, v) => {
  const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey || k); const idx = keys.indexOf(v); if (idx < 0) return null;
  const e = (tx.meta?.postTokenBalances || []).find((x) => x.accountIndex === idx); return e ? Number(e.uiTokenAmount.uiAmountString) : null;
};
const vaultPre = (tx, v) => {
  const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey || k); const idx = keys.indexOf(v); if (idx < 0) return null;
  const e = (tx.meta?.preTokenBalances || []).find((x) => x.accountIndex === idx); return e ? Number(e.uiTokenAmount.uiAmountString) : null;
};

async function deep(p, g) {
  const rec = { pool: p.pool, mint: p.mint, label: p.label, errors: [], at_ts: p.at_ts };
  // LP mint history: creation + any withdraw
  const ls = await rpc('getSignaturesForAddress', [g.lpMint, { limit: 100 }]);
  if (ls.error) { rec.errors.push('lp sigs: ' + ls.error); return rec; }
  const lp = ls.result.filter((s) => !s.err).sort((a, b) => a.blockTime - b.blockTime);
  if (!lp.length) { rec.errors.push('no lp mint txs'); return rec; }
  rec.lpTxCount = lp.length;
  const c = await getTx(lp[0].signature);
  if (c.error || !c.result) { rec.errors.push('creation tx unavailable'); return rec; }
  rec.migrationTs = c.result.blockTime; rec.migrationSig = lp[0].signature;
  rec.quoteBaseline = vault(c.result, g.quoteVault); rec.baseBaseline = vault(c.result, g.baseVault);
  if (!(rec.quoteBaseline > 0)) { rec.errors.push('no baseline'); return rec; }
  let wTotal = 0, wMax = 0; rec.withdrawTxs = [];
  for (const s of lp.slice(1, 21)) {
    const t = await getTx(s.signature); if (t.error || !t.result) { rec.errors.push('lp tx unavailable'); continue; }
    if ((t.result.meta?.logMessages || []).some((l) => /Program log: Instruction: Withdraw/.test(l))) {
      const pre = vaultPre(t.result, g.quoteVault), post = vault(t.result, g.quoteVault);
      if (s.blockTime <= p.at_ts && pre > 0 && post != null) { const d = pre - post; wTotal += d; wMax = Math.max(wMax, d / pre); rec.withdrawTxs.push({ sig: s.signature, ts: s.blockTime, quote_removed: d, frac: d / pre }); }
    }
  }
  rec.withdrawnQuoteTotal = wTotal; rec.maxWithdrawFracOfVault = wMax;

  // all pool signatures, newest -> oldest
  let all = [], before, capped = false;
  for (let page = 0; page < MAXP; page++) {
    const r = await rpc('getSignaturesForAddress', [p.pool, { limit: 1000, ...(before ? { before } : {}) }]);
    if (r.error) { rec.errors.push('pool sigs: ' + r.error); return rec; }
    all.push(...r.result); if (r.result.length < 1000) break; before = r.result.at(-1).signature;
    if (page === MAXP - 1) capped = true;
  }
  let S = all.filter((s) => !s.err && s.blockTime).reverse(); // ascending
  const mi = S.findIndex((x) => x.signature === rec.migrationSig);
  S = mi >= 0 ? S.slice(mi + 1) : S.filter((x) => x.blockTime > rec.migrationTs); // only transactions after the migration itself
  rec.nSigs = S.length; rec.sigsCapped = capped;
  if (capped) { rec.horizonNote = `pool too busy: more than ${MAXP * 1000} signatures`; rec.crossNote = rec.horizonNote; return rec; }
  if (!S.length) { rec.errors.push('no pool txs'); return rec; }

  const cache = new Map();
  const quoteAt = async (i) => { // reserve after tx i; tolerate unavailable txs by stepping to neighbours
    for (const j of [i, i + 1, i - 1, i + 2]) {
      if (j < 0 || j >= S.length) continue;
      if (cache.has(j)) return { i: j, ...cache.get(j) };
      const t = await getTx(S[j].signature); if (t.error || !t.result) continue;
      const v = { q: vault(t.result, g.quoteVault), b: vault(t.result, g.baseVault), logs: (t.result.meta?.logMessages || []) };
      cache.set(j, v); return { i: j, ...v };
    }
    return null;
  };
  // horizon reserve
  let hi = -1; for (let i = 0; i < S.length; i++) if (S[i].blockTime <= p.at_ts) hi = i; else break;
  if (hi >= 0) { const h = await quoteAt(hi); if (h) { rec.quoteH = h.q; rec.baseH = h.b; rec.horizonTxTs = S[h.i].blockTime; } else rec.horizonNote = 'horizon tx unavailable'; } else rec.horizonNote = 'no pool tx before horizon';
  // final reserve
  // first crossing
  const thr = COLLAPSE_FRAC * rec.quoteBaseline;
  const pts = new Set([0, S.length - 1]); for (let k = 8; k < S.length; k *= 4) pts.add(k); pts.add(Math.round((S.length - 1) / 2));
  const idxs = [...pts].filter((x) => x >= 0 && x < S.length).sort((a, b) => a - b);
  let lo = -1, hiI = -1, minQ = Infinity;
  for (const i of idxs) {
    const r = await quoteAt(i); if (!r || r.q == null) continue; minQ = Math.min(minQ, r.q);
    if (r.q <= thr) { hiI = r.i; break; } else lo = r.i;
  }
  rec.minQuoteSeenFrac = isFinite(minQ) ? minQ / rec.quoteBaseline : null;
  if (hiI < 0) { rec.crossed = false; }
  else {
    let a = lo, b = hiI; // reserve at a > thr (or a=-1: baseline), at b <= thr
    while (b - a > 1 && (a < 0 || S[b].blockTime - S[a].blockTime > 300)) { const m = (a + b) >> 1; const r = await quoteAt(m); if (!r || r.q == null) break; if (r.q <= thr) b = Math.min(b, r.i); else a = Math.max(a, r.i); if (r.i === a && r.i === b) break; }
    const x = await quoteAt(b);
    rec.crossed = true; rec.crossTs = S[b].blockTime; rec.crossSig = S[b].signature; rec.crossIndex = b;
    rec.crossHours = (rec.crossTs - rec.migrationTs) / 3600;
    const lg = x ? x.logs : []; rec.crossType = lg.some((l) => /Instruction: Withdraw/.test(l)) ? 'withdraw' : lg.some((l) => /Instruction: Sell/.test(l)) ? 'sell' : lg.some((l) => /Instruction: Buy/.test(l)) ? 'buy' : 'other';
  }
  return rec;
}

const grads = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/graduates.json'), 'utf8'));
const rows = fs.readFileSync(path.join(ROOT, 'data/pools30.csv'), 'utf8').trim().split('\n').slice(1).map((l) => l.split(','));
const pool = rows.filter((r) => grads[r[1]]?.g && grads[r[1]].quote === WSOL && grads[r[1]].base)
  .map((r) => ({ id: Number(r[0]), pool: r[1], mint: r[2], label: r[6], at_ts: Number(r[7]), h: (Number(r[0]) * 2654435761) % 1000003 }))
  .sort((a, b) => a.h - b.h).slice(0, N);
fs.mkdirSync(path.join(ROOT, 'data/deep'), { recursive: true });
const outFile = path.join(ROOT, 'data/deep/results.json');
const done = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : {};
let cursor = 0, finished = 0;
async function worker() {
  while (cursor < pool.length) {
    const p = pool[cursor++]; if (done[p.pool] && !done[p.pool].errors.some((e) => /rpc failed/.test(e))) continue;
    let rec; try { rec = await deep(p, grads[p.pool]); } catch (e) { rec = { pool: p.pool, label: p.label, errors: ['exception ' + e.message] }; }
    const c = classify({ ...rec, quoteH: rec.quoteH, baseH: rec.baseH }); rec.cls = c.cls; rec.why = c.why;
    done[p.pool] = rec; finished++;
    if (finished % 5 === 0) fs.writeFileSync(outFile, JSON.stringify(done));
    console.log(finished, p.label, rec.cls, rec.crossed ? `cross ${rec.crossHours.toFixed(1)}h ${rec.crossType}` : rec.crossed === false ? 'never' : 'n/a', rec.errors.length ? '| ' + rec.errors[0] : '');
  }
}
if (import.meta.url === `file://${process.argv[1]}`) { await Promise.all(Array.from({ length: WORKERS }, worker)); fs.writeFileSync(outFile, JSON.stringify(done)); console.log('done', Object.keys(done).length); }
