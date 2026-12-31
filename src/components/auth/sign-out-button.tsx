'use client';

import { LogOut } from 'lucide-react';
import { useLocale } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { PendingPlaceholder } from '@/components/ui/pending-placeholder';
import { callApi, goTo } from '@/lib/api/client';

/** `local` signs out this browser; `global` signs out every device. */
export function SignOutButton({
  scope = 'local',
  variant = 'ghost',
  children,
}: {
  scope?: 'local' | 'global';
  variant?: 'ghost' | 'outline';
  children: ReactNode;
}) {
  const locale = useLocale();
  const [pending, setPending] = useState(false);
  return (
    <Button
      type="button"
      variant={variant}
      disabled={pending}
      onClick={async () => {
        setPending(true);
        const result = await callApi('/api/v1/auth/sign-out', { body: { scope } });
        // A failed server call still leaves this page; the next one shows the truth.
        if (!result.ok && result.code === 'network') return setPending(false);
        goTo(locale, '/auth');
      }}
    >
      {pending ? <PendingPlaceholder inline /> : <LogOut aria-hidden />}
      {children}
    </Button>
  );
}
