// Builds server/data/index.json: mint -> own outcome record, used only to answer a single-mint lookup.
// Stays on the server (git-ignored): it is derived per-pool data, never served in bulk.
import fs from 'node:fs'; import path from 'node:path';
import { loadPools } from '../lib/load.ts';
const root = path.resolve(process.argv[2] || '.'); const pools = loadPools(path.join(root, 'data'));
const idx: Record<string, unknown> = {};
for (const p of pools) idx[p.mint] = { pool: p.pool, created_ts: p.created_ts, t0_liq: p.t0_liq, label1: p.label1 || undefined, label7: p.label7 || undefined, label30: p.label30, label90: p.label90 || undefined };
fs.mkdirSync(path.join(root, 'server/data'), { recursive: true });
fs.writeFileSync(path.join(root, 'server/data/index.json'), JSON.stringify(idx));
console.log('index', Object.keys(idx).length);
