/**
 * The only places a `next` parameter may send someone after signing in. Anything else (other sites,
 * protocol-relative URLs, backslash tricks, unknown pages) falls back to the role's home page.
 */
const LOCALE_PREFIX = /^\/(en|rw|fr)(?=\/|$)/;
const EXACT = [
  '/portal',
  '/portal/onboarding',
  '/portal/settings',
  '/auth/reset',
  '/admin',
  '/admin/devices',
  '/admin/team',
];
const APPLICATION = /^\/admin\/applications\/[0-9a-f-]{36}$/;

export function safeNextPath(next: unknown): string | null {
  if (
    typeof next !== 'string' ||
    !next.startsWith('/') ||
    next.startsWith('//') ||
    next.includes('\\')
  )
    return null;
  let pathname: string;
  try {
    const url = new URL(next, 'https://humura.invalid');
    if (url.host !== 'humura.invalid') return null;
    pathname = url.pathname;
  } catch {
    return null;
  }
  const path = pathname.replace(LOCALE_PREFIX, '').replace(/\/+$/, '') || '/';
  return EXACT.includes(path) || APPLICATION.test(path) ? path : null;
}
