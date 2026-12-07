.mode csv
.headers on
-- aggregates only: label counts by venue and horizon, plus pools per week
SELECT p.dex, l.horizon_days, l.label, COUNT(*) AS n FROM pools p JOIN labels l ON l.pool_id=p.id
WHERE p.dex IN ('pumpswap','meteora-damm-v2','raydium-clmm','raydium','meteora-dbc') GROUP BY 1,2,3 ORDER BY 1,2,3;
