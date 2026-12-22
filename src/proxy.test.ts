import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { proxy } from './proxy';

const request = (path: string, headers?: Record<string, string>) =>
  new NextRequest(new URL(path, 'http://localhost:3000'), headers ? { headers } : undefined);

describe('proxy', () => {
  it('gives protected routes a nonce policy and forbids caching', async () => {
    const response = await proxy(request('/en/admin'));
    expect(response.headers.get('content-security-policy')).toMatch(/'nonce-[A-Za-z0-9+/=]+'/);
    expect(response.headers.get('cache-control')).toContain('no-store');
  });

  it('gives public routes the static policy', async () => {
    const response = await proxy(request('/en'));
    expect(response.headers.get('content-security-policy')).not.toContain('nonce-');
  });

  it('does not forward a client-supplied nonce or CSP to the renderer', async () => {
    const response = await proxy(
      request('/en', {
        'x-nonce': 'attacker',
        'content-security-policy': "script-src 'nonce-attacker'",
      }),
    );
    // Next exposes forwarded request headers as x-middleware-request-* on the response.
    expect(response.headers.get('x-middleware-request-x-nonce')).toBeNull();
    expect(response.headers.get('x-middleware-request-content-security-policy')).toBeNull();
  });

  it('forwards the freshly generated nonce on protected routes', async () => {
    const response = await proxy(request('/en/portal', { 'x-nonce': 'attacker' }));
    const forwarded = response.headers.get('x-middleware-request-x-nonce');
    expect(forwarded).toBeTruthy();
    expect(forwarded).not.toBe('attacker');
    expect(response.headers.get('content-security-policy')).toContain(`'nonce-${forwarded}'`);
  });

  it('redirects a path without a locale to one with it', async () => {
    const response = await proxy(request('/', { 'accept-language': 'fr-FR,fr;q=0.9' }));
    expect(response.status).toBeGreaterThanOrEqual(300);
    expect(response.headers.get('location')).toBe('http://localhost:3000/fr');
  });
});
