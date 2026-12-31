import { authClient, callbackUrl } from '@/lib/api/auth';
import { apiRoute, enforceLimits, ipOf } from '@/lib/api/route';
import { safeNextPath } from '@/lib/auth/redirect';
import { localeSchema } from '@/lib/schemas/auth';

const redirect = (location: string) =>
  new Response(null, { status: 303, headers: { location, 'cache-control': 'no-store' } });

/** Sends the browser to Google (PKCE; the verifier stays in an HttpOnly cookie). */
export const GET = apiRoute(async (request) => {
  const url = new URL(request.url);
  const locale = localeSchema.parse(url.searchParams.get('locale'));
  try {
    await enforceLimits(['authIp', ipOf(request)]);
    const supabase = await authClient();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: callbackUrl(locale, safeNextPath(url.searchParams.get('next')) ?? '/portal'),
        skipBrowserRedirect: true,
        queryParams: { prompt: 'select_account' },
      },
    });
    if (error || !data.url) return redirect(`/${locale}/auth?error=oauth`);
    return redirect(data.url);
  } catch (error) {
    console.error('Google sign-in could not start', (error as Error).message);
    return redirect(`/${locale}/auth?error=unavailable`);
  }
});
