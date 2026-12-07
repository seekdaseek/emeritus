// Step 1 label truth audit: classify sampled LaunchLedger pools from the chain.
// Usage: node scripts/audit-labels.mjs [--rpc URL] [--limit N]
// Input : data/audit/sample.json, data/audit/sample-checks.json (made by scripts/sample.sql)
// Output: data/audit/results.json (resumable cache, one record per pool)
//
// Per pool, from Solana RPC only:
//   graduate   : the LP mint's first transaction contains a pump.fun "Migrate" instruction
//   lp fate    : LP supply now vs pool.lp_supply, plus every Withdraw transaction touching the LP mint
//   reserves   : quote/base vault balance in the creation tx (baseline) and now
// Classification (thresholds are constants below, written in docs/AUDIT-LABELS.md):
//   withdrawn    a Withdraw tx removed >= WITHDRAW_FRAC of the quote vault, or all withdraws together removed that share of baseline
//   dumped       no qualifying withdraw, quote vault <= DUMP_QUOTE_FRAC of baseline AND base vault >= baseline base
//   still_live   quote vault >= LIVE_QUOTE_FRAC of baseline
//   undetermined anything else, or any call failed
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const argv = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const RPC = argv('--rpc', 'https://api.mainnet-beta.solana.com');
const LIMIT = Number(argv('--limit', '100000'));
const GAP_MS = Number(argv('--gap', '150'));

export const WITHDRAW_FRAC = 0.5;
export const DUMP_QUOTE_FRAC = 0.3;
export const LIVE_QUOTE_FRAC = 0.5;
const PUMPSWAP_ID = 'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA';
const WSOL = 'So11111111111111111111111111111111111111112';

const A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function bs58(b) {
  let n = 0n; for (const x of b) n = n * 256n + BigInt(x);
  let s = ''; while (n > 0n) { s = A[Number(n % 58n)] + s; n /= 58n; }
  for (const x of b) { if (x === 0) s = '1' + s; else break; }
  return s;
}

// PumpSwap Pool account: disc(8) bump(1) index(2) creator base quote lp_mint pool_base_vault pool_quote_vault lp_supply(8) coin_creator
export function parsePool(buf) {
  let o = 8; const bump = buf[o]; o += 1; const index = buf.readUInt16LE(o); o += 2;
  const k = () => { const s = bs58(buf.subarray(o, o + 32)); o += 32; return s; };
  const creator = k(), base = k(), quote = k(), lpMint = k(), baseVault = k(), quoteVault = k();
  const lpSupply = buf.readBigUInt64LE(o); o += 8;
  return { bump, index, creator, base, quote, lpMint, baseVault, quoteVault, lpSupply: lpSupply.toString() };
}

let last = 0;
async function rpc(method, params, tries = 6) {
  for (let i = 0; i < tries; i++) {
    const wait = last + GAP_MS - Date.now(); if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    try {
      const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(30000) });
      if (r.status === 429) { await new Promise((x) => setTimeout(x, 1500 * (i + 1))); continue; }
      const j = await r.json();
      if (j.error) { if (/rate|limit|too many/i.test(j.error.message || '')) { await new Promise((x) => setTimeout(x, 1500 * (i + 1))); continue; } return { error: j.error.message }; }
      return { result: j.result };
    } catch (e) { await new Promise((x) => setTimeout(x, 1000 * (i + 1))); }
  }
  return { error: 'rpc failed after retries' };
}

const vaultBal = (tx, vault, which) => {
  const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey || k);
  const idx = keys.indexOf(vault); if (idx < 0) return null;
  const arr = tx.meta?.[which === 'post' ? 'postTokenBalances' : 'preTokenBalances'] || [];
  const e = arr.find((x) => x.accountIndex === idx);
  return e ? Number(e.uiTokenAmount.amount) / 10 ** e.uiTokenAmount.decimals : null;
};

