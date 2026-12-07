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
export const loadDeep = (dir: string): DeepRec[] => {
  const f = path.join(dir, 'deep/results.json'); return fs.existsSync(f) ? Object.values(JSON.parse(fs.readFileSync(f, 'utf8'))) : [];
};
export const loadVenues = (dir: string): VenueRow[] => csv(path.join(dir, 'venues.csv')).map((r) => ({ dex: r[0], horizon_days: Number(r[1]), label: r[2], n: Number(r[3]) }));
export function loadTraits(dir: string): Record<string, TraitRow> {
  const out: Record<string, TraitRow> = {};
  for (const r of csv(path.join(dir, 'traits.csv'))) out[r[0]] = { pool: r[0], t0_liq: num(r[1]), mint_auth_null: r[2] === '1', freeze_auth_null: r[3] === '1', enriched: r[4] === '1', top10_pct: num(r[5]) };
  return out;
}
