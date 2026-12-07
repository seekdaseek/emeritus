.mode csv
.headers on
SELECT p.id, p.pool_address, p.base_mint, p.discovered_ts, p.pool_created_ts, p.t0_liquidity_usd, l.label AS label30,
       json_extract(l.evidence,'$.at_ts') AS at_ts, json_extract(l.evidence,'$.peak_liquidity_usd') AS peak_usd,
       (SELECT label FROM labels x WHERE x.pool_id=p.id AND x.horizon_days=1) AS label1,
       (SELECT label FROM labels x WHERE x.pool_id=p.id AND x.horizon_days=7) AS label7,
       (SELECT label FROM labels x WHERE x.pool_id=p.id AND x.horizon_days=90) AS label90
FROM pools p JOIN labels l ON l.pool_id=p.id AND l.horizon_days=30
WHERE p.dex='pumpswap' AND l.label IN ('lp_removed','liquidity_collapsed','inactive','active');