// Classification AT THE LABEL HORIZON (rec.quoteH/baseH = vault balances after the last tx at or before the
// label's own timestamp), never at today's state: a 30-day label must be judged against day 30.
export function classify(rec) {
  if (rec.quoteBaseline == null || rec.quoteBaseline <= 0) return { cls: 'undetermined', why: rec.errors[0] || 'no at-graduation baseline' };
  const wf = rec.maxWithdrawFracOfVault ?? 0;
  const wc = rec.withdrawnQuoteTotal != null ? rec.withdrawnQuoteTotal / rec.quoteBaseline : 0;
  if (wf >= WITHDRAW_FRAC || wc >= WITHDRAW_FRAC) return { cls: 'withdrawn', why: `withdraw tx(s) before horizon removed ${(Math.max(wf, wc) * 100).toFixed(0)}% of the quote side` };
  if (rec.quoteH == null) return { cls: 'undetermined', why: rec.horizonNote || rec.errors[0] || 'reserves at horizon unavailable' };
  const q = rec.quoteH / rec.quoteBaseline;
  if (q >= LIVE_QUOTE_FRAC) return { cls: 'still_live', why: `quote reserve at horizon ${(q * 100).toFixed(0)}% of at-graduation` };
  if (q <= DUMP_QUOTE_FRAC && rec.baseH != null && rec.baseBaseline != null && rec.baseH >= rec.baseBaseline) return { cls: 'dumped', why: `quote reserve ${(q * 100).toFixed(1)}% of baseline, base reserve x${(rec.baseH / rec.baseBaseline).toFixed(2)}, no withdraw >= ${WITHDRAW_FRAC * 100}%` };
  return { cls: 'undetermined', why: `quote ${(q * 100).toFixed(1)}% of baseline, base ${rec.baseBaseline ? (rec.baseH / rec.baseBaseline).toFixed(2) : '?'}x, no clear withdraw` };
}

// Vault balances after the last successful tx on the pool with blockTime <= tsH. Pages newest -> oldest.
async function reserveAt(pool, tsH, maxPages = 12) {
  let before; 
  for (let page = 0; page < maxPages; page++) {
    const r = await rpc('getSignaturesForAddress', [pool.pool, { limit: 1000, ...(before ? { before } : {}) }]);
    if (r.error) return { note: 'pool sigs: ' + r.error };
    if (!r.result.length) return { note: 'no pool tx at or before horizon' };
    const hit = r.result.find((s) => !s.err && s.blockTime <= tsH);
    if (hit) {
      const t = await rpc('getTransaction', [hit.signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 1 }]);
      if (t.error || !t.result) return { note: 'horizon tx unavailable' };
      return { quote: vaultBal(t.result, pool.quoteVault, 'post'), base: vaultBal(t.result, pool.baseVault, 'post'), ts: hit.blockTime, sig: hit.signature, pages: page + 1 };
    }
    before = r.result.at(-1).signature;
    if (r.result.length < 1000) return { note: 'pool has no tx at or before horizon' };
  }
  return { note: `pool too busy: horizon not reached in ${maxPages * 1000} signatures` };
}

