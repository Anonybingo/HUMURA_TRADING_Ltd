'use client';

import { Check, Copy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useFailure } from '@/components/auth/use-failure';
import { FloatingInput } from '@/components/forms/field';
import { useErrorText } from '@/components/forms/use-error-text';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PendingPlaceholder } from '@/components/ui/pending-placeholder';
import { callApi } from '@/lib/api/client';

export type DeviceRow = { id: string; label: string; active: boolean; lastSeen: string | null };

/** Register a gate device (its token is shown once) and revoke devices, with a second click to confirm. */
export function DeviceManager({ devices }: { devices: DeviceRow[] }) {
  const t = useTranslations('Admin');
  const errorText = useErrorText();
  const router = useRouter();
  const { show, message, failure } = useFailure();
  const [label, setLabel] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function register() {
    setPending(true);
    show(null);
    setToken(null);
    setCopied(false);
    const result = await callApi<{ token: string }>('/api/v1/admin/devices', { body: { label } });
    setPending(false);
    if (!result.ok) return show(result);
    setLabel('');
    setToken(result.data.token);
    router.refresh();
  }

  async function revoke(id: string) {
    setPending(true);
    show(null);
    const result = await callApi(`/api/v1/admin/devices/${id}`, { method: 'DELETE' });
    setPending(false);
    setConfirming(null);
    if (!result.ok) return show(result);
    router.refresh();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(token ?? '');
      setCopied(true);
    } catch {
      // No clipboard access: the token is selectable on screen.
      setCopied(false);
    }
  }

  return (
    <div className="mt-6 space-y-6">
      {message && !failure?.fields ? <Alert variant="error">{message}</Alert> : null}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void register();
        }}
        className="flex flex-col gap-3 rounded-2xl border border-steel-300 bg-card p-5 sm:flex-row sm:items-start"
      >
        <FloatingInput
          className="grow"
          label={t('devices.label')}
          value={label}
          minLength={2}
          maxLength={80}
          required
          autoComplete="off"
          onChange={(event) => setLabel(event.target.value)}
          error={errorText(failure?.fields?.label)}
        />
        <Button
          type="submit"
          size="lg"
          className="sm:h-14"
          disabled={pending || label.trim().length < 2}
        >
          {pending ? <PendingPlaceholder inline /> : t('devices.register')}
        </Button>
      </form>

      {token ? (
        <div
          role="status"
          className="rounded-2xl border border-chill-200 bg-chill-100 p-5 text-chill-900"
        >
          <p className="font-bold">{t('devices.tokenOnce')}</p>
          <p className="mt-3 text-sm font-semibold">{t('devices.token')}</p>
          <p className="mt-1 rounded-lg border border-chill-200 bg-card px-3 py-2 font-mono text-sm break-all text-ink select-all">
            {token}
          </p>
          <Button type="button" variant="outline" className="mt-3" onClick={() => void copy()}>
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copied ? t('devices.copied') : t('devices.copy')}
          </Button>
        </div>
      ) : null}

      {devices.length === 0 ? (
        <p className="rounded-xl border border-dashed border-steel-300 p-8 text-center text-steel-700">
          {t('devices.empty')}
        </p>
      ) : (
        <ul className="divide-y divide-steel-200 rounded-xl border border-steel-300 bg-card">
          {devices.map((device) => (
            <li key={device.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 grow">
                <p className="truncate font-bold">{device.label}</p>
                <p className="text-sm text-steel-500">
                  {device.lastSeen
                    ? t('devices.lastSeen', { date: device.lastSeen })
                    : t('devices.never')}
                </p>
              </div>
              <Badge variant={device.active ? 'chill' : 'neutral'}>
                {device.active ? t('devices.active') : t('devices.revoked')}
              </Badge>
              {device.active && confirming !== device.id ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirming(device.id)}
                >
                  {t('devices.revoke')}
                </Button>
              ) : null}
              {confirming === device.id ? (
                <div className="flex w-full flex-wrap items-center gap-2">
                  <p className="grow text-sm font-semibold">
                    {t('devices.confirmRevoke', { name: device.label })}
                  </p>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={pending}
                    onClick={() => void revoke(device.id)}
                  >
                    {pending ? <PendingPlaceholder inline /> : t('devices.revoke')}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setConfirming(null)}
                  >
                    {t('cancel')}
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
