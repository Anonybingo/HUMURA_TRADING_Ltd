#!/usr/bin/env node
/**
 * Creates an ECDSA P-256 key pair for Factory Pass QR codes and prints the three settings to add to
 * .env.local (or the Vercel project). Run it on your own machine and keep the private key secret.
 *
 *   node scripts/qr/generate-keys.mjs [key-id]
 *
 * To rotate later: create a new key id, keep the OLD public key inside NEXT_PUBLIC_QR_PUBLIC_JWKS so
 * passes already printed still verify, and switch the two QR_SIGNING_ values to the new key.
 */
const kid = process.argv[2] ?? `k${new Date().toISOString().slice(0, 7).replace('-', '')}`;
if (!/^[A-Za-z0-9_-]{1,32}$/.test(kid)) {
  console.error('The key id may use letters, digits, "-" and "_" (up to 32).');
  process.exit(1);
}

const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
  'sign',
  'verify',
]);
const pick = ({ kty, crv, x, y, d }) => (d ? { kty, crv, x, y, d } : { kty, crv, x, y });
const privateJwk = pick(await crypto.subtle.exportKey('jwk', pair.privateKey));
const publicJwk = pick(await crypto.subtle.exportKey('jwk', pair.publicKey));

console.log(`QR_SIGNING_KEY_ID=${kid}`);
console.log(`QR_SIGNING_PRIVATE_JWK=${JSON.stringify(privateJwk)}`);
console.log(`NEXT_PUBLIC_QR_PUBLIC_JWKS=${JSON.stringify({ [kid]: publicJwk })}`);
