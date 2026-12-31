import 'server-only';
import { ApiError, fromDbError } from '@/lib/api/errors';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { getBusiness } from './account';
import {
  PROFILE_COLUMNS,
  requireStaff,
  type AccountStatus,
  type Profile,
  type Session,
  type StaffRole,
} from './session';

/** Approvals, gate devices and staff are super_admin work. The database enforces this again. */
const ADMINS: StaffRole[] = ['super_admin'];

export type ApplicationRow = Pick<
  Profile,
  | 'id'
  | 'full_name'
  | 'requested_buyer_tier'
  | 'buyer_tier'
  | 'account_status'
  | 'onboarding_completed_at'
  | 'customer_code'
> & { business_name: string | null };

export async function listApplications(
  session: Session,
  status: AccountStatus,
): Promise<ApplicationRow[]> {
  requireStaff(session, ADMINS);
  const { data, error } = await session.supabase
    .from('profiles')
    .select(
      'id, full_name, requested_buyer_tier, buyer_tier, account_status, onboarding_completed_at, customer_code',
    )
    .eq('role', 'client')
    .eq('account_status', status)
    .order('onboarding_completed_at', { ascending: true })
    .limit(100);
  if (error) throw fromDbError(error);
  const rows = data as Omit<ApplicationRow, 'business_name'>[];
  if (!rows.length) return [];

  const names = await session.supabase
    .from('business_profiles')
    .select('profile_id, trading_name, legal_name')
    .in(
      'profile_id',
      rows.map((row) => row.id),
    );
  if (names.error) throw fromDbError(names.error);
  const byId = new Map(
    (
      names.data as { profile_id: string; trading_name: string | null; legal_name: string | null }[]
    ).map((b) => [b.profile_id, b.trading_name ?? b.legal_name]),
  );
  return rows.map((row) => ({ ...row, business_name: byId.get(row.id) ?? null }));
}

export async function getApplication(session: Session, id: string) {
  requireStaff(session, ADMINS);
  const { data: profile, error } = await session.supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', id)
    .eq('role', 'client')
    .maybeSingle<Profile>();
  if (error) throw fromDbError(error);
  if (!profile) throw new ApiError('not_found', 404);
  return { profile, business: await getBusiness(session, id) };
}

export type GateDevice = {
  id: string;
  device_label: string;
  status: 'active' | 'revoked';
  last_sync_at: string | null;
  revoked_at: string | null;
  created_at: string;
};

export async function listGateDevices(session: Session): Promise<GateDevice[]> {
  requireStaff(session, ADMINS);
  const { data, error } = await session.supabase
    .from('gate_devices')
    .select('id, device_label, status, last_sync_at, revoked_at, created_at')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw fromDbError(error);
  return data as GateDevice[];
}

export type StaffRow = Pick<
  Profile,
  'id' | 'full_name' | 'email' | 'phone' | 'role' | 'account_status'
>;

export async function listStaff(session: Session): Promise<StaffRow[]> {
  requireStaff(session, ADMINS);
  const { data, error } = await session.supabase
    .from('profiles')
    .select('id, full_name, email, phone, role, account_status')
    .neq('role', 'client')
    .order('full_name')
    .limit(100);
  if (error) throw fromDbError(error);
  return data as StaffRow[];
}

/**
 * Finds the one account whose sign-in email is this address and is verified. The profile email alone
 * is not enough: phone accounts type a contact email that nobody has proven they own.
 */
export async function findVerifiedAccount(session: Session, email: string): Promise<string | null> {
  requireStaff(session, ADMINS);
  const admin = createSupabaseAdminClient();
  if (!admin) throw new ApiError('unavailable', 503);
  const { data, error } = await session.supabase
    .from('profiles')
    .select('id')
    .eq('email', email)
    .limit(10);
  if (error) throw fromDbError(error);
  for (const { id } of data as { id: string }[]) {
    const { data: found } = await admin.auth.admin.getUserById(id);
    const user = found?.user;
    if (user?.email?.toLowerCase() === email && user.email_confirmed_at) return id;
  }
  return null;
}
