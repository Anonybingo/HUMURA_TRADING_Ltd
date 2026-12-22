import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

/** Mirrors the `account_status` enum in the database. */
export type AccountStatus =
  'incomplete_profile' | 'pending_approval' | 'approved' | 'rejected' | 'suspended';

const DOT: Record<AccountStatus, string> = {
  incomplete_profile: 'bg-steel-500',
  pending_approval: 'bg-verdict-pending',
  approved: 'bg-verdict-verified',
  rejected: 'bg-verdict-blocked',
  suspended: 'bg-verdict-invalid',
};

export function StatusPill({ status, label }: { status: AccountStatus; label: string }) {
  return (
    <Badge variant="outline">
      <span aria-hidden="true" className={cn('size-2 rounded-full', DOT[status])} />
      {label}
    </Badge>
  );
}
