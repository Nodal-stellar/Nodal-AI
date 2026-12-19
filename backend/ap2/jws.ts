/**
 * backend/ap2/jws.ts
 *
 * Compact JWS verification for AP2 mandates (ES256 and EdDSA).
 */

import { createHash, createPublicKey, verify, type JsonWebKey } from 'crypto';
import { UnauthorizedError, ValidationError } from '../errors';

export type Jwk = JsonWebKey;

/** base64url SHA-256, the digest AP2 uses to link mandates together. */
export function digest(value: string): string {
  return createHash('sha256').update(value).digest('base64url');
}

function decodePart(part: string, name: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
    if (typeof value === 'object' && value !== null) return value as Record<string, unknown>;
  } catch {
    // Reported below.
  }
  throw new ValidationError(`AP2: token ${name} is not a JSON object`);
}

/** The algorithm a key may be used with. The token never gets to choose it. */
function algorithmFor(jwk: Jwk): 'ES256' | 'EdDSA' {
  if (jwk.kty === 'EC' && jwk.crv === 'P-256') return 'ES256';
  if (jwk.kty === 'OKP' && jwk.crv === 'Ed25519') return 'EdDSA';
  throw new ValidationError('AP2: key must be EC P-256 or Ed25519');
}

/**
 * Verify a compact JWS and return its payload. `resolveKey` maps the token's
 * `kid` to a key the operator trusts; returning undefined rejects the token.
 */
export function verifyJws(
  token: string,
  label: string,
  resolveKey: (kid: string | undefined) => Jwk | undefined
): Record<string, unknown> {
  const [header, payload, signature, ...rest] = token.split('.');
  if (!header || !payload || !signature || rest.length > 0) {
    throw new ValidationError(`AP2: ${label} is not a compact JWS`);
  }

  const { alg, kid, crit } = decodePart(header, 'header');
  const jwk = resolveKey(typeof kid === 'string' ? kid : undefined);
  if (!jwk) throw new UnauthorizedError(`AP2: ${label} is signed by an untrusted key`);
  if (crit !== undefined || alg !== algorithmFor(jwk)) {
    throw new UnauthorizedError(`AP2: ${label} uses an unsupported algorithm or header`);
  }

  const key = createPublicKey({ key: jwk, format: 'jwk' });
  const valid = verify(
    alg === 'ES256' ? 'sha256' : null,
    Buffer.from(`${header}.${payload}`),
    alg === 'ES256' ? { key, dsaEncoding: 'ieee-p1363' } : key,
    Buffer.from(signature, 'base64url')
  );
  if (!valid) throw new UnauthorizedError(`AP2: ${label} has an invalid signature`);

  return decodePart(payload, 'payload');
}
