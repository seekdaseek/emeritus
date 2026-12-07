// Solana helpers without @solana/web3.js: base58, PumpSwap pool account parsing, the pump.fun migration-authority test.
import { createHash } from 'node:crypto';
import { ed25519 } from '@noble/curves/ed25519';

export const PUMPSWAP_ID = 'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA';
export const PUMP_ID = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';
export const WSOL = 'So11111111111111111111111111111111111111112';
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function b58encode(bytes: Uint8Array): string {
  let n = 0n; for (const x of bytes) n = n * 256n + BigInt(x);
  let s = ''; while (n > 0n) { s = ALPHABET[Number(n % 58n)] + s; n /= 58n; }
  for (const x of bytes) { if (x === 0) s = '1' + s; else break; }
  return s;
}
export function b58decode(str: string): Uint8Array {
  let n = 0n;
  for (const ch of str) { const i = ALPHABET.indexOf(ch); if (i < 0) throw new Error('bad base58'); n = n * 58n + BigInt(i); }
  const out: number[] = []; while (n > 0n) { out.unshift(Number(n % 256n)); n /= 256n; }
  for (const ch of str) { if (ch === '1') out.unshift(0); else break; }
  return Uint8Array.from(out);
}
/** A syntactically valid Solana address: base58 decoding to 32 bytes. */
export function isAddress(s: string): boolean {
  if (typeof s !== 'string' || s.length < 32 || s.length > 44) return false;
  try { return b58decode(s).length === 32; } catch { return false; }
}

function onCurve(bytes: Uint8Array): boolean {
  try { ed25519.ExtendedPoint.fromHex(bytes); return true; } catch { return false; }
}
/** findProgramAddress: first bump from 255 down that lands off the ed25519 curve. */
export function findPda(seeds: Uint8Array[], programId: string): string {
  const prog = b58decode(programId);
  for (let bump = 255; bump >= 0; bump--) {
    const h = createHash('sha256');
    for (const s of seeds) h.update(s);
    h.update(Uint8Array.of(bump)); h.update(prog); h.update('ProgramDerivedAddress');
    const d = new Uint8Array(h.digest());
    if (!onCurve(d)) return b58encode(d);
  }
  throw new Error('no bump');
}
/** The only address that signs a pump.fun migration for this mint. */
export function migrationAuthority(mint: string): string {
  return findPda([new TextEncoder().encode('pool-authority'), b58decode(mint)], PUMP_ID);
}

export interface PumpSwapPool {
  index: number; creator: string; base: string; quote: string; lpMint: string;
  baseVault: string; quoteVault: string; lpSupply: string; coinCreator: string | null;
}
/** PumpSwap Pool account: disc(8) bump(1) index(2) creator base quote lp_mint base_vault quote_vault lp_supply(8) coin_creator. */
export function parsePool(buf: Uint8Array): PumpSwapPool {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let o = 8 + 1; const index = dv.getUint16(o, true); o += 2;
  const k = () => { const s = b58encode(buf.subarray(o, o + 32)); o += 32; return s; };
  const creator = k(), base = k(), quote = k(), lpMint = k(), baseVault = k(), quoteVault = k();
  const lpSupply = dv.getBigUint64(o, true).toString(); o += 8;
  const coinCreator = buf.length >= o + 32 ? k() : null;
  return { index, creator, base, quote, lpMint, baseVault, quoteVault, lpSupply, coinCreator };
}
/** Graduate = created by the pump.fun migration authority for its own base mint. */
export const isGraduate = (p: PumpSwapPool) => p.creator === migrationAuthority(p.base);

/** Quote/base vault balance in a parsed transaction, before or after it ran (UI amount), or null if the vault is not in it. */
export function vaultAmount(tx: any, vault: string, when: 'pre' | 'post'): number | null {
  const keys: string[] = tx.transaction.message.accountKeys.map((k: any) => k.pubkey || k);
  const idx = keys.indexOf(vault); if (idx < 0) return null;
  const e = (tx.meta?.[when === 'pre' ? 'preTokenBalances' : 'postTokenBalances'] || []).find((x: any) => x.accountIndex === idx);
  return e ? Number(e.uiTokenAmount.uiAmountString) : null;
}
/** What a PumpSwap transaction did, from its logs, and how much of the vault's SOL it moved. */
export function classifyTx(tx: any, quoteVault: string) {
  const logs: string[] = tx.meta?.logMessages || [];
  const kind = logs.some((l) => /Instruction: Withdraw/.test(l)) ? 'withdraw' : logs.some((l) => /Instruction: Sell/.test(l)) ? 'sell' : logs.some((l) => /Instruction: Buy/.test(l)) ? 'buy' : 'other';
  const pre = vaultAmount(tx, quoteVault, 'pre'), post = vaultAmount(tx, quoteVault, 'post');
  return { kind, pre, post, removedFraction: pre && post != null ? (pre - post) / pre : null };
}
