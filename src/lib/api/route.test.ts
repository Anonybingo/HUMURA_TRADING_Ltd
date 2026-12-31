import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ApiError, fromAuthError, fromDbError } from './errors';
import { apiRoute, assertSameOrigin, readBytes, readJson } from './route';

const post = (headers: Record<string, string> = {}, body = '{}') =>
  new Request('http://localhost:3000/api/v1/x', {
    method: 'POST',
    headers: { host: 'localhost:3000', ...headers },
    body,
  });

describe('same-origin check', () => {
  it.each([
    [{}],
    [{ origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' }],
    [{ origin: 'https://evil.example', authorization: 'Bearer abc' }],
  ])('allows %o', (headers) => {
    expect(() => assertSameOrigin(post(headers))).not.toThrow();
  });

  it.each([
    [{ origin: 'https://evil.example' }],
    [{ 'sec-fetch-site': 'cross-site' }],
    [{ origin: 'null' }],
  ])('refuses %o', (headers) => {
    expect(() => assertSameOrigin(post(headers))).toThrow('forbidden');
  });
});

describe('request bodies', () => {
  it('stops reading past the limit', async () => {
    await expect(readBytes(post({}, 'x'.repeat(50)), 10)).rejects.toThrow('bad_request');
    await expect(readBytes(post({}, 'abc'), 10)).resolves.toHaveLength(3);
  });

  it('names the fields that are wrong', async () => {
    const schema = z.object({ name: z.string().min(2, 'required'), age: z.number() });
    const error = await readJson(post({}, '{"name":""}'), schema).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).fields).toEqual({ name: 'required', age: 'invalid' });
  });

  it('refuses broken JSON', async () => {
    await expect(readJson(post({}, '{'), z.object({}))).rejects.toThrow('bad_request');
  });
});

describe('error answers', () => {
  it('returns the error shape and never leaks internals', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const route = apiRoute(async () => {
      throw new Error('secret detail');
    });
    const response = await route(post(), {});
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: { code: 'server_error' } });
    expect(response.headers.get('cache-control')).toBe('no-store');
    spy.mockRestore();
  });

  it('maps Auth and database errors', () => {
    expect(fromAuthError({ code: 'invalid_credentials' }).status).toBe(401);
    expect(fromAuthError({ code: 'otp_expired' }).code).toBe('invalid_code');
    expect(fromAuthError({ code: 'captcha_failed' }).code).toBe('captcha_failed');
    expect(fromDbError({ message: 'HM_MFA_REQUIRED' }).code).toBe('mfa_required');
    expect(
      fromDbError({ message: 'HM_INVALID_INPUT', details: 'field:tin_number' }).fields,
    ).toEqual({
      tin_number: 'invalid',
    });
  });
});
