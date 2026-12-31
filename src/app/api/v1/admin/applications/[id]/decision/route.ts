import { z } from 'zod';
import { ApiError, fromDbError } from '@/lib/api/errors';
import { apiRoute, enforceLimits, ok, readJson } from '@/lib/api/route';
import { requireSession, requireStaff } from '@/lib/dal/session';
import { BUYER_TIERS } from '@/lib/schemas/auth';
import { signPass } from '@/services/qr-sign';

const reason = z.string().trim().min(3, 'required').max(500);
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('approve'), tier: z.enum(BUYER_TIERS) }),
  z.object({ action: z.literal('reject'), reason }),
  z.object({ action: z.literal('suspend'), reason }),
  z.object({ action: z.literal('reactivate') }),
]);

type Context = { params: Promise<{ id: string }> };

export const POST = apiRoute<Context>(async (request, { params }) => {
  const session = await requireSession(request);
  requireStaff(session, ['super_admin']);
  await enforceLimits(['adminAction', session.user.id]);
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) throw new ApiError('not_found', 404);
  const body = await readJson(request, schema);
  const db = session.supabase;

  if (body.action !== 'approve') {
    const { data, error } = await db.rpc('set_client_status', {
      p_profile_id: id.data,
      p_action: body.action,
      p_reason: 'reason' in body ? body.reason : null,
    });
    if (error) throw fromDbError(error);
    return ok({ status: data });
  }

  const { data: target, error: lookupError } = await db
    .from('profiles')
    .select('customer_code')
    .eq('id', id.data)
    .maybeSingle<{ customer_code: string | null }>();
  if (lookupError) throw fromDbError(lookupError);
  if (!target) throw new ApiError('not_found', 404);

  // A returning client keeps the code and signed pass they already have.
  if (target.customer_code) {
    const { error } = await db.rpc('approve_client', {
      p_profile_id: id.data,
      p_buyer_tier: body.tier,
    });
    if (error) throw fromDbError(error);
    return ok({ status: 'approved', customerCode: target.customer_code });
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const code = await db.rpc('generate_customer_code');
    if (code.error) throw fromDbError(code.error);
    const customerCode = code.data as string;
    const { kid, signature } = await signPass(customerCode);
    const { error } = await db.rpc('approve_client', {
      p_profile_id: id.data,
      p_buyer_tier: body.tier,
      p_customer_code: customerCode,
      p_qr_key_id: kid,
      p_qr_signature: signature,
    });
    if (!error) return ok({ status: 'approved', customerCode });
    if (!error.message.includes('HM_CODE_COLLISION')) throw fromDbError(error);
  }
  throw new ApiError('server_error', 500);
});
