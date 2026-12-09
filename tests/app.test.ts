import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parsePools } from '../lib/cg.ts';
import { barChart, histChart, weeklyChart } from '../lib/charts.ts';
import { lookup } from '../lib/lookup.ts';
import * as Live from '../lib/live.ts';
import { b58decode, b58encode, migrationAuthority, PUMPSWAP_ID, WSOL } from '../lib/chain.ts';
import { pickCohort, cardSvg, cardPng, xPost } from '../lib/cards.ts';
import { md } from '../lib/html.ts';

const fx = (n: string) => JSON.parse(fs.readFileSync(new URL('./fixtures/' + n, import.meta.url), 'utf8'));
const tables = JSON.parse(fs.readFileSync(new URL('../server/data/tables.json', import.meta.url), 'utf8'));

// A PumpSwap pool account buffer for a mint, created by `creator`.
function poolBuf(mint: string, creator: string, lp = 'LPmint11111111111111111111111111111111111111', qv = 'QV111111111111111111111111111111111111111111', bv = 'BV111111111111111111111111111111111111111111') {
  const b = new Uint8Array(301); let o = 11;
  const put = (a: string) => { b.set(b58decode(a), o); o += 32; };
  put(creator); put(mint); put(WSOL); put(lp); put(bv); put(qv); return Buffer.from(b).toString('base64');
}
const pad = (s: string) => b58encode(Uint8Array.from({ length: 32 }, (_, i) => (s.charCodeAt(i % s.length) + i) % 256));
const MINT = 'uNMMbwMagM2nvVFx8K1efKM8Gvh2LiisQxj64a5pump';

test('CoinGecko response parsing on a recorded fixture', () => {
  const p = parsePools(fx('cg-new-pools.json')); assert.equal(p.length, 6);
  assert.ok(p.every((x) => x.pool && x.dex && x.baseMint)); assert.ok(p[0].createdAt && p[0].createdAt > 1.7e9); assert.ok(p.every((x) => typeof x.reserveUsd === 'number'));
  const t = parsePools(fx('cg-token-pools.json')); assert.deepEqual(t.map((x) => x.dex).sort(), ['pump-fun', 'pumpswap']);
});

test('every chart carries the CoinGecko attribution link inside the SVG', () => {
  const charts = [barChart('t', [{ label: 'a', p: 0.5, lo: 0.4, hi: 0.6, n: 10 }]), histChart('t', [{ label: 'a', k: 3 }]), weeklyChart('t', [{ label: '2026-08-03', p: 0.5, n: 4 }])];
  for (const c of charts) { assert.match(c, /<svg[^>]*>.*Data provided by CoinGecko.*<\/svg>/s); assert.match(c, /href="https:\/\/www\.coingecko\.com"/); }
  assert.match(barChart('x<script>', []), /x&lt;script&gt;/); // titles are escaped
});

test('lookup: invalid input never reaches the network', async () => {
  let calls = 0; const r = await lookup('not an address <b>', { archive: () => undefined, rpc: async () => { calls++; }, cgTokenPools: async () => { calls++; return []; }, tables });
  assert.equal(r.valid, false); assert.equal(calls, 0);
});
test('lookup: archived graduate gets outcome, cohort odds and chain facts', async () => {
  const pool = 'PoolAddr1111111111111111111111111111111111';
  const rpc = async (m: string, p: any[]) => {
    if (m === 'getAccountInfo' && p[0] === pool) return { value: { owner: PUMPSWAP_ID, data: [poolBuf(MINT, migrationAuthority(MINT)), 'base64'] } };
    if (m === 'getAccountInfo') return { value: { data: { parsed: { info: { mintAuthority: null, freezeAuthority: null } } } } };
    if (m === 'getTokenSupply') return { value: { amount: '0' } };
    if (m === 'getTokenAccountBalance') return { value: { uiAmountString: '0.77' } };
  };
  const r = await lookup(MINT, { archive: () => ({ pool, created_ts: Date.parse('2026-09-05T00:47:59Z') / 1000, t0_liq: 12000, label30: 'liquidity_collapsed', label7: 'liquidity_collapsed' }), rpc, cgTokenPools: async () => [], tables });
  assert.equal(r.graduate, true); assert.equal(r.in_archive, true); assert.equal(r.outcome_so_far['30d'].label, 'liquidity_collapsed');
  assert.match(r.chain.lp_status, /burned at migration/); assert.equal(r.chain.mint_authority, 'revoked'); assert.equal(r.chain.quote_sol_now, 0.77);
  assert.ok(r.cohort_odds && r.cohort_odds.decided > 0 && r.cohort_odds.week === '2026-08-31');
});
test('lookup: a pool made directly (creator is not the authority) is not called a graduate', async () => {
  const pool = 'PoolAddr2222222222222222222222222222222222';
  const rpc = async (m: string, p: any[]) => (m === 'getAccountInfo' && p[0] === pool ? { value: { owner: PUMPSWAP_ID, data: [poolBuf(MINT, pad('creator')), 'base64'] } } : m === 'getTokenSupply' ? { value: { amount: '5' } } : m === 'getTokenAccountBalance' ? { value: { uiAmountString: '1' } } : { value: null });
  const r = await lookup(MINT, { archive: () => ({ pool, created_ts: 1790000000, t0_liq: 9000, label30: 'lp_removed' }), rpc, cgTokenPools: async () => [], tables });
  assert.equal(r.graduate, false); assert.equal(r.cohort_odds, undefined); assert.match(r.message, /Not a pump\.fun graduate/); assert.match(r.chain.lp_status, /can be withdrawn/);
});
test('lookup: a failing RPC gives a partial answer, not an exception', async () => {
  const r = await lookup(MINT, { archive: () => ({ pool: 'P'.repeat(40), created_ts: 1790000000, t0_liq: 9000, label30: 'inactive' }), rpc: async () => { throw new Error('boom'); }, cgTokenPools: async () => [], tables });
  assert.ok(r.errors.some((e: string) => /boom/.test(e))); assert.equal(r.outcome_so_far['30d'].label, 'inactive');
});

