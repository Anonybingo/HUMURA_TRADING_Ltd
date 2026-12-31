import 'server-only';
import { redirect } from 'next/navigation';
import { requirePageSession, requireSecondStep } from './page-session';
import { isActiveStaff, landingPath } from './session';

/** Every admin page: an active staff account that has passed the authenticator step. */
export async function requireStaffPage(locale: string, path: string) {
  const session = await requirePageSession(locale, path);
  if (!isActiveStaff(session.profile)) redirect(`/${locale}${landingPath(session, null)}`);
  requireSecondStep(locale, session, path);
  return { session, superAdmin: session.profile.role === 'super_admin' };
}
