import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc16xmodem, encodeStrKey, randomKeypair } from '../lib/keys.mjs';

test('crc16xmodem matches the reference check value', () => {
  assert.equal(crc16xmodem(Buffer.from('123456789')), 0x31c3);
});

test('encodes the all-zero public key as the known G-address', () => {
  assert.equal(
    encodeStrKey(6 << 3, Buffer.alloc(32)),
    'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF'
  );
});

test('random keypairs have the Stellar shape', () => {
  const kp = randomKeypair();
  assert.match(kp.publicKey, /^G[A-Z2-7]{55}$/);
  assert.match(kp.secret, /^S[A-Z2-7]{55}$/);
  assert.notEqual(randomKeypair().secret, kp.secret);
});
