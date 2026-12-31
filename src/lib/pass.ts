/**
 * Factory Pass QR format: `HMR2.<key id>.<customer code>.<signature>`, where the signature is
 * ECDSA P-256 / SHA-256 (base64url, raw r||s) over `HMR2.<key id>.<customer code>`. It carries no
 * personal data. Verification needs only the public key, so it also works offline at the gate.
 */
export const PASS_PREFIX = 'HMR2';
export const CUSTOMER_CODE_PATTERN =
  /^HMR-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{2}$/;
const PAYLOAD_PATTERN =
  /^HMR2\.([A-Za-z0-9_-]{1,32})\.(HMR-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{2})\.([A-Za-z0-9_-]{86})$/;

export type PassPayload = { kid: string; code: string; signature: string };
export type PublicKeys = Record<string, JsonWebKey>;

export const signingInput = (kid: string, code: string) => `${PASS_PREFIX}.${kid}.${code}`;

export const buildPayload = ({ kid, code, signature }: PassPayload) =>
  `${signingInput(kid, code)}.${signature}`;

export function parsePayload(text: string): PassPayload | null {
  const match = PAYLOAD_PATTERN.exec(text.trim());
  return match ? { kid: match[1]!, code: match[2]!, signature: match[3]! } : null;
}

export function base64UrlToBytes(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

/** `{"<kid>": <public JWK>, …}` as published in NEXT_PUBLIC_QR_PUBLIC_JWKS. Private parts are refused. */
export function parsePublicKeys(json: string | undefined): PublicKeys {
  if (!json) return {};
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return {};
  }
  if (!value || typeof value !== 'object') return {};
  const keys: PublicKeys = {};
  for (const [kid, jwk] of Object.entries(value as Record<string, JsonWebKey>)) {
    if (jwk?.kty === 'EC' && jwk.crv === 'P-256' && !('d' in jwk)) keys[kid] = jwk;
  }
  return keys;
}

export async function verifyPayload(text: string, keys: PublicKeys): Promise<PassPayload | null> {
  const parsed = parsePayload(text);
  if (!parsed) return null;
  const jwk = keys[parsed.kid];
  if (!jwk) return null;
  try {
    const key = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    );
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      base64UrlToBytes(parsed.signature),
      new TextEncoder().encode(signingInput(parsed.kid, parsed.code)),
    );
    return valid ? parsed : null;
  } catch {
    return null;
  }
}