test('live tracker: admits proven graduates only, marks sold off at 9% of the first price, view carries no raw CoinGecko values', async () => {
  const pools = parsePools(fx('cg-new-pools.json')).map((p) => ({ ...p, dex: 'pumpswap', createdAt: 1_796_000_000 }));
  const [g, n] = [pools[0], pools[1]]; let sol = 80;
  const rpc = async (m: string, p: any[]) => {
    if (m === 'getAccountInfo') return { value: { owner: PUMPSWAP_ID, data: [poolBuf(p[0] === g.pool ? g.baseMint! : n.baseMint!, p[0] === g.pool ? migrationAuthority(g.baseMint!) : pad('someone'), 'LP', p[0] === g.pool ? pad('qv-g') : pad('qv-n')), 'base64'] } };
    if (m === 'getTokenAccountBalance') return { value: { uiAmountString: String(p[0] === pad('qv-g') ? sol : p[0] === 'BV111111111111111111111111111111111111111111' ? 4000 / sol : 50) } }; // constant product k = 4000
  };
  const s: Live.LiveState = { pools: {}, updated: 0 }; let now = 1_796_000_100_000;
  const d = { cg: { newPools: async (page: number) => (page === 1 ? [g, n] : []), poolsMulti: async () => [] }, rpc, now: () => now };
  assert.equal(await Live.discover(s, d, 1), 1); assert.ok(s.pools[g.pool] && !s.pools[n.pool]);
  assert.equal(s.pools[g.pool].baseline_sol, 80);
  sol = 39; now += 3600_000; await Live.refresh(s, d); assert.equal(s.pools[g.pool].last!.status, 'shrinking');
  sol = 23; now += 3600_000; await Live.refresh(s, d); assert.equal(s.pools[g.pool].last!.status, 'sold_off'); assert.ok(s.pools[g.pool].sold_off_at);
  const v = Live.view(s, now / 1000); assert.equal(v.pools[0].status, 'sold_off'); assert.equal(v.pools[0].sol_remaining_pct, 29); assert.equal(v.pools[0].hours_to_sold_off, 2);
  assert.ok(!JSON.stringify(v).includes('reserve'));
  assert.equal(Live.statusPrice(1, 0.09), 'sold_off'); assert.equal(Live.statusPrice(1, 0.1), 'shrinking'); assert.equal(Live.statusPrice(1, 0.25), 'holding'); assert.equal(Live.statusPrice(0, 1), 'unknown');
  assert.equal(Live.statusChain(100, 30), 'sold_off'); assert.equal(Live.statusChain(100, 31), 'shrinking'); assert.equal(Live.statusChain(100, 50), 'holding'); assert.equal(Live.statusChain(0, 5), 'unknown');
});

