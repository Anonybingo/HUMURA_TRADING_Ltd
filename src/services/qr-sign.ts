import 'server-only';
import { ConfigError } from '@/lib/env.server';
import { buildPayload, parsePublicKeys, signingInput, verifyPayload } from '@/lib/pass';

type Env = Record<string, string | undefined>;

/**
 * Signs a customer code with the server-only private key. The result is checked against the published
 * public key before it is stored, so a mismatched pair fails at approval time instead of at the gate.
 */
export async function signPass(
  code: string,
  env: Env = process.env,
): Promise<{ kid: string; signature: string }> {
  const kid = env.QR_SIGNING_KEY_ID?.trim();
  const raw = env.QR_SIGNING_PRIVATE_JWK?.trim();
  if (!kid || !raw)
    throw new ConfigError('QR_SIGNING_KEY_ID and QR_SIGNING_PRIVATE_JWK are not set');
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(kid))
    throw new ConfigError('QR_SIGNING_KEY_ID has invalid characters');

  let jwk: JsonWebKey;
  try {
    jwk = JSON.parse(raw) as JsonWebKey;
  } catch {
    throw new ConfigError('QR_SIGNING_PRIVATE_JWK is not valid JSON');
  }
  const key = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const bytes = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(signingInput(kid, code)),
  );
  const signature = Buffer.from(bytes).toString('base64url');

  const published = parsePublicKeys(env.NEXT_PUBLIC_QR_PUBLIC_JWKS);
  if (!(await verifyPayload(buildPayload({ kid, code, signature }), published))) {
    throw new ConfigError(
      `NEXT_PUBLIC_QR_PUBLIC_JWKS does not contain the public key matching "${kid}"`,
    );
  }
  return { kid, signature };
}
