// Stellar ed25519 keys with node:crypto only, so the scaffolder has no dependencies.
// StrKey = base32(versionByte || payload || crc16xmodem LE), per SEP-23.
import { generateKeyPairSync } from 'node:crypto';

const VERSION_PUBLIC = 6 << 3; // 'G'
const VERSION_SEED = 18 << 3; // 'S'
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function crc16xmodem(bytes) {
  let crc = 0;
  for (const b of bytes) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

function base32(bytes) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function encodeStrKey(version, payload) {
  const body = Buffer.concat([Buffer.from([version]), payload]);
  const crc = crc16xmodem(body);
  return base32(Buffer.concat([body, Buffer.from([crc & 0xff, crc >> 8])]));
}

/** A fresh random keypair as `{ publicKey: 'G…', secret: 'S…' }`. */
export function randomKeypair() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  // Raw 32-byte keys are the tail of the SPKI / PKCS#8 DER encodings.
  const pub = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  const seed = privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32);
  return {
    publicKey: encodeStrKey(VERSION_PUBLIC, pub),
    secret: encodeStrKey(VERSION_SEED, seed),
  };
}

const FRIENDBOT = {
  testnet: 'https://friendbot.stellar.org',
  futurenet: 'https://friendbot-futurenet.stellar.org',
};

/** Fund an account via Friendbot. Resolves false (never throws) on failure. */
export async function fundWithFriendbot(network, publicKey, fetchImpl = fetch) {
  const url = FRIENDBOT[network];
  if (!url) return false;
  try {
    const res = await fetchImpl(`${url}?addr=${encodeURIComponent(publicKey)}`, {
      signal: AbortSignal.timeout(30_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
