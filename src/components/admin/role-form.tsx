'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useFailure } from '@/components/auth/use-failure';
import { FloatingInput, SelectField } from '@/components/forms/field';
import { useErrorText } from '@/components/forms/use-error-text';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PendingPlaceholder } from '@/components/ui/pending-placeholder';
import { callApi } from '@/lib/api/client';

const ROLES = [
  'super_admin',
  'factory_manager',
  'finance_officer',
  'gate_officer',
  'dispatcher',
  'client',
] as const;

/** Gives an account that already exists a staff role, or takes it away again. */
export function RoleForm() {
  const t = useTranslations('Admin');
  const errorText = useErrorText();
  const router = useRouter();
  const { show, message, failure } = useFailure();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<(typeof ROLES)[number]>('gate_officer');
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);

  async function save() {
    setPending(true);
    show(null);
    setSaved(false);
    const result = await callApi('/api/v1/admin/team', { body: { email, role } });
    setPending(false);
    if (!result.ok) return show(result);
    setEmail('');
    setSaved(true);
    router.refresh();
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      className="mt-6 space-y-3 rounded-2xl border border-steel-300 bg-card p-5"
    >
      {saved ? <Alert>{t('team.saved')}</Alert> : null}
      {message && !failure?.fields ? <Alert variant="error">{message}</Alert> : null}
      <div className="grid items-start gap-3 sm:grid-cols-[1fr_16rem_auto]">
        <FloatingInput
          label={t('team.email')}
          type="email"
          value={email}
          required
          autoComplete="off"
          onChange={(event) => setEmail(event.target.value)}
          error={errorText(failure?.fields?.email)}
        />
        <SelectField
          label={t('team.role')}
          value={role}
          onChange={(event) => setRole(event.target.value as typeof role)}
        >
          {ROLES.map((value) => (
            <option key={value} value={value}>
              {t(`roles.${value}`)}
            </option>
          ))}
        </SelectField>
        <Button
          type="submit"
          size="lg"
          className="sm:h-14"
          disabled={pending || !email.includes('@')}
        >
          {pending ? <PendingPlaceholder inline /> : t('team.save')}
        </Button>
      </div>
    </form>
  );
}
