// Server-side SVG charts. Every chart carries the CoinGecko attribution link inside the SVG itself (tested).
import { esc } from './html.ts';

export const CG_URL = 'https://www.coingecko.com';
const INK = '#1b1b18', MUTE = '#6b6a63', RED = '#c2410c', GREEN = '#15803d', RULE = '#d9d6cc', BLUE = '#1d4ed8';
const attribution = (w: number, h: number, lead = '') =>
  `${lead ? `<text x="${w - 12 - 158}" y="${h - 10}" text-anchor="end" font-size="11" fill="${MUTE}">${esc(lead)}</text>` : ''}<a href="${CG_URL}" target="_blank" rel="noopener"><text x="${w - 12}" y="${h - 10}" text-anchor="end" font-size="11" fill="${MUTE}" text-decoration="underline">Data provided by CoinGecko</text></a>`;
// Word-wrap a subtitle into lines of about 96 characters (640 px at 11 px type).
const wrap = (t: string, max = 96) => { const out: string[] = []; let cur = ''; for (const w of t.split(' ')) { if ((cur + ' ' + w).trim().length > max) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); } if (cur) out.push(cur); return out; };
// Every chart names its population, source and sold-off definition in a subtitle under the title; the plot is shifted down to fit it.
const frame = (w: number, h: number, title: string, body: string, sub = '', lead = '') => {
  const lines = sub ? wrap(sub) : [], d = lines.length * 14, cut = body.indexOf('</text>') + 7;
  const subSvg = lines.map((l, i) => `<text x="48" y="${34 + i * 14}" font-size="11" fill="${MUTE}">${esc(l)}</text>`).join('');
  const inner = d ? `${body.slice(0, cut)}${subSvg}<g transform="translate(0,${d})">${body.slice(cut)}</g>` : body;
  return `<svg class="chart" viewBox="0 0 ${w} ${h + d}" role="img" aria-label="${esc(title + (sub ? '. ' + sub : ''))}" xmlns="http://www.w3.org/2000/svg" font-family="system-ui, -apple-system, Segoe UI, sans-serif"><title>${esc(title)}</title>${inner}${attribution(w, h + d, lead)}</svg>`;
};
const pctTxt = (p: number | null) => (p == null ? 'n/a' : `${(p * 100).toFixed(0)}%`);

/** Bars with 95% whiskers: share of graduates sold off, by horizon. items: {label, p, lo, hi, n} */
export function barChart(title: string, items: { label: string; p: number | null; lo?: number | null; hi?: number | null; n?: number }[], color = RED, sub = '') {
  const w = 640, h = 300, L = 48, R = 16, T = 28, B = 62, pw = w - L - R, ph = h - T - B, bw = Math.min(70, pw / items.length - 18);
  let b = `<text x="${L}" y="18" font-size="13" font-weight="600" fill="${INK}">${esc(title)}</text>`;
  for (const v of [0, 0.25, 0.5, 0.75, 1]) { const y = T + ph - v * ph; b += `<line x1="${L}" x2="${w - R}" y1="${y}" y2="${y}" stroke="${RULE}" stroke-width="1"/><text x="${L - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="${MUTE}">${v * 100}%</text>`; }
  items.forEach((it, i) => {
    const x = L + (pw / items.length) * (i + 0.5);
    if (it.p == null) { b += `<text x="${x}" y="${T + ph - 6}" text-anchor="middle" font-size="11" fill="${MUTE}">n/a</text>`; }
    else {
      const y = T + ph - it.p * ph; b += `<rect x="${x - bw / 2}" y="${y}" width="${bw}" height="${T + ph - y}" fill="${color}" rx="2"/>`;
      if (it.lo != null && it.hi != null) b += `<line x1="${x}" x2="${x}" y1="${T + ph - it.lo * ph}" y2="${T + ph - it.hi * ph}" stroke="${INK}" stroke-width="1.5"/>`;
      b += `<text x="${x}" y="${y - 6}" text-anchor="middle" font-size="12" font-weight="600" fill="${INK}">${pctTxt(it.p)}</text>`;
    }
    b += `<text x="${x}" y="${h - B + 16}" text-anchor="middle" font-size="11" fill="${INK}">${esc(it.label)}</text>`;
    if (it.n != null) b += `<text x="${x}" y="${h - B + 30}" text-anchor="middle" font-size="10" fill="${MUTE}">n=${it.n.toLocaleString('en-US')}</text>`;
  });
  return frame(w, h, title, b, sub);
}

/** Histogram of counts: items {label, k}. */
export function histChart(title: string, items: { label: string; k: number }[], color = RED, sub = '', lead = '') {
  const w = 640, h = 300, L = 40, R = 16, T = 44, B = 62, pw = w - L - R, ph = h - T - B, max = Math.max(1, ...items.map((i) => i.k)), total = items.reduce((a, i) => a + i.k, 0) || 1;
  let b = `<text x="${L}" y="18" font-size="13" font-weight="600" fill="${INK}">${esc(title)}</text>`;
  const bw = pw / items.length - 10;
  items.forEach((it, i) => {
    const x = L + (pw / items.length) * i + 5, bh = (it.k / max) * ph, y = T + ph - bh;
    b += `<rect x="${x}" y="${y}" width="${bw}" height="${bh}" fill="${it.label === 'never crossed' ? MUTE : color}" rx="2"/><text x="${x + bw / 2}" y="${y - 6}" text-anchor="middle" font-size="12" font-weight="600" fill="${INK}">${(it.k / total * 100).toFixed(0)}%</text><text x="${x + bw / 2}" y="${h - B + 16}" text-anchor="middle" font-size="10" fill="${INK}">${esc(it.label)}</text><text x="${x + bw / 2}" y="${h - B + 29}" text-anchor="middle" font-size="10" fill="${MUTE}">${it.k.toLocaleString('en-US')}</text>`;
  });
  return frame(w, h, title, b, sub, lead);
}

/** Weekly cohort bars: sold-off share 7 days later. items: {label, p, n} */
export function weeklyChart(title: string, items: { label: string; p: number | null; n: number }[], sub = '') {
  const w = 640, h = 300, L = 48, R = 16, T = 28, B = 50, pw = w - L - R, ph = h - T - B, step = pw / Math.max(1, items.length), bw = Math.max(4, step - 6);
  let b = `<text x="${L}" y="18" font-size="13" font-weight="600" fill="${INK}">${esc(title)}</text>`;
  for (const v of [0, 0.5, 1]) { const y = T + ph - v * ph; b += `<line x1="${L}" x2="${w - R}" y1="${y}" y2="${y}" stroke="${RULE}"/><text x="${L - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="${MUTE}">${v * 100}%</text>`; }
  items.forEach((it, i) => {
    const x = L + step * i + 3;
    if (it.p != null) { const bh = it.p * ph; b += `<rect x="${x}" y="${T + ph - bh}" width="${bw}" height="${bh}" fill="${RED}" rx="1"><title>${esc(it.label)}: ${pctTxt(it.p)} of ${it.n}</title></rect>`; }
    if (i % Math.ceil(items.length / 8) === 0) b += `<text x="${x + bw / 2}" y="${h - B + 16}" text-anchor="middle" font-size="9" fill="${MUTE}">${esc(it.label.slice(5))}</text>`;
  });
  return frame(w, h, title, b, sub);
}