async function auditPool(p) {
  const rec = { id: p.id, pool: p.pool_address, mint: p.base_mint, grp: p.grp, label: p.label, errors: [] };
  const acc = await rpc('getAccountInfo', [p.pool_address, { encoding: 'base64' }]);
  if (acc.error) { rec.errors.push('getAccountInfo: ' + acc.error); return rec; }
  if (!acc.result.value) { rec.poolGone = true; rec.errors.push('pool account does not exist'); return rec; }
  if (acc.result.value.owner !== PUMPSWAP_ID) { rec.errors.push('pool account not owned by PumpSwap'); return rec; }
  const pool = parsePool(Buffer.from(acc.result.value.data[0], 'base64'));
  Object.assign(rec, { creator: pool.creator, index: pool.index, lpMint: pool.lpMint, poolLpSupply: pool.lpSupply });

  const sup = await rpc('getTokenSupply', [pool.lpMint]);
  rec.lpSupplyNow = sup.error ? null : sup.result.value.amount;
  if (sup.error) rec.errors.push('lp supply: ' + sup.error);

  const [qn, bn, bsup] = [await rpc('getTokenAccountBalance', [pool.quoteVault]), await rpc('getTokenAccountBalance', [pool.baseVault]), await rpc('getTokenSupply', [pool.base])];
  rec.quoteNow = qn.error ? null : Number(qn.result.value.uiAmountString);
  rec.baseNow = bn.error ? null : Number(bn.result.value.uiAmountString);
  rec.baseSupply = bsup.error ? null : Number(bsup.result.value.uiAmountString);
  if (qn.error) rec.errors.push('quote vault: ' + qn.error);
  if (bn.error) rec.errors.push('base vault: ' + bn.error);
  rec.quoteIsSol = pool.quote === WSOL;

  const sigs = await rpc('getSignaturesForAddress', [pool.lpMint, { limit: 100 }]);
  if (sigs.error) { rec.errors.push('lp sigs: ' + sigs.error); return rec; }
  const list = sigs.result.filter((s) => !s.err).sort((a, b) => a.blockTime - b.blockTime);
  rec.lpTxCount = list.length; rec.lpTxCapped = sigs.result.length >= 100;
  if (!list.length) { rec.errors.push('no lp mint transactions found'); return rec; }

  const fetchTx = async (sig) => rpc('getTransaction', [sig, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 1 }]);
  const first = await fetchTx(list[0].signature);
  if (first.error || !first.result) { rec.errors.push('creation tx unavailable'); return rec; }
  const logs = first.result.meta?.logMessages || [];
  rec.creationTs = first.result.blockTime;
  rec.graduate = logs.some((l) => /Program log: Instruction: Migrate/.test(l));
  rec.createdByWithdraw = false;
  rec.lpBurnedInCreationTx = (first.result.meta?.innerInstructions || []).flatMap((g) => g.instructions).some((i) => i.parsed?.type === 'burn' || i.parsed?.type === 'burnChecked');
  rec.quoteBaseline = vaultBal(first.result, pool.quoteVault, 'post');
  rec.baseBaseline = vaultBal(first.result, pool.baseVault, 'post');

  rec.withdrawTxs = [];
  let wTotal = 0, wMax = 0;
  for (const s of list.slice(1, 16)) {
    const t = await fetchTx(s.signature);
    if (t.error || !t.result) { rec.errors.push('lp tx unavailable'); continue; }
    const lg = t.result.meta?.logMessages || [];
    if (lg.some((l) => /Program log: Instruction: Withdraw/.test(l))) {
      const pre = vaultBal(t.result, pool.quoteVault, 'pre'), post = vaultBal(t.result, pool.quoteVault, 'post');
      if (s.blockTime <= p.at_ts && pre != null && post != null && pre > 0) { const d = pre - post; wTotal += d; wMax = Math.max(wMax, d / pre); rec.withdrawTxs.push({ sig: s.signature, ts: s.blockTime, quote_removed: d, frac_of_vault: d / pre }); }
    }
  }
  if (list.length > 16) rec.errors.push('more than 15 post-creation LP txs, only first 15 inspected');
  rec.withdrawnQuoteTotal = wTotal; rec.maxWithdrawFracOfVault = wMax;
  const h = await reserveAt({ pool: p.pool_address, quoteVault: pool.quoteVault, baseVault: pool.baseVault }, p.at_ts);
  if (h.note) { rec.horizonNote = h.note; } else { rec.quoteH = h.quote; rec.baseH = h.base; rec.horizonTxTs = h.ts; rec.horizonTxSig = h.sig; rec.horizonPages = h.pages; }
  rec.horizonTs = p.at_ts;
  return rec;
}

const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/audit/sample.json'), 'utf8'));
const outFile = path.join(ROOT, 'data/audit/results.json');
const done = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : {};
if (import.meta.url === `file://${process.argv[1]}`) {
  let n = 0;
  for (const p of sample) {
    if (done[p.id] && !done[p.id].errors.some((e) => /rpc failed/.test(e))) continue;
    if (n++ >= LIMIT) break;
    p.at_ts = JSON.parse(p.evidence).at_ts; const rec = await auditPool(p);
    const c = classify(rec); rec.cls = c.cls; rec.why = c.why;
    done[p.id] = rec;
    fs.writeFileSync(outFile, JSON.stringify(done));
    console.log(n, p.grp, p.label, rec.cls, '|', rec.why, rec.errors.length ? '| ERR ' + rec.errors[0] : '');
  }
}
