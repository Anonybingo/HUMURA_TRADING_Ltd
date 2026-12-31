import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { ConfigError } from '@/lib/env.server';
import { buildPayload, parsePublicKeys, verifyPayload } from '@/lib/pass';
import { signPass } from './qr-sign';
import { signWebhook, verifyWebhook } from './sms-hook';
import { processAvatar, processDocument, sniffKind, UploadError } from './uploads';

async function keyPair(kid: string) {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const priv = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const pub = await crypto.subtle.exportKey('jwk', pair.publicKey);
  return {
    env: {
      QR_SIGNING_KEY_ID: kid,
      QR_SIGNING_PRIVATE_JWK: JSON.stringify(priv),
      NEXT_PUBLIC_QR_PUBLIC_JWKS: JSON.stringify({ [kid]: pub }),
    },
    priv,
    pub,
  };
}

describe('Factory Pass signatures', () => {
  const code = 'HMR-7K2M-QX';

  it('signs a code that verifies with the public key only', async () => {
    const { env } = await keyPair('k1');
    const { kid, signature } = await signPass(code, env);
    const keys = parsePublicKeys(env.NEXT_PUBLIC_QR_PUBLIC_JWKS);
    const payload = buildPayload({ kid, code, signature });
    expect(await verifyPayload(payload, keys)).toMatchObject({ kid: 'k1', code });
    expect(await verifyPayload(payload.replace('7K2M', '7K2N'), keys)).toBeNull();
    expect(await verifyPayload(payload, {})).toBeNull();
  });

  it('refuses a mismatched key pair and published private keys', async () => {
    const a = await keyPair('k1');
    const b = await keyPair('k1');
    await expect(
      signPass(code, { ...a.env, NEXT_PUBLIC_QR_PUBLIC_JWKS: b.env.NEXT_PUBLIC_QR_PUBLIC_JWKS }),
    ).rejects.toThrow(ConfigError);
    expect(parsePublicKeys(JSON.stringify({ k1: a.priv }))).toEqual({});
  });
});

describe('Send SMS hook signatures', () => {
  const secret = `v1,whsec_${Buffer.from('a-test-secret-of-32-bytes-000000').toString('base64')}`;
  const body = '{"sms":{"otp":"123456"}}';
  const now = 1_800_000_000_000;
  const headers = (timestamp: number, signature?: string) =>
    new Headers({
      'webhook-id': 'msg_1',
      'webhook-timestamp': String(timestamp),
      'webhook-signature': signature ?? signWebhook(secret, 'msg_1', timestamp, body),
    });

  it('accepts a fresh, correct signature', () => {
    expect(verifyWebhook(body, headers(now / 1000), [secret], now)).toBe(true);
  });

  it('refuses a changed body, an old request and a wrong secret', () => {
    expect(verifyWebhook(`${body} `, headers(now / 1000), [secret], now)).toBe(false);
    expect(verifyWebhook(body, headers(now / 1000 - 3600), [secret], now)).toBe(false);
    const other = `v1,whsec_${Buffer.from('another-secret-of-32-bytes-11111').toString('base64')}`;
    expect(verifyWebhook(body, headers(now / 1000), [other], now)).toBe(false);
  });
});

describe('uploads', () => {
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>');

  it('identifies files by their first bytes and never accepts SVG', async () => {
    expect(sniffKind(svg)).toBeNull();
    await expect(processAvatar(svg)).rejects.toThrow(UploadError);
    await expect(processDocument(svg)).rejects.toThrow(UploadError);
    expect(sniffKind(new TextEncoder().encode('%PDF-1.7\n'))).toBe('pdf');
  });

  it('re-encodes a photo to a small square WebP without metadata', async () => {
    const jpeg = await sharp({
      create: { width: 900, height: 600, channels: 3, background: '#c8102e' },
    })
      .withMetadata({ exif: { IFD0: { Make: 'Camera' } } })
      .jpeg()
      .toBuffer();
    const out = await processAvatar(jpeg);
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe('webp');
    expect([meta.width, meta.height]).toEqual([512, 512]);
    expect(meta.exif).toBeUndefined();
    expect(out.byteLength).toBeLessThanOrEqual(256 * 1024);
  });
});
