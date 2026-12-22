import { CircleAlert, CircleCheck, CircleX, Clock } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Mirrors the `gate_result` values: colour is never the only signal (icon + title carry it too). */
export type Verdict = 'verified' | 'pending' | 'blocked' | 'invalid';

const STYLES: Record<Verdict, { className: string; Icon: typeof CircleCheck }> = {
  verified: { className: 'bg-verdict-verified', Icon: CircleCheck },
  pending: { className: 'bg-verdict-pending', Icon: Clock },
  blocked: { className: 'bg-verdict-blocked', Icon: CircleX },
  invalid: { className: 'bg-verdict-invalid', Icon: CircleAlert },
};

export function VerdictPanel({
  verdict,
  title,
  children,
}: {
  verdict: Verdict;
  title: string;
  children?: ReactNode;
}) {
  const { className, Icon } = STYLES[verdict];
  return (
    <div className={cn('flex items-center gap-4 rounded-lg p-5 text-white', className)}>
      <Icon aria-hidden="true" className="size-10 shrink-0" />
      <div>
        <p className="text-2xl font-extrabold tracking-wide uppercase">{title}</p>
        {children ? <div className="text-sm">{children}</div> : null}
      </div>
    </div>
  );
}
