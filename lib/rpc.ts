// Solana JSON-RPC client with a minimum gap between calls and retry on throttling. Default endpoint is the free public one.
export function makeRpc(url = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com', gapMs = 200, fetchFn: typeof fetch = fetch) {
  let next = 0; const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  return async function rpc(method: string, params: unknown[]): Promise<any> {
    for (let i = 0; i < 4; i++) {
      const at = Math.max(Date.now(), next); next = at + gapMs; if (at > Date.now()) await sleep(at - Date.now());
      const r = await fetchFn(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20000) });
      if (r.status === 429) { next = Date.now() + 1500 * (i + 1); continue; }
      const j: any = await r.json();
      if (j.error) { if (/too many|rate/i.test(j.error.message || '')) { next = Date.now() + 1500 * (i + 1); continue; } throw new Error(j.error.message); }
      return j.result;
    }
    throw new Error('rpc throttled');
  };
}
export type Rpc = ReturnType<typeof makeRpc>;
