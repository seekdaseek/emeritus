// emeritus server: plain node:http, no framework. Pages, JSON API, share cards, widget, hourly live tracker.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeCg } from '../lib/cg.ts';
import { makeRpc } from '../lib/rpc.ts';
import { lookup } from '../lib/lookup.ts';
import * as Live from '../lib/live.ts';
import { cardPng, pickCohort, xPost } from '../lib/cards.ts';
import * as P from './pages.ts';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '..');
const PORT = Number(process.env.PORT || 3050), DATA = process.env.EMERITUS_DATA || path.join(here, 'data');
const read = (f: string, d = '') => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : d);
const tables = () => JSON.parse(read(path.join(DATA, 'tables.json'), '{}'));
const archive: Record<string, any> = JSON.parse(read(path.join(DATA, 'index.json'), '{}'));
const docs = () => ({ labels: read(path.join(root, 'docs/LABELS.md')), audit: read(path.join(root, 'docs/AUDIT-LABELS.md')), results: read(path.join(root, 'docs/RESULTS.md')) });
const cg = makeCg(), rpc = makeRpc();
const liveFile = path.join(DATA, 'live.json'); const live = Live.load(liveFile);

const hits = new Map<string, number[]>();
export const limited = (ip: string, perMin = 20) => { const now = Date.now(); const a = (hits.get(ip) || []).filter((t) => now - t < 60000); a.push(now); hits.set(ip, a); return a.length > perMin; };
// Drop IPs with no hit in the last minute so the Map stays flat.
export const pruneHits = (now = Date.now()) => { for (const [ip, a] of hits) if (!a.length || now - a[a.length - 1] >= 60000) hits.delete(ip); return hits.size; };
setInterval(pruneHits, 60000).unref();

// The 'sold into, not pulled' line appears only when the finished chain sample supports it (under 5% withdrawn).
const burnedClaim = (t: any) => Boolean(t.deep?.complete && t.deep.classes.withdrawn.p != null && t.deep.classes.withdrawn.p < 0.05);
const send = (res: http.ServerResponse, code: number, type: string, body: string | Uint8Array, extra: Record<string, string> = {}) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'public, max-age=300', 'x-content-type-options': 'nosniff', ...extra }); res.end(body); };
const html = (res: http.ServerResponse, b: string) => send(res, 200, 'text/html; charset=utf-8', b);
const json = (res: http.ServerResponse, o: unknown, code = 200) => send(res, code, 'application/json', JSON.stringify(o), { 'cache-control': 'no-store' });

export const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url || '/', 'http://x'); const t = tables(); const now = Date.now() / 1000;
    const ip = String(req.headers['cf-connecting-ip'] || req.socket.remoteAddress || '');
    switch (u.pathname) {
      case '/': return html(res, P.home(t, pickCohort(t.weekly || [], now)));
      case '/lookup': return html(res, P.lookupPage());
      case '/live': return html(res, P.livePage(Live.view(live, now)));
      case '/method': return html(res, P.methodPage(t, docs()));
      case '/widget': return send(res, 200, 'text/html; charset=utf-8', P.widgetPage(t), { 'content-security-policy': 'frame-ancestors *' });
      case '/widget.js': return send(res, 200, 'application/javascript', `(function(){var s=document.currentScript,f=document.createElement('iframe');f.src='${process.env.PUBLIC_URL || ''}/widget';f.style.cssText='border:0;width:100%;max-width:520px;height:230px';f.title='emeritus: what happens after a token graduates';s.parentNode.insertBefore(f,s)})();`);
      case '/api/tables': return json(res, t);
      case '/api/live': return json(res, Live.view(live, now));
      case '/api/lookup': {
        if (limited(ip)) return json(res, { error: 'rate limit: 20 lookups a minute' }, 429);
        return json(res, await lookup(u.searchParams.get('mint') || '', { archive: (m) => archive[m], rpc, cgTokenPools: (m) => cg.tokenPools(m), tables: t }));
      }
      case '/card/weekly.png': { const c = pickCohort(t.weekly || [], now); if (!c) return send(res, 404, 'text/plain', 'no complete cohort yet'); return send(res, 200, 'image/png', cardPng(c, burnedClaim(t))); }
      case '/card/weekly.txt': { const c = pickCohort(t.weekly || [], now); if (!c) return send(res, 404, 'text/plain', 'no complete cohort yet'); return send(res, 200, 'text/plain; charset=utf-8', xPost(c, burnedClaim(t))); }
      case '/health': {
        // With REQUIRE_KEY=1 (production) a missing CoinGecko key is a failure, not a silent fallback to the keyless dev route.
        const problems = [process.env.REQUIRE_KEY === '1' && !cg.keyed ? 'CG_API_KEY missing: running on the keyless dev route' : '', !t.sample?.complete ? 'tables.json missing or sample incomplete' : '', Object.keys(archive).length < 1000 ? 'archive index.json missing or empty' : ''].filter(Boolean);
        return json(res, { ok: problems.length === 0, problems, cg_key: cg.keyed, sample: t.sample, live_updated: live.updated, archive: Object.keys(archive).length }, problems.length ? 503 : 200);
      }
      default: return send(res, 404, 'text/plain', 'not found');
    }
  } catch (e: any) { send(res, 500, 'application/json', JSON.stringify({ error: 'server error' }), { 'cache-control': 'no-store' }); console.error(e.message); }
});

// Hourly live poll: discover then refresh. A failed poll leaves the previous state in place.
async function tick() {
  try { const d = { cg: { newPools: (p: number) => cg.newPools(p), poolsMulti: (a: string[]) => cg.poolsMulti(a) }, rpc }; const added = await Live.discover(live, d); const n = await Live.refresh(live, d); Live.save(liveFile, live); console.log(new Date().toISOString(), 'live tick', added, 'added', n, 'tracked'); }
  catch (e: any) { console.error('live tick failed:', e.message); }
}
if (process.argv[1] === fileURLToPath(import.meta.url) || process.env.EMERITUS_MAIN === '1') { // PM2 fork mode: argv[1] is PM2's container, so the box sets EMERITUS_MAIN=1
  server.listen(PORT, '127.0.0.1', () => { console.log('emeritus on', PORT, cg.keyed ? '(CoinGecko Pro key)' : '(keyless dev route)'); if (process.env.REQUIRE_KEY === '1' && !cg.keyed) console.error('!!! FATAL CONFIG: REQUIRE_KEY=1 but CG_API_KEY is not set; /health returns 503 until he places the key'); });
  if (process.env.LIVE !== '0') { tick(); setInterval(tick, 3600_000); }
}
