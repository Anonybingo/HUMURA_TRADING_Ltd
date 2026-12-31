import { publicEnv } from '@/lib/env';

/**
 * Session cookies are HttpOnly: every auth call goes through the server, so page scripts never need to
 * read a token (and an injected script could not steal one).
 */
export function sessionCookieOptions() {
  return {
    path: '/',
    sameSite: 'lax' as const,
    httpOnly: true,
    secure: publicEnv.appUrl.startsWith('https://'),
  };
}
