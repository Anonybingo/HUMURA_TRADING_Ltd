import { apiRoute, ok } from '@/lib/api/route';
import { getBusiness, passOf } from '@/lib/dal/account';
import { landingPath, requireSession } from '@/lib/dal/session';

/** The signed-in account: what a mobile app needs to draw its home screen. */
export const GET = apiRoute(async (request) => {
  const session = await requireSession(request);
  const business = await getBusiness(session);
  const p = session.profile;
  return ok({
    user: {
      id: p.id,
      role: p.role,
      status: p.account_status,
      name: p.full_name,
      email: p.email,
      phone: p.phone,
      locale: p.preferred_locale,
      tier: p.buyer_tier ?? p.requested_buyer_tier,
      rejectionReason: p.account_status === 'rejected' ? p.rejection_reason : null,
      aal: session.aal,
      hasTotp: session.hasTotp,
    },
    pass: passOf(p, business),
    next: landingPath(session),
  });
});
