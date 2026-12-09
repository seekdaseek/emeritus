// Renders docs/RESULTS.md from tables.json. Machine-written: edit lib/results-md.ts or the data, never the output.
const pct = (r: any, d = 1) => (r && r.p != null ? `${(r.p * 100).toFixed(d)}% (${(r.lo * 100).toFixed(d)}-${(r.hi * 100).toFixed(d)}%)` : 'n/a');
const num = (n: any) => (typeof n === 'number' ? n.toLocaleString('en-US') : 'n/a');
const hrs = (h: number | null) => (h == null ? 'n/a' : h < 1 ? `${Math.round(h * 60)} min` : `${h.toFixed(1)} h`);

export function renderResults(t: any): string {
  const p = t.population, d = t.deep, L: string[] = [];
  L.push('<!-- MACHINE-WRITTEN by scripts/build-study.ts from data/tables.json. Do not edit by hand. -->', '', '# Results: what happens after a Solana token graduates', '');
  L.push(`Generated ${t.generated}. ${t.attribution}`, '');
  L.push(t.headline ? `**${t.headline.sentence}** (Data provided by CoinGecko (onchain API) and Solana RPC.)` : `**Headline pending:** the chain-checked sample has ${d.n} of ${d.target} graduates so far. The headline is written only when it is complete.`, '');
  L.push('## 1. Who graduated (exact counts, every labelled PumpSwap pool)', '');
  L.push(`- Labelled PumpSwap pools: ${num(p.labelled_pools)}. Proven pump.fun graduates (pool created by the migration authority): ${num(p.graduates.n)}, of which SOL-quoted ${num(p.graduates.sol_quoted)}.`);
  L.push(`- Pools whose mint ends in "pump": ${num(p.suffix_pools.n)}; graduates among them: ${pct(p.share_of_suffix_pools_that_are_graduates)}. The suffix is not a graduate test.`, '');
  L.push('| group | pools | lp_removed | liquidity_collapsed | inactive | active |', '|---|---|---|---|---|---|');
  const row = (n: string, g: any, c: any) => L.push(`| ${n} | ${num(g)} | ${num(c.lp_removed)} | ${num(c.liquidity_collapsed)} | ${num(c.inactive)} | ${num(c.active)} |`);
  row('graduates (SOL)', p.graduates.sol_quoted, p.graduates.by_label30);
  row('"pump" suffix, not graduates', p.pump_suffix_not_graduates.n, p.pump_suffix_not_graduates.by_label30);
  row('other, not graduates', p.other_not_graduates.n, p.other_not_graduates.by_label30);
  L.push('', 'Counts are 30-day dataset labels (see LABELS.md). The names `lp_removed` and `liquidity_collapsed` describe a fall in dollar value, not who caused it.', '');
  L.push('## 2. Chain-checked sample', '');
  L.push(`${num(t.accounting.sampled)} randomly drawn SOL-quoted graduates; ${num(d.n)} measured from Solana vault balances at the 30-day label's date (the chain path, which carries the headline). ${num(t.accounting.ohlcv_stratum.n)} measured from CoinGecko candles are a separate price-based stratum (${num(t.accounting.ohlcv_stratum.dumped_lower_bound)} dumped, a lower bound); ${num(t.accounting.unclassified.n)} could not be classified.`, '');
  L.push('Shares of the chain-measured pools only; pools that could not be classified are counted in the paragraph above, not in these rates.', '', '| class | share (95% interval) |', '|---|---|');
  for (const c of ['dumped', 'still_live']) L.push(`| ${c} | ${pct(d.classes[c])} |`);
  L.push('', '## 3. Time to collapse', '', `Dumped: ${d.collapse.definition}. Hours from the migration transaction to the first transaction at or below that line. Quartiles use the ${num(t.accounting.bracket.counted_narrow_total)} crossings located to within 5 minutes (${num(t.accounting.bracket.recorded)} with a recorded bracket, ${num(t.accounting.bracket.pre_fix_no_recorded_bracket)} measured before it was recorded and counted narrow after a 60-pool re-measure: ${t.accounting.prefix_sample.bracket_over_5min} over 5 minutes, median shift ${t.accounting.prefix_sample.median_abs_shift_sec} s). ${t.accounting.bracket.wider_than_5min} wider ones still count as dumped.`, '');
  const h = d.collapse.hours_from_migration;
  L.push(`- Crossed the line: ${pct(d.collapse.crossed)}. Among those (n=${h.n}): 25th percentile ${hrs(h.p25)}, **median ${hrs(h.median)}**, 75th ${hrs(h.p75)}, 90th ${hrs(h.p90)}.`);
  L.push(`- Within 1 hour: ${pct(d.collapse.crossed_within.h1)}; within 24 hours: ${pct(d.collapse.crossed_within.h24)}; within 7 days: ${pct(d.collapse.crossed_within.h168)} (shares of the whole sample).`);
  const ct = d.collapse.crossing_transaction;
  L.push(`- The crossing transaction was a sell ${pct(ct.sell)}, a liquidity withdrawal ${pct(ct.withdraw)}, a buy ${pct(ct.buy)}, other ${pct(ct.other)}.`, '');
  L.push('## 4. Life table by venue (dataset labels)', '', 'Graduation is chain-proven only for PumpSwap. Other venues use the dataset labels as they are, so read them as upper bounds on how much was sold off.', '');
  L.push('| venue | 1d sold off | 7d | 30d | 90d |', '|---|---|---|---|---|');
  L.push(`| PumpSwap graduates (proven) | ${t.life_curve.map((x: any) => pct(x.sold_off, 0)).join(' | ')} |`);
  for (const [dex, v] of Object.entries(t.venue_life) as any) { if (dex === 'pumpswap') continue; L.push(`| ${dex} (unverified) | ${v.map((x: any) => pct(x.sold_off, 0)).join(' | ')} |`); }
  L.push('', '## 5. Survivors', '', `Graduates still active at 30 days: ${num(t.survivors.active.n)}. Median liquidity at graduation $${num(Math.round(t.survivors.active.median_t0_liquidity_usd || 0))} against $${num(Math.round(t.survivors.others.median_t0_liquidity_usd || 0))} for the rest. Authority data exists for only ${num(t.survivors.active.with_authority_data)} survivors (collector enrichment began Oct 31), too few to claim a pattern.`, '');
  L.push('## 6. Before and after pump.fun BOOST (Jul 29 2026)', '', t.boost.note, '');
  L.push('## 7. Control: the curve-only view', '', t.control.curve_only_view, '', `Chain view after graduation: ${pct(t.control.after_graduation_chain.crossed_within_1h)} had fallen to 9% of their graduation price within 1 hour, ${pct(t.control.after_graduation_chain.crossed_within_24h)} within 24 hours.`, '');
  L.push('## 8. The numbers that make this look bad', '');
  const b = t.bad_numbers;
  L.push(`- Not in the headline: ${num(t.accounting.sampled - t.accounting.chain_measured)} of ${num(t.accounting.sampled)} sampled graduates (${num(t.accounting.unclassified.n)} unclassified: pools too busy to read back, no migration baseline, ended between 9% and 25% of price; ${num(t.accounting.ohlcv_stratum.n)} in the candle-based stratum).`);
  if (b.dataset_peak_vs_chain_graduation) L.push(`- The dataset's own peak liquidity is ${b.dataset_peak_vs_chain_graduation.median?.toFixed(2)}x the chain's graduation liquidity at the median (n=${b.dataset_peak_vs_chain_graduation.n}); ${pct(b.dataset_peak_vs_chain_graduation.share_above_2x, 0)} are above 2x. This is why headline numbers use chain reserves.`);
  if (b.liquidity_reading) { L.push('', '## 9. Reading dollar liquidity', '', b.liquidity_reading.note, '', '| pool | SOL side (USD) | token side (USD) | sum (USD) | reported liquidity (USD) |', '|---|---|---|---|---|'); for (const e of b.liquidity_reading.examples) L.push(`| ${e.label} | ${num(Math.round(e.sol_side_usd))} | ${num(Math.round(e.token_side_usd))} | ${num(Math.round(e.sum_usd))} | ${num(Math.round(e.reported_usd))} |`); }
  L.push('');
  return L.join('\n');
}
