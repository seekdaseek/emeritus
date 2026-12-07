-- Deterministic audit sample: 40 per label for pump.fun graduates (PumpSwap pools, base mint ends in "pump"),
-- plus 40 lp_removed pools on PumpSwap whose base mint does not end in "pump". Order = fixed hash of pool id (seed-free).
.mode json
WITH base AS (
  SELECT p.id, p.pool_address, p.base_mint, p.quote_mint, p.dex, p.discovered_ts, p.pool_created_ts,
         p.t0_liquidity_usd, p.t0_price_usd, p.t0_mint_authority, p.t0_freeze_authority, l.label, l.evidence,
         CASE WHEN p.base_mint LIKE '%pump' THEN 'pump' ELSE 'nonpump' END AS grp,
         (p.id * 2654435761) % 1000003 AS h
  FROM pools p JOIN labels l ON l.pool_id=p.id AND l.horizon_days=30
  WHERE p.dex='pumpswap'
), ranked AS (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY grp, label ORDER BY h) AS rn FROM base
)
SELECT * FROM ranked
WHERE rn<=40 AND ((grp='pump' AND label IN ('lp_removed','liquidity_collapsed','inactive','active')) OR (grp='nonpump' AND label='lp_removed'))
ORDER BY grp,label,rn;
