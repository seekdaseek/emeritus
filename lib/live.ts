// Live tracker: this week's graduates, followed forward from CoinGecko new pools and Solana reserves, updated hourly.
// A PumpSwap graduate is judged on chain by the headline's definition: sold off when its price (SOL per token, from both vault balances) is <= 9% of its first reading. The SOL reserve vs its first reading is shown separately as exit liquidity left. DAMM v2 pools are tracked on
// CoinGecko's reserve value and marked as graduation-unverified.
import fs from 'node:fs';
import { parsePool, isGraduate, WSOL } from './chain.ts';
import { weekStart } from './stats.ts';

export const TRACK_DAYS = 8;
export const statusChain = (baseline: number, now: number | null) => (now == null || !(baseline > 0) ? 'unknown' : now / baseline <= 0.3 ? 'sold_off' : now / baseline >= 0.5 ? 'holding' : 'shrinking');
/** Price line: 9% of the first price is where the SOL reserve is at 30% at constant k; 25% is half the reserve. */
export const statusPrice = (p0: number, p: number | null) => (p == null || !(p0 > 0) ? 'unknown' : p / p0 <= 0.09 ? 'sold_off' : p / p0 >= 0.25 ? 'holding' : 'shrinking');
export const statusCg = (peak: number, now: number | null) => (now == null || !(peak > 0) ? 'unknown' : now / peak <= 0.3 ? 'sold_off' : now / peak >= 0.5 ? 'holding' : 'shrinking');

export interface LiveRec { pool: string; mint: string; venue: 'pumpswap' | 'meteora-damm-v2'; graduate_verified: boolean; first_seen: number; created: number | null; quote_vault?: string; base_vault?: string; baseline_sol?: number; baseline_base?: number; peak_usd?: number; last?: { ts: number; sol?: number; usd?: number; status: string }; series: { ts: number; v: number }[]; sold_off_at?: number; }
export interface LiveState { pools: Record<string, LiveRec>; updated: number; }
export interface LiveDeps { cg: { newPools: (page: number) => Promise<any[]>; poolsMulti: (a: string[]) => Promise<any[]> }; rpc: (m: string, p: unknown[]) => Promise<any>; now?: () => number; }

export const load = (f: string): LiveState => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { pools: {}, updated: 0 });
export const save = (f: string, s: LiveState) => fs.writeFileSync(f, JSON.stringify(s));

/** Discover new pools on the two venues; admit PumpSwap pools only if the pool account proves a migration. */
export async function discover(s: LiveState, d: LiveDeps, pages = 2) {
  const now = (d.now ?? Date.now)() / 1000; let added = 0;
  for (let page = 1; page <= pages; page++) {
    const pools = await d.cg.newPools(page);
    for (const p of pools) {
      if (s.pools[p.pool] || !p.baseMint || !['pumpswap', 'meteora-damm-v2'].includes(p.dex)) continue;
      if (p.dex === 'meteora-damm-v2') { s.pools[p.pool] = { pool: p.pool, mint: p.baseMint, venue: 'meteora-damm-v2', graduate_verified: false, first_seen: now, created: p.createdAt, peak_usd: p.reserveUsd ?? undefined, series: [] }; added++; continue; }
      const acc = await d.rpc('getAccountInfo', [p.pool, { encoding: 'base64' }]);
      if (!acc?.value) continue;
      const pa = parsePool(Buffer.from(acc.value.data[0], 'base64'));
      if (!isGraduate(pa) || pa.quote !== WSOL) continue;
      const q = await d.rpc('getTokenAccountBalance', [pa.quoteVault]);
      const sol = q?.value ? Number(q.value.uiAmountString) : NaN; if (!(sol > 0)) continue;
      const bq = await d.rpc('getTokenAccountBalance', [pa.baseVault]);
      const base = bq?.value ? Number(bq.value.uiAmountString) : NaN; if (!(base > 0)) continue;
      s.pools[p.pool] = { pool: p.pool, mint: p.baseMint, venue: 'pumpswap', graduate_verified: true, first_seen: now, created: p.createdAt, quote_vault: pa.quoteVault, base_vault: pa.baseVault, baseline_sol: sol, baseline_base: base, series: [{ ts: now, v: sol }], last: { ts: now, sol, status: 'holding' } }; added++;
    }
  }
  return added;
}

