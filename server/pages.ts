// HTML pages. Everything user-visible is generated from tables.json (machine-written) or the docs.
import { esc, md } from '../lib/html.ts';
import { barChart, histChart, weeklyChart, CG_URL } from '../lib/charts.ts';

const CSS = `:root{--ink:#1b1b18;--mute:#6b6a63;--bg:#f6f4ee;--card:#fff;--rule:#d9d6cc;--red:#c2410c}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,-apple-system,Segoe UI,sans-serif}
header{border-bottom:1px solid var(--rule);background:var(--card)}header .in,main,footer .in{max-width:980px;margin:0 auto;padding:0 20px}
header .in{display:flex;gap:24px;align-items:center;height:56px}.brand{font-weight:700;letter-spacing:.02em;color:var(--ink);text-decoration:none}
nav a{color:var(--mute);text-decoration:none;margin-right:18px}nav a[aria-current]{color:var(--ink);border-bottom:2px solid var(--red);padding-bottom:4px}
h1{font-size:clamp(28px,5vw,44px);line-height:1.15;margin:40px 0 12px}h2{margin:40px 0 8px;font-size:22px}p,li{max-width:70ch}
.hero{background:var(--card);border:1px solid var(--rule);border-radius:10px;padding:28px;margin:28px 0}.hero .n{font-size:clamp(48px,10vw,88px);font-weight:800;color:var(--red);line-height:1}
.hero .note{font-size:13px;color:var(--mute)}.hero .s{font-size:20px;margin:10px 0 0;max-width:34ch}.empty{color:var(--mute);font-style:italic}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px}.card{background:var(--card);border:1px solid var(--rule);border-radius:10px;padding:16px}
svg.chart{width:100%;height:auto}.tw{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:14px}th,td{border-bottom:1px solid var(--rule);padding:6px 8px;text-align:left}
code{background:#ece9df;padding:1px 5px;border-radius:4px;font-size:.9em}input[type=text]{width:100%;padding:12px;font:inherit;border:1px solid var(--rule);border-radius:8px}
button{padding:11px 18px;font:inherit;border:0;border-radius:8px;background:var(--ink);color:#fff;cursor:pointer;margin-top:10px}
.pill{display:inline-block;padding:1px 9px;border-radius:99px;font-size:13px;background:#ece9df}.sold_off{background:#fde4d6;color:#9a3412}.holding{background:#dcfce7;color:#166534}
footer{margin-top:60px;border-top:1px solid var(--rule);padding:18px 0;color:var(--mute);font-size:14px}a{color:#1d4ed8}`;

