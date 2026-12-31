import { z } from 'zod';
import { ApiError, fromDbError } from '@/lib/api/errors';
import { apiRoute, enforceLimits, ipOf, ok, readJson } from '@/lib/api/route';
import { requireSession, requireStaff } from '@/lib/dal/session';
import { parsePublicKeys, verifyPayload } from '@/lib/pass';

const schema = z
  .object({
    qr: z.string().trim().max(300).optional(),
    code: z.string().trim().max(40).optional(),
    direction: z.enum(['entry', 'exit']),
    vehiclePlate: z.string().trim().max(12).optional(),
    note: z.string().trim().max(300).optional(),
  })
  .refine((v) => Boolean(v.qr) !== Boolean(v.code), { message: 'required', path: ['code'] });

/**
 * Gate check for a scanned QR or typed code. Needs a signed-in gate officer (with the authenticator
 * step) and a registered device token. The database decides the verdict and logs every attempt.
 */
export const POST = apiRoute(async (request) => {
  await enforceLimits(['gateIp', ipOf(request)]);
  const deviceToken = request.headers.get('x-gate-device-token') ?? '';
  if (!deviceToken || deviceToken.length > 200) throw new ApiError('forbidden', 403);
  const session = await requireSession(request);
  requireStaff(session, ['gate_officer', 'super_admin']);
  await enforceLimits(['gateDevice', deviceToken]);
  const body = await readJson(request, schema, 4_000);

  let code = body.code ?? '';
  if (body.qr) {
    const pass = await verifyPayload(
      body.qr,
      parsePublicKeys(process.env.NEXT_PUBLIC_QR_PUBLIC_JWKS),
    );
    // A forged or damaged QR is logged as an invalid attempt, without looking anyone up.
    code = pass?.code ?? 'BAD-SIGNATURE';
  }

  const { data, error } = await session.supabase.rpc('verify_gate_code', {
    p_device_token: deviceToken,
    p_code: code,
    p_direction: body.direction,
    p_method: body.qr ? 'qr' : 'manual_code',
    p_vehicle_plate: body.vehiclePlate || null,
    p_note: body.note || null,
  });
  if (error) throw fromDbError(error);
  const result = data as {
    verdict: 'verified' | 'pending' | 'blocked' | 'invalid';
    display_name?: string;
    tier?: string;
    plates?: string[];
    pickups?: unknown[];
  };
  return ok({
    verdict: result.verdict,
    name: result.display_name ?? null,
    tier: result.tier ?? null,
    plates: result.plates ?? [],
    pickups: result.pickups ?? [],
  });
});
