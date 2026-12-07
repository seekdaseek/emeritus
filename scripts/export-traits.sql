.mode csv
.headers on
SELECT p.pool_address, p.t0_liquidity_usd, p.t0_mint_authority IS NULL AS mint_auth_null, p.t0_freeze_authority IS NULL AS freeze_auth_null,
       p.t0_enrich_ts IS NOT NULL AS enriched,
       json_extract(h.top20_json,'$.distribution_percentage.top_10') AS top10_pct,
       json_extract(h.top20_json,'$.count') AS holder_count
FROM pools p JOIN labels l ON l.pool_id=p.id AND l.horizon_days=30 LEFT JOIN holders_t0 h ON h.pool_id=p.id
WHERE p.dex='pumpswap' AND l.label IN ('lp_removed','liquidity_collapsed','inactive','active');