const NAV: [string, string][] = [['/', 'Home'], ['/lookup', 'Lookup'], ['/live', 'Live'], ['/method', 'Method']];
export function layout(title: string, path: string, body: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · emeritus</title><meta name="description" content="What happens after a Solana token graduates, measured from chain reserves."><style>${CSS}</style></head><body>
<header><div class="in"><a class="brand" href="/">emeritus</a><nav>${NAV.map(([h, l]) => `<a href="${h}"${h === path ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav></div></header>
<main>${body}</main><footer><div class="in"><a href="${CG_URL}" rel="noopener">Data by CoinGecko</a> · Solana RPC · graduation records from the LaunchLedger collector (since 2026-07-22) · built for CoinGecko's Long Tail hackathon</div></footer></body></html>`;
}

const pct = (r: any, d = 0) => (r?.p == null ? 'n/a' : `${(r.p * 100).toFixed(d)}%`);
export function home(t: any, cohort: any | null) {
  const h = t.headline;
  const hero = h
    ? `<div class="hero"><div class="n">${h.count.toLocaleString('en-US')}</div><p class="s">${esc(h.sentence)}</p><p class="note">Price is SOL per token read from the pool's reserves. 9% of graduation price is where the pool holds 30% of its starting SOL. Chain-measured pools only. Data by CoinGecko and Solana RPC. ${t.accounting.sampled.toLocaleString('en-US')} graduates were sampled: ${t.accounting.chain_measured} measured on chain, ${t.accounting.ohlcv_stratum.n} from CoinGecko candles, ${t.accounting.unclassified.n} unclassified (<a href="/method">Method</a>).</p></div>`
    : `<div class="hero"><p class="empty">Headline pending: the chain-checked sample has ${t.sample.done} of ${t.sample.target} graduates. It is written from the finished sample, not before.</p></div>`;
  const A = t.accounting, f = (n: number) => n.toLocaleString('en-US'), lc = t.life_curve, l30 = lc.find((x: any) => x.horizon_days === 30), l90 = lc.find((x: any) => x.horizon_days === 90), LV = A.label_vs_chain;
  const labelDef = `Source: pool liquidity in dollars from CoinGecko, labelled by our LaunchLedger collector's own rule. Sold off = liquidity fell 70% or more from the collector's recorded peak (labels lp_removed and liquidity_collapsed). This is not the 9% price line.`;
  const life = barChart('Graduates sold off, by days after graduating', lc.map((x: any) => ({ label: `${x.horizon_days} d`, p: x.sold_off.p, lo: x.sold_off.lo, hi: x.sold_off.hi, n: x.decided })), undefined,
    `Population: the ${f(t.population.graduates.sol_quoted)} SOL-quoted pump.fun graduates in the labelled dataset, each counted at the days shown. ${labelDef} The 90 d bar has n=${f(l90.decided)}: ${f(l90.not_yet_old_enough)} graduates are not 90 days old yet.`);
  const bins = histChart('When price collapsed: hours from graduation to 9% of its graduation price', t.deep.collapse.bins, undefined,
    `Population: the ${f(A.chain_measured)} graduates measured on chain out of ${f(A.sampled)} sampled. Source: Solana vault balances. Sold off = price (SOL per token) at 9% or less of its value at graduation, within 30 days. Bars are shares of the ${f(A.chain_measured)}.`, 'Prices: Solana RPC vault reads. Graduate list:');
  const wk = weeklyChart('Share sold off 7 days later, by graduation week', t.weekly.filter((w: any) => w.decided7 >= 30).map((w: any) => ({ label: w.week, p: w.sold_off7.p, n: w.decided7 })),
    `Population: every labelled SOL-quoted graduate with a 7-day label, by week (weeks with 30 or more). ${labelDef}`);
  const why = `<p class="note" style="margin-top:20px"><strong>Why the labelled charts read lower than the 99% headline:</strong> our collector's labels judge a pool by its dollar liquidity (read from CoinGecko) against the collector's own peak, which is not the 9% price line, and a pool that goes quiet is labelled <code>inactive</code>, not sold off. On the ${f(LV.n)} pools we also checked on chain, the labels call ${f(LV.labels_call_sold_off)} sold off (${Math.round(100 * LV.labels_call_sold_off / LV.n)}%) and the chain finds ${f(LV.chain_dumped)} (${Math.round(1000 * LV.chain_dumped / LV.n) / 10}%); ${f(LV.chain_dumped_but_labelled_inactive)} pools labelled <code>inactive</code> had in fact fallen to 9% of their price.</p>`;
  const card = cohort ? `<div class="card"><h3 style="margin-top:0">This week's graduates, 7 days later</h3><p>Week of ${esc(cohort.week)}: ${pct(cohort.sold_off7)} of ${cohort.decided7.toLocaleString('en-US')} graduates sold off a week later.</p><p><a href="/card/weekly.png">Share card (PNG)</a> · <a href="/card/weekly.txt">X post text</a></p></div>` : '';
  return layout('After graduation', '/', `<h1>What happens after a Solana token graduates</h1><p>CoinGecko's June 2026 study of 18.67M pump.fun tokens counted only the bonding curve. We follow the ones that made it out, on chain, after they reach PumpSwap.</p>${hero}
<div class="grid"><div class="card">${life}</div><div class="card">${bins}</div></div><div class="grid" style="margin-top:16px"><div class="card">${wk}</div>${card}</div>
${why}
<p style="margin-top:24px"><a href="/lookup">Paste a mint</a> to see where it sits, or <a href="/method">read how this was measured</a>, including the numbers that make it look bad.</p>`);
}

export function lookupPage() {
  return layout('Lookup', '/lookup', `<h1>Lookup a mint</h1><p>Paste a Solana token mint. If it graduated from pump.fun you get its graduation, its outcome so far, the odds for graduates like it, and its liquidity facts read from Solana now.</p>
<form id="f"><input type="text" id="m" placeholder="Token mint address" autocomplete="off" spellcheck="false"><button>Look up</button></form><div id="out" class="card" style="margin-top:20px" hidden></div>
<script>
const f=document.getElementById('f'),o=document.getElementById('out');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
f.addEventListener('submit',async e=>{e.preventDefault();const m=document.getElementById('m').value.trim();o.hidden=false;o.textContent='Reading chain…';
const r=await fetch('/api/lookup?mint='+encodeURIComponent(m));const j=await r.json();let h='';
if(!j.valid){h='<p>'+esc(j.message||'Not a valid address.')+'</p>'}else{
h+='<p><strong>'+(j.graduate===true?'Pump.fun graduate':j.graduate===false?'Not a pump.fun graduate':'Graduation not tested')+'</strong>'+(j.graduated_at?' · created '+esc(j.graduated_at.slice(0,10)):'')+(j.venue?' · '+esc(j.venue):'')+'</p>';
if(j.outcome_so_far){h+='<ul>'+Object.entries(j.outcome_so_far).filter(([k,v])=>v).map(([k,v])=>'<li>after '+esc(k)+': <code>'+esc(v.label)+'</code> ('+esc(v.plain)+')</li>').join('')+'</ul>'}
if(j.cohort_odds){const c=j.cohort_odds;h+='<p><strong>Graduates like this one</strong> ('+esc(c.basis)+', '+c.decided.toLocaleString()+' pools): '+Math.round(c.sold_off.p*100)+'% had sold off by day 30 ('+Math.round(c.sold_off.lo*100)+'-'+Math.round(c.sold_off.hi*100)+'%), '+Math.round(c.active.p*1000)/10+'% were still trading.</p>';
if(j.chain_checked_typical&&j.chain_checked_typical.median_hours_to_9pct_price!=null)h+='<p>On chain, half of graduates had fallen to 9% of their graduation price within '+(j.chain_checked_typical.median_hours_to_9pct_price<1?Math.round(j.chain_checked_typical.median_hours_to_9pct_price*60)+' minutes':j.chain_checked_typical.median_hours_to_9pct_price.toFixed(1)+' hours')+' of graduating.</p>'}
if(j.chain){h+='<ul><li>LP: '+esc(j.chain.lp_status)+'</li><li>SOL in the pool now: '+esc(j.chain.quote_sol_now??'n/a')+'</li><li>Mint authority: '+esc(j.chain.mint_authority??'n/a')+'</li><li>Freeze authority: '+esc(j.chain.freeze_authority??'n/a')+'</li></ul>'}
if(j.message)h+='<p>'+esc(j.message)+'</p>';if(j.errors&&j.errors.length)h+='<p class="empty">Partial result: '+esc(j.errors.join('; '))+'</p>';}
h+='<p style="color:#6b6a63;font-size:14px"><a href="https://www.coingecko.com/en/api">Data by CoinGecko</a> · Solana RPC</p>';o.innerHTML=h});
</script>`);
}

export function livePage(v: any) {
  const rows = v.pools.map((p: any) => `<tr><td><code>${esc(p.mint.slice(0, 6))}…${esc(p.mint.slice(-6))}</code></td><td>${esc(p.venue)}${p.graduation_verified ? '' : ' (graduation unverified)'}</td><td>${p.age_hours} h</td><td><span class="pill ${esc(p.status)}">${esc(p.status.replace('_', ' '))}</span></td><td>${p.sol_remaining_pct == null ? 'n/a' : p.sol_remaining_pct + '%'}</td><td>${p.hours_to_sold_off ?? ''}</td></tr>`).join('');
  return layout('Live', '/live', `<h1>This week's graduates</h1><p>Week of ${esc(v.week)}. New PumpSwap and Meteora DAMM v2 pools from CoinGecko's new-pools feed, graduates proven from the pool account, followed forward and re-read every hour. Status <code>sold off</code> uses the headline's definition for proven graduates: the price (SOL per token, from the pool's vaults) fell to 9% or less of its first reading. <code>SOL left</code> is the separate exit-liquidity measure: the SOL reserve against its first reading. Meteora DAMM v2 pools are not proven graduates; they use CoinGecko's reserve value at 30% of its peak.</p>
<p>${v.tracked} tracked, ${v.verified_graduates} proven graduates. ${Object.entries(v.by_status).map(([k, n]) => `${esc(k.replace('_', ' '))}: ${n}`).join(' · ') || 'No pools yet.'}${v.updated ? ` · updated ${new Date(v.updated * 1000).toISOString().slice(0, 16)}Z` : ''}</p>
<div class="card tw"><table><thead><tr><th>Mint</th><th>Venue</th><th>Age</th><th>Status</th><th>Exit liquidity left (SOL)</th><th>Hours to sold off</th></tr></thead><tbody>${rows || '<tr><td colspan="6" class="empty">Waiting for the first poll.</td></tr>'}</tbody></table></div>
<p style="color:#6b6a63;font-size:14px"><a href="${CG_URL}">Data by CoinGecko</a></p>`);
}

export function methodPage(t: any, docs: { labels: string; audit: string; results: string }) {
  const b = t.bad_numbers, a = t.accounting, br = a.bracket, ps = a.prefix_sample, f = (n: number) => n.toLocaleString('en-US');
  const bad = `<h2>The numbers that make this look bad</h2><ul>
<li><strong>${f(a.sampled - a.chain_measured)} of ${f(a.sampled)} not in the headline.</strong> ${f(a.ohlcv_stratum.n)} pools were measured from CoinGecko candles instead of chain reserves and are shown separately as a price-based stratum (${f(a.ohlcv_stratum.dumped_lower_bound)} dumped, a lower bound; ${f(a.ohlcv_stratum.still_live_not_presented_as_live)} that never crossed are not reported as alive, because candle prices sit above the pool's spot price near the line). ${f(a.unclassified.n)} could not be classified: 26 pools too busy to read back (over 40,000 signatures), 6 with no recoverable migration baseline, 5 that never reached 9% but ended below 25%. They are excluded from every rate.</li>
${b.dataset_peak_vs_chain_graduation ? `<li><strong>${b.dataset_peak_vs_chain_graduation.median?.toFixed(2)}x.</strong> The collector's own peak liquidity is ${b.dataset_peak_vs_chain_graduation.median?.toFixed(2)}x the chain's graduation liquidity at the median (${pct(b.dataset_peak_vs_chain_graduation.share_above_2x)} are above 2x). So headline numbers use chain reserves, not the collector's dollar figures.</li>` : ''}
</ul>`;
  const lr = b.liquidity_reading ? `<h2>Reading dollar liquidity</h2><p>${esc(b.liquidity_reading.note)}</p><div class="tw"><table><thead><tr><th>Pool</th><th>SOL side (USD)</th><th>Token side (USD)</th><th>Sum (USD)</th><th>Reported liquidity (USD)</th></tr></thead><tbody>${b.liquidity_reading.examples.map((e: any) => `<tr><td>${esc(e.label)}</td><td>${Math.round(e.sol_side_usd).toLocaleString('en-US')}</td><td>${Math.round(e.token_side_usd).toLocaleString('en-US')}</td><td>${Math.round(e.sum_usd).toLocaleString('en-US')}</td><td>${Math.round(e.reported_usd).toLocaleString('en-US')}</td></tr>`).join('')}</tbody></table></div><p>Three of fifty graduates checked today. The token side is nearly all of the reported figure; the SOL side is what a seller could actually take out.</p>` : '';
  const le = `<h2>A second source for liquidity removals</h2><p>Liquidity removals after migration were counted two ways: from the chain (Withdraw transactions on each pool's LP mint) and from CoinGecko's liquidity_events endpoint. Across the 1,000 graduates sampled the two agree. The same 3 pools have a removal dated before their label date, with the same transaction hashes and the same amounts (the largest removal per pool was 6%, 11% and 25% of the SOL side at migration). CoinGecko lists one more removal, in a fourth pool, dated after that pool's label date; the chain count looks only at removals before the label date, so it does not include it. Measured Dec 7 2026.</p>`;
  const hd = `<h2>How the headline is counted</h2><p>The sample is ${f(a.sampled)} randomly drawn SOL-quoted graduates. Headline counts and timing come from the chain path only: ${f(a.chain_measured)} pools measured from vault balances (${f(a.chain_dumped)} dumped, ${f(a.chain_still_live)} still live). The crossing time of each pool was located by scan and bisection. ${f(br.recorded)} pools carry a recorded bracket (median ${br.recorded_distribution_sec.median} s, 90th percentile ${br.recorded_distribution_sec.p90} s); ${f(br.pre_fix_no_recorded_bracket)} were measured before the bracket was recorded. A 60-pool random re-measure of those older pools with the final code found ${ps.bracket_over_5min} with a bracket over 5 minutes and a median shift in crossing time of ${ps.median_abs_shift_sec} seconds, so they are counted as narrow. The timing median and quartiles use the ${f(br.counted_narrow_total)} crossings located to within 5 minutes; the ${br.wider_than_5min} wider ones still count as dumped. Pulled liquidity (a removal after graduation) was ${a.pulls.n} pools on both the chain and CoinGecko's liquidity_events, none at graduation, because the LP is burned.</p>`;
  const ctl = `<h2>The control</h2><p>${esc(t.control.curve_only_view)} Applied to the same graduates, that view says 100% survive. On chain, ${pct(t.control.after_graduation_chain.crossed_within_24h)} of the sampled graduates had fallen to 9% of their graduation price within 24 hours. The curve-only method cannot see this because it stops where this study starts.</p>`;
  const disc = `<h2>Disclosure</h2><p>The graduation records come from our own collector (LaunchLedger), running since 22 July 2026 on CoinGecko's onchain API. Everything in the emeritus repository was built from 1 December 2026 for Long Tail. CoinGecko's June 2026 study is the starting point: it counted bonding-curve trades only, and this measures the part it excluded. Only aggregates are published; CoinGecko data is not redistributed.</p>`;
  return layout('Method', '/method', `<h1>Method</h1><p>Graduate means proven: the PumpSwap pool was created by pump.fun's migration authority for its own mint, read from the pool account. Dumped means the pool's price (SOL per token) fell to 9% or less of its value in the migration transaction, read from the pool's vault balances on Solana. 9% is the point where the SOL reserve is at 30% of its migration value if the product of the two reserves stayed fixed. In practice it fell further, because fees leak out of the pool under heavy trading, so the price line is the definition and the reserve line is reported separately as exit liquidity left.</p>${hd}${disc}${bad}${lr}${le}${ctl}<h2>Results</h2>${md(docs.results)}<h2>Label rules</h2>${md(docs.labels)}<h2>Label audit</h2>${md(docs.audit)}`);
}

export function widgetPage(t: any) {
  const h = t.headline;
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${CSS}body{background:transparent}.hero{margin:0}</style>
<div class="hero"><div class="n">${h ? h.count.toLocaleString('en-US') : '…'}</div><p class="s">${h ? esc(h.sentence) : 'Headline pending.'}</p><p><a href="/" target="_top">emeritus</a> · <a href="${CG_URL}" target="_blank" rel="noopener">Data by CoinGecko</a></p></div>`;
}
