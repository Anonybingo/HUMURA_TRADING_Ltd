/**
 * Content-Security-Policy builder. Pure and dependency-free, so it is unit tested and shared by
 * `src/proxy.ts`.
 *
 * Two policies:
 *  - Protected surfaces (auth, portal, gate, admin): per-request nonce + 'strict-dynamic'. These routes
 *    render dynamically, which is what lets Next.js stamp the nonce on its own scripts.
 *  - Public pages: a static policy. Statically generated HTML cannot carry a per-request nonce, so the
 *    inline bootstrap scripts need 'unsafe-inline'. Everything else stays locked to this origin.
 *
 * Styles allow 'unsafe-inline' in both: React style attributes and UI-library <style> tags need it, and
 * style injection cannot execute code.
 */
export const PROTECTED_SEGMENTS: readonly string[] = ['auth', 'portal', 'gate', 'admin'];

const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';
const GOOGLE_ACCOUNTS_ORIGIN = 'https://accounts.google.com';

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** True when the path (with or without a locale prefix) belongs to an authenticated surface. */
export function isProtectedPath(pathname: string, locales: readonly string[]): boolean {
  const segments = pathname
    .split('/')
    .filter(Boolean)
    .map((segment) => safeDecode(segment).toLowerCase());
  const [first, second] = segments;
  const surface = first !== undefined && locales.includes(first) ? second : first;
  return surface !== undefined && PROTECTED_SEGMENTS.includes(surface);
}

export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

function supabaseOrigins(url: string | undefined): { http: string[]; ws: string[] } {
  const none = { http: [], ws: [] };
  if (!url) return none;
  try {
    const { origin, protocol } = new URL(url);
    if (protocol !== 'https:' && protocol !== 'http:') return none;
    return { http: [origin], ws: [origin.replace(/^http/, 'ws')] };
  } catch {
    return none;
  }
}

export type CspInput = {
  /** Present only for protected surfaces. */
  nonce?: string | undefined;
  supabaseUrl?: string | undefined;
  isDev: boolean;
  isHttps: boolean;
};

export function buildContentSecurityPolicy(input: CspInput): string {
  const { nonce, supabaseUrl, isDev, isHttps } = input;
  const supabase = supabaseOrigins(supabaseUrl);

  const scripts = nonce
    ? ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", TURNSTILE_ORIGIN]
    : ["'self'", "'unsafe-inline'"];
  // React uses eval for dev-only error overlays. Never in production.
  if (isDev) scripts.push("'unsafe-eval'");

  const directives: ReadonlyArray<readonly [string, readonly string[]]> = [
    ['default-src', ["'self'"]],
    ['script-src', scripts],
    ['style-src', ["'self'", "'unsafe-inline'"]],
    ['img-src', ["'self'", 'blob:', 'data:', ...supabase.http]],
    ['font-src', ["'self'"]],
    [
      'connect-src',
      [
        "'self'",
        ...supabase.http,
        ...supabase.ws,
        ...(isDev ? ['ws://localhost:*', 'ws://127.0.0.1:*'] : []),
      ],
    ],
    ['frame-src', nonce ? [TURNSTILE_ORIGIN] : ["'none'"]],
    ['worker-src', ["'self'", 'blob:']],
    ['manifest-src', ["'self'"]],
    ['media-src', ["'self'", 'blob:']],
    ['object-src', ["'none'"]],
    ['base-uri', ["'self'"]],
    ['form-action', nonce ? ["'self'", ...supabase.http, GOOGLE_ACCOUNTS_ORIGIN] : ["'self'"]],
    ['frame-ancestors', ["'none'"]],
  ];

  const policy = directives.map(([name, values]) => `${name} ${values.join(' ')}`);
  if (isHttps) policy.push('upgrade-insecure-requests');
  return policy.join('; ');
}
