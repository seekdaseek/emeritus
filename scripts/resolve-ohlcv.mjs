// Resolve pools the chain audit left undetermined (and validate the method on pools the chain did resolve) with CoinGecko
// onchain pool OHLCV (GeckoTerminal API, currency=token => quote-token price per base token = SOL per token).
//
// Why price can stand in for the SOL reserve: a graduate's LP is burned, so no one can withdraw, and reserves move only by
// swaps along x*y=k. Then quote reserve Q = sqrt(k * p), so Q/Q0 = sqrt(p/p0). "Quote reserve <= 30% of migration value"
// is therefore "price <= 9% of migration price" (0.3^2). p0 = SOL per token at the migration tx, from chain vault balances.
// Fees added to the pool make this approximate; stated on the Method page.
//
// Coverage rule: a pool is classified only if hourly candles reach back to the hour of the migration. Hours with no
// candle had no trades (price unchanged), so a gap is not a coverage hole. The first crossing is the first candle whose LOW
// is at or under the line: hourly to find the hour, minute candles inside that hour for the time.
// Usage: node scripts/resolve-ohlcv.mjs [--set undetermined|crossed|all] [--limit N]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CG_BASE, CG_HEADERS } from './cgenv.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const argv = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SET = argv('--set', 'undetermined'), LIMIT = Number(argv('--limit', '100000')), GAP = Number(argv('--gap', '150'));
const COLLAPSE_FRAC = 0.3, PRICE_LINE = COLLAPSE_FRAC ** 2, LIVE_PRICE = 0.5 ** 2;
const API = CG_BASE + '/networks/solana/pools'; // CoinGecko onchain API, key from the local env file

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let nextAt = 0;
async function get(url) {
  for (let i = 0; i < 8; i++) {
    const at = Math.max(Date.now(), nextAt); nextAt = at + GAP; if (at > Date.now()) await sleep(at - Date.now());
    try {
      const r = await fetch(url, { headers: CG_HEADERS, signal: AbortSignal.timeout(30000) });
      if (r.status === 429) { nextAt = Date.now() + 5000 * (i + 1); continue; }
      if (r.status === 404) return { notfound: true };
      if (!r.ok) { await sleep(2000 * (i + 1)); continue; }
      return { list: (await r.json()).data.attributes.ohlcv_list }; // [ts, o, h, l, c, v], newest first
    } catch { await sleep(2000 * (i + 1)); }
  }
  return { error: 'api failed after retries' };
}
const candles = (pool, tf, before, limit) => get(`${API}/${pool}/ohlcv/${tf}?aggregate=1&before_timestamp=${before}&limit=${limit}&currency=token`);

async function resolve(rec) {
  const out = { pool: rec.pool, source: 'ohlcv', chainCls: rec.cls };
  if (!(rec.quoteBaseline > 0 && rec.baseBaseline > 0 && rec.migrationTs)) { out.status = 'unresolved'; out.reason = 'no migration baseline from chain'; return out; }
  const p0 = rec.quoteBaseline / rec.baseBaseline, line = PRICE_LINE * p0, liveLine = LIVE_PRICE * p0;
  const hourOf = Math.floor(rec.migrationTs / 3600) * 3600;
  const end = rec.at_ts + 3600;
  const h = await candles(rec.pool, 'hour', end, 1000);
  if (h.error) { out.status = 'unresolved'; out.reason = h.error; return out; }
  if (h.notfound || !h.list?.length) { out.status = 'unresolved'; out.reason = 'no candles'; return out; }
  let list = h.list;
  if (list.length >= 1000) { out.status = 'unresolved'; out.reason = 'more than 1000 hourly candles'; return out; }
  const hrs = list.filter((c) => c[0] >= hourOf && c[0] <= rec.at_ts).sort((a, b) => a[0] - b[0]);
  if (!hrs.length || hrs[0][0] > hourOf) { out.status = 'unresolved'; out.reason = 'candles do not reach the migration hour'; return out; }
  out.nHourly = hrs.length;
  out.minPriceFrac = Math.min(...hrs.map((c) => c[3])) / p0;
  const last = hrs.at(-1); out.horizonCloseFrac = last[4] / p0;
  const first = hrs.find((c) => c[3] <= line);
  if (!first) {
    out.crossed = false;
    if (last[4] >= liveLine) { out.status = 'resolved'; out.cls = 'still_live'; }
    else { out.status = 'unresolved'; out.reason = 'never crossed the line but ended between 50% and 30% of reserves'; }
    return out;
  }
  out.crossed = true;
  const m = await candles(rec.pool, 'minute', first[0] + 3600, 120);
  const mins = (m.list || []).filter((c) => c[0] >= first[0] && c[0] < first[0] + 3600).sort((a, b) => a[0] - b[0]);
  const mc = mins.find((c) => c[3] <= line);
  if (mc) { out.crossTs = Math.max(mc[0], rec.migrationTs); out.resolution = 'minute'; }
  else { out.crossTs = Math.max(first[0], rec.migrationTs); out.resolution = 'hour'; }
  out.crossHours = (out.crossTs - rec.migrationTs) / 3600;
  if (last[4] <= line) { out.status = 'resolved'; out.cls = 'dumped'; }
  else { out.status = 'unresolved'; out.reason = 'crossed the line but ended above it at the horizon'; }
  return out;
}

const deep = Object.values(JSON.parse(fs.readFileSync(path.join(ROOT, 'data/deep/results.json'), 'utf8')));
const pick = deep.filter((r) => SET === 'all' ? true : SET === 'crossed' ? r.crossed === true && r.cls !== 'undetermined' : SET === 'never' ? r.crossed === false && r.cls !== 'undetermined' : r.cls === 'undetermined');
const outFile = path.join(ROOT, argv('--out', 'data/deep/ohlcv.json'));
const done = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : {};
let n = 0;
for (const rec of pick) {
  if (n >= LIMIT) break;
  if (done[rec.pool] && done[rec.pool].reason !== 'api failed after retries') continue;
  n++;
  let o; try { o = await resolve(rec); } catch (e) { o = { pool: rec.pool, source: 'ohlcv', status: 'unresolved', reason: 'exception ' + e.message }; }
  o.set = rec.cls === 'undetermined' ? 'undetermined' : rec.crossed === false ? 'validation_never' : 'validation';
  if (rec.crossed && rec.crossTs) { o.chainCrossTs = rec.crossTs; o.chainCrossHours = rec.crossHours; o.chainCrossType = rec.crossType; }
  done[rec.pool] = o;
  if (n % 5 === 0) fs.writeFileSync(outFile, JSON.stringify(done));
  console.log(n, o.set, o.status, o.cls || o.reason, o.crossHours != null ? o.crossHours.toFixed(3) + 'h ' + o.resolution : '', o.chainCrossHours != null ? '| chain ' + o.chainCrossHours.toFixed(3) + 'h' : '');
}
fs.writeFileSync(outFile, JSON.stringify(done));
console.log('done', Object.keys(done).length);
