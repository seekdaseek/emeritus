// A tiny corpus with hand-counted answers. Week A starts 2026-08-03 (Mon), week B 2026-08-10.
const W = 'So11111111111111111111111111111111111111112';
const t = (d: string) => Date.parse(d + 'T12:00:00Z') / 1000;
const mk = (pool: string, mint: string, d: string, liq: number, l30: string, l7 = l30, l1 = l30) => ({ pool, mint, created_ts: t(d), t0_liq: liq, label30: l30, label7: l7, label1: l1, label90: '' });
export const rows = [
  mk('g1', 'AAApump', '2026-08-04', 10000, 'liquidity_collapsed'),
  mk('g2', 'BBBpump', '2026-08-05', 10000, 'liquidity_collapsed'),
  mk('g3', 'CCCpump', '2026-08-06', 20000, 'inactive'),
  mk('g4', 'DDDpump', '2026-08-11', 20000, 'active'),
  mk('g5', 'EEEpump', '2026-08-12', 30000, 'liquidity_collapsed', 'inactive'),
  mk('g6', 'FFFpump', '2026-08-12', 30000, 'lp_removed'),
  mk('n1', 'GGGpump', '2026-08-05', 9000, 'lp_removed'),
  mk('n2', 'HHHpump', '2026-08-06', 9000, 'lp_removed'),
  mk('o1', 'IIIxyz', '2026-08-07', 9000, 'lp_removed'),
];
export const grads: Record<string, any> = {
  g1: { g: true, quote: W }, g2: { g: true, quote: W }, g3: { g: true, quote: W }, g4: { g: true, quote: W }, g5: { g: true, quote: W }, g6: { g: true, quote: 'USDCmint' },
  n1: { g: false, quote: W }, n2: { g: false, quote: W }, o1: { g: false, quote: W },
};
export const deep = [
  { label: 'liquidity_collapsed', cls: 'dumped', crossed: true, crossHours: 0.5, crossType: 'sell' },
  { label: 'liquidity_collapsed', cls: 'dumped', crossed: true, crossHours: 1.5, crossType: 'sell' },
  { label: 'inactive', cls: 'dumped', crossed: true, crossHours: 3, crossType: 'buy' },
  { label: 'lp_removed', cls: 'withdrawn', crossed: true, crossHours: 10, crossType: 'withdraw' },
  { label: 'active', cls: 'still_live', crossed: false },
  { label: 'liquidity_collapsed', cls: 'undetermined' },
];
