import { authClient } from '@/lib/api/auth';
import { enforceLimits, ipOf } from '@/lib/api/route';
import { safeNextPath } from '@/lib/auth/redirect';
import { aalOfToken, landingPath, sessionFrom } from '@/lib/dal/session';
import { localeSchema } from '@/lib/schemas/auth';

export const dynamic = 'force-dynamic';

/** Relative redirects only, so the Host header cannot send anyone elsewhere. */
const redirect = (location: string) =>
  new Response(null, {
    status: 303,
    headers: { location, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' },
  });

/** Where Google sign-in and emailed links land: exchanges the PKCE code for a session. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const cookieLocale = /(?:^|;\s*)NEXT_LOCALE=(\w{2})/.exec(
    request.headers.get('cookie') ?? '',
  )?.[1];
  const locale = localeSchema.parse(url.searchParams.get('locale') ?? cookieLocale);
  const next = url.searchParams.get('next');
  const to = (path: string) => redirect(`/${locale}${path}`);
  const toSettings = safeNextPath(next) === '/portal/settings';

  try {
    const failure = url.searchParams.get('error_code') ?? url.searchParams.get('error');
    if (failure) {
      if (toSettings)
        return to(
          `/portal/settings?error=${failure === 'identity_already_exists' ? 'identity' : 'link'}`,
        );
      return to(`/auth?error=${failure === 'otp_expired' ? 'link' : 'oauth'}`);
    }
    const code = url.searchParams.get('code');
    // Changing email: the first of the two confirmation links comes back without a code.
    if (!code) return to(toSettings ? '/portal/settings?notice=confirm-other' : '/auth?error=link');
    if (code.length > 500) return to('/auth?error=link');

    await enforceLimits(['authIp', ipOf(request)]);
    const supabase = await authClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.session)
      return to(toSettings ? '/portal/settings?error=link' : '/auth?error=link');

    const session = await sessionFrom(
      supabase,
      data.user,
      aalOfToken(data.session.access_token),
      'cookie',
    );
    return to(session ? landingPath(session, next) : '/portal');
  } catch (error) {
    console.error('Auth callback failed', (error as Error).message);
    return to('/auth?error=unavailable');
  }
}
