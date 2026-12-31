import 'server-only';
import { redirect, unstable_rethrow } from 'next/navigation';
import { currentSession, landingPath, type Session } from './session';

/** The signed-in user for a page, or null when there is none (or the Auth server cannot be reached). */
export async function pageSession(): Promise<Session | null> {
  try {
    return await currentSession();
  } catch (error) {
    unstable_rethrow(error);
    console.error('Could not read the session', (error as Error).name);
    return null;
  }
}

/** For pages that need a signed-in user: anyone else goes to the sign-in screen and back again. */
export async function requirePageSession(locale: string, path: string): Promise<Session> {
  const session = await pageSession();
  if (!session) redirect(`/${locale}/auth?next=${encodeURIComponent(path)}`);
  return session;
}

/** Sends someone who still owes the authenticator step to it, keeping where they were going. */
export function requireSecondStep(locale: string, session: Session, path: string) {
  const target = landingPath(session, path);
  if (target.startsWith('/auth/mfa')) redirect(`/${locale}${target}`);
}

export const oneParam = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value : undefined;
