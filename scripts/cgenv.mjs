// Reads the CoinGecko key from a local env file (never printed). Default path: /Volumes/D/_keys/emeritus/cg.env
import fs from 'node:fs';
const f = process.env.CG_ENV_FILE || '/Volumes/D/_keys/emeritus/cg.env';
const kv = Object.fromEntries(fs.readFileSync(f, 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
const pro = (kv.COINGECKO_PLAN || 'demo') !== 'demo';
export const CG_BASE = pro ? 'https://pro-api.coingecko.com/api/v3/onchain' : 'https://api.coingecko.com/api/v3/onchain';
export const CG_HEADERS = { accept: 'application/json', [pro ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key']: kv.COINGECKO_API_KEY };
