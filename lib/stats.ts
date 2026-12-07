// Small statistics helpers. Pure, no I/O.

/** Wilson 95% interval for k successes of n. Returns [lo, hi] as fractions. */
export function wilson(k: number, n: number): [number, number] {
  if (!n) return [0, 0];
  const z = 1.96, p = k / n, d = 1 + (z * z) / n, c = p + (z * z) / (2 * n);
  const m = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, (c - m) / d), Math.min(1, (c + m) / d)];
}

/** Quantile by linear interpolation on a sorted copy. q in [0,1]. */
export function quantile(values: number[], q: number): number | null {
  if (!values.length) return null;
  const a = [...values].sort((x, y) => x - y);
  const pos = (a.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
}

export const share = (k: number, n: number) => (n ? k / n : null);

/** {k, n, p, lo, hi} record used everywhere a rate is published. */
export function rate(k: number, n: number) {
  const [lo, hi] = wilson(k, n);
  return { k, n, p: n ? k / n : null, lo: n ? lo : null, hi: n ? hi : null };
}

/** Monday 00:00 UTC of the week containing unix seconds ts, as YYYY-MM-DD. */
export function weekStart(ts: number): string {
  const d = new Date(ts * 1000);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  const m = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day);
  return new Date(m).toISOString().slice(0, 10);
}