/** Re-read every tracked pool still inside its window. */
export async function refresh(s: LiveState, d: LiveDeps) {
  const now = (d.now ?? Date.now)() / 1000; const live = Object.values(s.pools).filter((r) => now - r.first_seen < TRACK_DAYS * 86400);
  for (const r of live.filter((x) => x.venue === 'pumpswap')) {
    try {
      const q = await d.rpc('getTokenAccountBalance', [r.quote_vault]); const sol = q?.value ? Number(q.value.uiAmountString) : null;
      let st: string;
      if (r.base_vault && r.baseline_base) {
        const bq = await d.rpc('getTokenAccountBalance', [r.base_vault]); const base = bq?.value ? Number(bq.value.uiAmountString) : null;
        st = sol != null && base != null && base > 0 ? statusPrice((r.baseline_sol as number) / r.baseline_base, sol / base) : 'unknown';
      } else st = statusChain(r.baseline_sol as number, sol); // records from before the price definition keep the reserve reading
      r.last = { ts: now, sol: sol ?? undefined, status: st };
      if (sol != null) { r.series.push({ ts: now, v: sol }); if (r.series.length > 200) r.series.shift(); }
      if (st === 'sold_off' && !r.sold_off_at) r.sold_off_at = now;
    } catch { /* keep the last reading; no data is not a status change */ }
  }
  const dam = live.filter((x) => x.venue === 'meteora-damm-v2');
  for (let i = 0; i < dam.length; i += 30) {
    const got = await d.cg.poolsMulti(dam.slice(i, i + 30).map((x) => x.pool)); const by = Object.fromEntries(got.map((g) => [g.pool, g]));
    for (const r of dam.slice(i, i + 30)) { const g = by[r.pool]; const usd = g?.reserveUsd ?? null; r.peak_usd = Math.max(r.peak_usd ?? 0, usd ?? 0); const st = statusCg(r.peak_usd, usd); r.last = { ts: now, usd: usd ?? undefined, status: st }; if (usd != null) r.series.push({ ts: now, v: usd }); if (st === 'sold_off' && !r.sold_off_at) r.sold_off_at = now; }
  }
  s.updated = now; return live.length;
}

/** Public view: aggregates and per-pool status for the current week; no CoinGecko raw values. */
export function view(s: LiveState, nowSec: number) {
  const week = weekStart(nowSec); const rows = Object.values(s.pools).filter((r) => r.created != null && weekStart(r.created) === week);
  const counts: Record<string, number> = {}; for (const r of rows) { const st = r.last?.status ?? 'unknown'; counts[st] = (counts[st] || 0) + 1; }
  return {
    week, tracked: rows.length, verified_graduates: rows.filter((r) => r.graduate_verified).length, by_status: counts, updated: s.updated,
    pools: rows.sort((a, b) => (b.created ?? 0) - (a.created ?? 0)).slice(0, 100).map((r) => ({
      mint: r.mint, venue: r.venue, graduation_verified: r.graduate_verified, age_hours: Math.round((nowSec - (r.created ?? r.first_seen)) / 360) / 10,
      status: r.last?.status ?? 'unknown', sol_remaining_pct: r.baseline_sol && r.last?.sol != null ? Math.round((r.last.sol / r.baseline_sol) * 100) : null,
      hours_to_sold_off: r.sold_off_at ? Math.round(((r.sold_off_at - (r.created ?? r.first_seen)) / 3600) * 10) / 10 : null,
    })),
  };
}
