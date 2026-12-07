// Second source for post-migration liquidity pulls: CoinGecko onchain /pools/{pool}/liquidity_events (add / remove events).
// Usage: node scripts/liq-events.mjs [--set all]   Output: data/deep/liqevents.json (resumable)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CG_BASE, CG_HEADERS } from './cgenv.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let nextAt = 0; const GAP = 150;
async function get(url) {
  for (let i = 0; i < 8; i++) {
    const at = Math.max(Date.now(), nextAt); nextAt = at + GAP; if (at > Date.now()) await sleep(at - Date.now());
    try {
      const r = await fetch(url, { headers: CG_HEADERS, signal: AbortSignal.timeout(30000) });
      if (r.status === 429) { nextAt = Date.now() + 5000 * (i + 1); continue; }
      if (r.status === 404) return { data: [] };
      if (!r.ok) { await sleep(2000 * (i + 1)); continue; }
      return await r.json();
    } catch { await sleep(2000 * (i + 1)); }
  }
  return { error: 'api failed after retries' };
}
const deep = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/deep/results.json'), 'utf8'));
const outFile = path.join(ROOT, 'data/deep/liqevents.json');
const done = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : {};
let n = 0;
for (const rec of Object.values(deep)) {
  if (done[rec.pool] && !done[rec.pool].error) continue;
  const ev = []; let cursor = null, err = null;
  for (let page = 0; page < 20; page++) {
    const j = await get(`${CG_BASE}/networks/solana/pools/${rec.pool}/liquidity_events${cursor ? '?cursor=' + encodeURIComponent(cursor) : ''}`);
    if (j.error) { err = j.error; break; }
    for (const e of j.data || []) { const a = e.attributes; ev.push({ ts: Math.floor(Date.parse(a.block_timestamp) / 1000), kind: a.kind, quote: Number(a.quote_token_amount), tx: a.tx_hash }); }
    cursor = j.meta?.next_cursor; if (!cursor) break;
  }
  done[rec.pool] = { pool: rec.pool, events: ev, ...(err ? { error: err } : {}) };
  if (++n % 25 === 0) { fs.writeFileSync(outFile, JSON.stringify(done)); console.log(n); }
}
fs.writeFileSync(outFile, JSON.stringify(done)); console.log('done', Object.keys(done).length);
