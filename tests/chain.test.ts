import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { migrationAuthority, isAddress, b58decode, b58encode, classifyTx, parsePool, isGraduate, PUMPSWAP_ID } from '../lib/chain.ts';

const fx = (n: string) => JSON.parse(fs.readFileSync(new URL('./fixtures/' + n, import.meta.url), 'utf8'));

test('migration authority reproduces the creator of a real graduate pool', () => {
  // pool 4DuhsPXe... for mint uNMMbwMa...pump: its account's creator field was read from mainnet
  assert.equal(migrationAuthority('uNMMbwMagM2nvVFx8K1efKM8Gvh2LiisQxj64a5pump'), 'BoaodaS8vHbfJs8xdR69hEQuZqcyvSpzr4CPStP6tzRy');
});
test('a pool whose creator is not the authority is not a graduate', () => {
  const buf = new Uint8Array(301); buf.set(b58decode('C5UK5fgsLJDf7j1a2rMggw4JrtMzZyGYxbgjfxpSY4RH'), 11); buf.set(b58decode('uNMMbwMagM2nvVFx8K1efKM8Gvh2LiisQxj64a5pump'), 43);
  const p = parsePool(buf); assert.equal(p.creator, 'C5UK5fgsLJDf7j1a2rMggw4JrtMzZyGYxbgjfxpSY4RH'); assert.equal(isGraduate(p), false);
  buf.set(b58decode(migrationAuthority('uNMMbwMagM2nvVFx8K1efKM8Gvh2LiisQxj64a5pump')), 11); assert.equal(isGraduate(parsePool(buf)), true);
});
test('base58 round trip and address validation', () => {
  const a = 'So11111111111111111111111111111111111111112'; assert.equal(b58encode(b58decode(a)), a);
  assert.ok(isAddress(a)); assert.ok(!isAddress('hello')); assert.ok(!isAddress('0'.repeat(44))); assert.ok(!isAddress('<script>'));
  assert.equal(PUMPSWAP_ID.length >= 32, true);
});
test('recorded withdraw transaction: kind withdraw, the whole SOL side removed', () => {
  const f = fx('tx-withdraw.json'); const c = classifyTx(f.tx, f.quoteVault);
  assert.equal(c.kind, 'withdraw'); assert.ok(c.removedFraction !== null && c.removedFraction > 0.99);
});
test('recorded sell transaction: kind sell, SOL side shrinks but not a withdrawal', () => {
  const f = fx('tx-sell.json'); const c = classifyTx(f.tx, f.quoteVault);
  assert.equal(c.kind, 'sell'); assert.ok(c.pre != null && c.post != null && c.post < c.pre);
});
