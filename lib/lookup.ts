// Lookup: paste a mint. Archive outcome + cohort odds + live chain facts. Dependencies are injected so tests need no network.
import { isAddress, parsePool, isGraduate, PUMPSWAP_ID, WSOL } from './chain.ts';
import { oddsFor } from './study.ts';
import { weekStart } from './stats.ts';

export interface ArchiveRec { pool: string; created_ts: number; t0_liq: number; label1?: string; label7?: string; label30?: string; label90?: string; }
export interface LookupDeps { archive: (mint: string) => ArchiveRec | undefined; rpc: (m: string, p: unknown[]) => Promise<any>; cgTokenPools: (mint: string) => Promise<{ pool: string; dex: string; createdAt: number | null; reserveUsd: number | null }[]>; tables: any; }

const PLAIN: Record<string, string> = {
  lp_removed: 'pool value fell 90% or more and sits under $1,000',
  liquidity_collapsed: 'pool value fell 70% or more',
  inactive: 'kept its value but traded under $100 a day',
  active: 'kept at least half its value and traded $1,000 a day',
};

export async function lookup(mint: string, d: LookupDeps) {
  const out: any = { mint, valid: isAddress(mint), errors: [] as string[], attribution: 'Data by CoinGecko', attribution_url: 'https://www.coingecko.com/en/api' };
  if (!out.valid) { out.message = 'That is not a Solana address.'; return out; }
  let pool: string | null = null, created: number | null = null, t0liq: number | null = null;
  const a = d.archive(mint);
  out.in_archive = Boolean(a);
  if (a) {
    pool = a.pool; created = a.created_ts; t0liq = a.t0_liq;
    out.outcome_so_far = Object.fromEntries((['label1', 'label7', 'label30', 'label90'] as const).map((k) => [k.replace('label', '') + 'd', a[k] ? { label: a[k], plain: PLAIN[a[k] as string] ?? null } : null]));
  } else {
    try {
      const pools = await d.cgTokenPools(mint);
      const p = pools.find((x) => x.dex === 'pumpswap') || pools[0];
      if (p) { pool = p.pool; created = p.createdAt; out.venue_from_coingecko = p.dex; }
    } catch (e: any) { out.errors.push('coingecko: ' + e.message); }
    out.message = pool ? 'Not in the archive (the archive covers PumpSwap pools labelled by Dec 7 2026). Live chain facts below; the Live page tracks new graduates forward.' : 'No pool found for this token.';
  }
  if (!pool) return out;
  out.pool = pool; out.graduated_at = created ? new Date(created * 1000).toISOString() : null;
  try {
    const acc = await d.rpc('getAccountInfo', [pool, { encoding: 'base64' }]);
    if (!acc?.value) { out.errors.push('pool account not found on chain'); return out; }
    if (acc.value.owner !== PUMPSWAP_ID) { out.venue = 'not PumpSwap'; out.graduate = null; out.message = (out.message ? out.message + ' ' : '') + 'This pool is not on PumpSwap, so graduation is not tested here.'; return out; }
    const p = parsePool(Buffer.from(acc.value.data[0], 'base64')); out.venue = 'PumpSwap';
    out.graduate = isGraduate(p) && p.base === mint;
    const [sup, qv, mi] = await Promise.all([
      d.rpc('getTokenSupply', [p.lpMint]).catch(() => null), d.rpc('getTokenAccountBalance', [p.quoteVault]).catch(() => null),
      d.rpc('getAccountInfo', [mint, { encoding: 'jsonParsed' }]).catch(() => null),
    ]);
    const lpNow = sup?.value?.amount ?? null;
    out.chain = {
      lp_supply_now: lpNow,
      lp_status: lpNow == null ? 'unknown' : out.graduate ? (lpNow === '0' ? 'burned at migration: nobody can withdraw this liquidity' : 'part of the LP is still outstanding') : (lpNow === '0' ? 'no LP left: burned or withdrawn' : 'LP exists and can be withdrawn by its holder'),
      quote_sol_now: qv?.value ? Number(qv.value.uiAmountString) : null, quote_is_sol: p.quote === WSOL,
      mint_authority: mi?.value?.data?.parsed?.info ? (mi.value.data.parsed.info.mintAuthority ?? 'revoked') : null,
      freeze_authority: mi?.value?.data?.parsed?.info ? (mi.value.data.parsed.info.freezeAuthority ?? 'revoked') : null,
    };
  } catch (e: any) { out.errors.push('solana: ' + e.message); }
  if (out.graduate && created) {
    const week = weekStart(created);
    const liq = t0liq ?? d.tables.cohort_odds.edges[1];
    out.cohort_odds = { week, ...oddsFor(d.tables.cohort_odds, week, liq) };
    out.chain_checked_typical = { median_hours_to_lose_70pct_of_sol: d.tables.deep.collapse.hours_from_migration.median, sample: d.tables.deep.n };
  } else if (out.graduate === false) out.message = 'Not a pump.fun graduate: this pool was created directly, so the graduate statistics do not apply. Its LP may be withdrawable by whoever holds it.';
  return out;
}
