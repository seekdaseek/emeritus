// Loaders for the local (not published) input files. Raw per-pool data stays in data/ (git-ignored): CoinGecko terms
// forbid redistributing it. Only aggregates leave through data/tables.json.
import fs from 'node:fs';
import path from 'node:path';
import type { PoolRow, GradInfo, DeepRec, VenueRow, TraitRow } from './study.ts';

const csv = (file: string) => fs.readFileSync(file, 'utf8').trim().split(/\r?\n/).slice(1).map((l) => l.split(','));
const num = (s: string) => (s === '' || s === undefined ? NaN : Number(s));

export function loadPools(dir: string): PoolRow[] {
  return csv(path.join(dir, 'pools30.csv')).map((r) => ({
    pool: r[1], mint: r[2], created_ts: num(r[4]) || num(r[3]), t0_liq: num(r[5]), label30: r[6], label1: r[9], label7: r[10], label90: r[11],
  }));
}
export const loadGrads = (dir: string): Record<string, GradInfo> => JSON.parse(fs.readFileSync(path.join(dir, 'graduates.json'), 'utf8'));
// Chain-only records: the price definition (dumped = price at or below 9% of its migration value), from pass 2 (deep/chain2.json).
// Pools pass 2 could not read (too busy, no migration baseline) or that ended between 9% and 25% carry no class: they are
// listed in the accounting table, not in the denominator. Falls back to the pass-1 file when pass 2 does not exist.
export const loadDeep = (dir: string): DeepRec[] => {
  const f1 = path.join(dir, 'deep/results.json'), f2 = path.join(dir, 'deep/chain2.json');
  if (!fs.existsSync(f1)) return [];
  const v1 = JSON.parse(fs.readFileSync(f1, 'utf8')) as Record<string, any>;
  if (!fs.existsSync(f2)) return Object.values(v1);
  const c2 = JSON.parse(fs.readFileSync(f2, 'utf8')) as Record<string, any>;
  return Object.values(v1).map((p: any): DeepRec => {
    const c = c2[p.pool], pr = c?.price;
    if (!pr) return { label: p.label };
    if (pr.crossed) return { label: p.label, cls: 'dumped', crossed: true, crossHours: pr.hours, crossType: pr.type, bracketSec: pr.bracketSec };
    if (c.priceFracH >= 0.25) return { label: p.label, cls: 'still_live', crossed: false };
    return { label: p.label };
  });
};
export const loadVenues = (dir: string): VenueRow[] => csv(path.join(dir, 'venues.csv')).map((r) => ({ dex: r[0], horizon_days: Number(r[1]), label: r[2], n: Number(r[3]) }));
export function loadTraits(dir: string): Record<string, TraitRow> {
  const out: Record<string, TraitRow> = {};
  for (const r of csv(path.join(dir, 'traits.csv'))) out[r[0]] = { pool: r[0], t0_liq: num(r[1]), mint_auth_null: r[2] === '1', freeze_auth_null: r[3] === '1', enriched: r[4] === '1', top10_pct: num(r[5]) };
  return out;
}
