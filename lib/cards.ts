// Share cards: "This week's graduates, 7 days later". SVG -> PNG with resvg and the bundled DejaVu fonts.
import { Resvg } from '@resvg/resvg-js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { esc } from './html.ts';

const FONTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../server/assets/fonts');
export const SITE = process.env.PUBLIC_URL || 'https://emeritus.ochinimus.app';

/** Latest week whose graduates all have a realised 7-day label: week end + 7 days <= now, and enough decided pools. */
export function pickCohort(weekly: any[], nowSec: number, minDecided = 100) {
  const ok = weekly.filter((w) => Date.parse(w.week + 'T00:00:00Z') / 1000 + 14 * 86400 <= nowSec && w.decided7 >= minDecided);
  return ok.length ? ok[ok.length - 1] : null;
}

export function cardSvg(w: any, burned = false): string {
  const p = w.sold_off7.p ?? 0, lo = w.sold_off7.lo ?? 0, hi = w.sold_off7.hi ?? 0;
  const big = `${Math.round(p * 100)}%`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" font-family="DejaVu Sans">
<rect width="1200" height="630" fill="#f6f4ee"/><rect x="0" y="0" width="14" height="630" fill="#c2410c"/>
<text x="72" y="96" font-size="30" fill="#6b6a63">This week's graduates, 7 days later</text>
<text x="72" y="170" font-size="26" fill="#1b1b18">pump.fun graduates of the week of ${esc(w.week)}</text>
<text x="72" y="395" font-size="230" font-weight="bold" fill="#c2410c">${big}</text>
<text x="640" y="300" font-size="34" fill="#1b1b18">of ${w.decided7.toLocaleString('en-US')} graduates had lost at</text>
<text x="640" y="344" font-size="34" fill="#1b1b18">least 70% of their pool's value</text>
<text x="640" y="388" font-size="34" fill="#1b1b18">a week after graduating.</text>
<text x="640" y="440" font-size="22" fill="#6b6a63">95% interval ${Math.round(lo * 100)}% to ${Math.round(hi * 100)}%.${burned ? ' Sold into, not pulled.' : ''}</text>
<line x1="72" y1="520" x2="1128" y2="520" stroke="#d9d6cc" stroke-width="2"/>
<text x="72" y="568" font-size="24" fill="#1b1b18">emeritus · after graduation</text>
<text x="1128" y="568" font-size="22" text-anchor="end" fill="#6b6a63">Data provided by CoinGecko · Solana · ${esc(SITE.replace(/^https?:\/\//, ''))}</text>
</svg>`;
}
export function cardPng(w: any, burned = false): Uint8Array {
  const r = new Resvg(cardSvg(w, burned), { font: { fontFiles: [path.join(FONTS, 'DejaVuSans.ttf'), path.join(FONTS, 'DejaVuSans-Bold.ttf')], loadSystemFonts: false, defaultFontFamily: 'DejaVu Sans' } });
  return r.render().asPng();
}
export function xPost(w: any, burned = false): string {
  const pc = (x: number) => Math.round(x * 100);
  return `${pc(w.sold_off7.p)}% of the ${w.decided7.toLocaleString('en-US')} pump.fun tokens that graduated in the week of ${w.week} had lost at least 70% of their pool's value 7 days later (95% interval ${pc(w.sold_off7.lo)}-${pc(w.sold_off7.hi)}%).${burned ? ' Sold into, not pulled.' : ''} ${SITE} Data provided by CoinGecko`;
}
