// CoinGecko onchain API: parsing and a fetcher. With CG_API_KEY it uses the Pro host and the x-cg-pro-api-key header;
// without a key it falls back to the keyless GeckoTerminal route, for development only.
export interface CgPool { pool: string; name: string; dex: string; baseMint: string | null; quoteMint: string | null; createdAt: number | null; reserveUsd: number | null; volume24hUsd: number | null; }
const mintOf = (id?: string) => (id && id.startsWith('solana_') ? id.slice(7) : null);
const n = (x: unknown) => { const v = Number(x); return Number.isFinite(v) ? v : null; };

export function parsePools(json: any): CgPool[] {
  return (json?.data || []).map((d: any) => ({
    pool: d.attributes.address, name: d.attributes.name, dex: d.relationships?.dex?.data?.id ?? '',
    baseMint: mintOf(d.relationships?.base_token?.data?.id), quoteMint: mintOf(d.relationships?.quote_token?.data?.id),
    createdAt: d.attributes.pool_created_at ? Date.parse(d.attributes.pool_created_at) / 1000 : null,
    reserveUsd: n(d.attributes.reserve_in_usd), volume24hUsd: n(d.attributes.volume_usd?.h24),
  }));
}

export function makeCg(env: Record<string, string | undefined> = process.env, fetchFn: typeof fetch = fetch) {
  const key = env.CG_API_KEY;
  const base = key ? 'https://pro-api.coingecko.com/api/v3/onchain' : 'https://api.geckoterminal.com/api/v2';
  const headers: Record<string, string> = key ? { 'x-cg-pro-api-key': key, accept: 'application/json' } : { accept: 'application/json' };
  const get = async (path: string) => { const r = await fetchFn(base + path, { headers, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`coingecko ${r.status}`); return r.json(); };
  return {
    keyed: Boolean(key),
    newPools: async (page = 1) => parsePools(await get(`/networks/solana/new_pools?page=${page}`)),
    tokenPools: async (mint: string) => parsePools(await get(`/networks/solana/tokens/${mint}/pools`)),
    poolsMulti: async (addrs: string[]) => parsePools(await get(`/networks/solana/pools/multi/${addrs.join(',')}`)),
  };
}
export type Cg = ReturnType<typeof makeCg>;