test('share card: cohort choice, PNG renders, attribution and source on the card', () => {
  const weekly = [{ week: '2026-10-05', decided7: 300, sold_off7: { p: 0.9, lo: 0.86, hi: 0.93 } }, { week: '2026-11-30', decided7: 400, sold_off7: { p: 0.5, lo: 0.4, hi: 0.6 } }, { week: '2026-11-16', decided7: 20, sold_off7: { p: 0.7, lo: 0.4, hi: 0.9 } }];
  const c = pickCohort(weekly, Date.parse('2026-12-07T00:00:00Z') / 1000); assert.equal(c!.week, '2026-10-05'); // 11-30 not yet 14 days old, 11-16 too small
  assert.match(cardSvg(c), /Data provided by CoinGecko/); assert.match(cardSvg(c), /90%/); assert.match(xPost(c), /Data provided by CoinGecko/); assert.doesNotMatch(xPost(c), /Sold into/); assert.match(xPost(c, true), /Sold into, not pulled/);
  const png = cardPng(c); assert.equal(Buffer.from(png.subarray(1, 4)).toString(), 'PNG'); assert.ok(png.length > 5000);
  assert.equal(pickCohort([], 1), null);
});

test('markdown renderer escapes HTML and builds tables', () => {
  const h = md('# T\n\n| a | b |\n|---|---|\n| 1 | <img src=x> |\n\n- **x** `y`'); assert.match(h, /<h2>T<\/h2>/); assert.match(h, /<td>1<\/td>/); assert.doesNotMatch(h, /<img/); assert.match(h, /<strong>x<\/strong>/);
});

// --- HTTP: pages carry attribution, API leaks no raw rows ---
process.env.LIVE = '0';
// Hermetic data dir: the shipped tables.json and archive, but never the machine's own live.json (a deployed box has real live pools in it).
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emeritus-test-'));
for (const f of ['tables.json', 'index.json']) { const src = new URL('../server/data/' + f, import.meta.url); if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dataDir, f)); }
process.env.EMERITUS_DATA = dataDir;
const { server, limited, pruneHits } = await import('../server/server.ts');
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${(server.address() as any).port}`;
after(() => { server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

test('every page has the attribution link and each inline chart has it inside the SVG', async () => {
  for (const p of ['/', '/lookup', '/live', '/method', '/widget']) {
    const r = await fetch(base + p); assert.equal(r.status, 200, p); const h = await r.text();
    assert.match(h, /Data provided by CoinGecko/, p); assert.match(h, /coingecko\.com"/, p);
    for (const svg of h.match(/<svg class="chart".*?<\/svg>/gs) || []) assert.match(svg, /Data provided by CoinGecko/, p + ' chart');
  }
});
test('headline is empty until the 1,000 sample is complete, and never invented', async () => {
  const h = await (await fetch(base + '/')).text();
  if (!tables.sample.complete) { assert.match(h, /Headline pending/); assert.equal(tables.headline, null); } else assert.ok(tables.headline.count > 0);
});
test('owner-free endpoints leak no raw rows: no pool or mint addresses in /api/tables, /api/live, /health, pages', async () => {
  const addr = /\b[1-9A-HJ-NP-Za-km-z]{43,44}\b/; // 43-44 char base58: a mint or pool; program ids are only in docs, not in these bodies
  for (const p of ['/api/tables', '/api/live', '/health']) { const t = await (await fetch(base + p)).text(); assert.doesNotMatch(t, addr, p); }
  const j = JSON.stringify(tables); assert.ok(!/"(pool|mint)":/.test(j), 'tables.json has no pool/mint keys');
});
test('lookup API: invalid mint is rejected without chain access and the rate limit holds', async () => {
  const r = await (await fetch(base + '/api/lookup?mint=' + encodeURIComponent('<script>alert(1)</script>'))).json(); assert.equal(r.valid, false);
  let last = 200; for (let i = 0; i < 25; i++) last = (await fetch(base + '/api/lookup?mint=x')).status; assert.equal(last, 429);
});
test('unknown paths 404 and responses set nosniff', async () => { const r = await fetch(base + '/nope'); assert.equal(r.status, 404); assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); });

test('method page names the second source for liquidity removals', async () => {
  const r = await fetch(base + '/method'); const h = await r.text();
  assert.match(h, /A second source for liquidity removals/); assert.match(h, /liquidity_events/); assert.match(h, /same transaction hashes/);
});

test('rate-limit Map drops IPs with no hit in the last minute and keeps recent ones', () => {
  const t0 = Date.now(); limited('203.0.113.1'); limited('203.0.113.2');
  assert.ok(pruneHits(t0 + 1000) >= 2); // both recent: kept
  const after61 = pruneHits(t0 + 61000);
  assert.equal(after61, 0); // both idle over a minute: gone
});
test('collapse chart footer names Solana RPC for prices and still carries the CoinGecko link', () => {
  const c = histChart('t', [{ label: 'a', k: 3 }], undefined, '', 'Prices: Solana RPC vault reads. Graduate list:');
  assert.match(c, /Prices: Solana RPC vault reads\. Graduate list:/); assert.match(c, /Data provided by CoinGecko/);
});
