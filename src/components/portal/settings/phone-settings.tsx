'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState, type FormEvent } from 'react';
import { useFailure } from '@/components/auth/use-failure';
import { FloatingInput } from '@/components/forms/field';
import { OtpInput } from '@/components/forms/otp-input';
import { useErrorText } from '@/components/forms/use-error-text';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PendingPlaceholder } from '@/components/ui/pending-placeholder';
import { callApi } from '@/lib/api/client';
import { toE164 } from '@/lib/phone';

/** Adds or changes the sign-in number: a code is texted to the new number and typed here. */
export function PhoneSettings({ phone }: { phone: string | null }) {
  const t = useTranslations('Settings');
  const auth = useTranslations('Auth');
  const errorText = useErrorText();
  const { show, message, failure } = useFailure();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(0);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function send() {
    if (!toE164(value)) return setInvalid(true);
    setPending(true);
    show(null);
    const result = await callApi<{ phone: string; resendAfter: number }>('/api/v1/me/phone', {
      body: { phone: value },
    });
    setPending(false);
    if (!result.ok) return show(result);
    setSentTo(result.data.phone);
    setCode('');
    setWait(result.data.resendAfter);
  }

  async function verify(token: string) {
    if (pending || token.length !== 6 || !sentTo) return;
    setPending(true);
    show(null);
    const result = await callApi('/api/v1/me/phone/verify', { body: { phone: sentTo, token } });
    if (result.ok) return window.location.reload();
    setPending(false);
    setCode('');
    show(result);
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void (sentTo ? verify(code) : send());
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold">{t('phone')}</p>
          <p className="text-sm text-steel-700">{phone ?? t('noPhone')}</p>
        </div>
        {open ? null : (
          <Button type="button" variant="outline" onClick={() => setOpen(true)}>
            {phone ? t('changePhone') : t('addPhone')}
          </Button>
        )}
      </div>
      {open ? (
        <form noValidate onSubmit={submit} className="mt-3 space-y-3">
          {message ? <Alert variant="error">{message}</Alert> : null}
          {sentTo ? (
            <>
              <p role="status" className="text-sm text-steel-700">
                {auth('codeSentPhone', { phone: sentTo })}
              </p>
              <OtpInput
                label={auth('codeLabel')}
                value={code}
                onChange={(next) => {
                  setCode(next);
                  if (next.length === 6) void verify(next);
                }}
                autoFocus
                disabled={pending}
              />
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={pending || code.length !== 6}>
                  {pending ? <PendingPlaceholder inline /> : auth('verifyCode')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending || wait > 0}
                  onClick={() => void send()}
                >
                  {wait > 0 ? auth('resendIn', { seconds: wait }) : auth('resend')}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setSentTo(null)}>
                  {auth('changeNumber')}
                </Button>
              </div>
            </>
          ) : (
            <>
              <FloatingInput
                label={t('newPhone')}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                autoFocus
                hint={auth('phoneHint')}
                value={value}
                onChange={(event) => {
                  setValue(event.target.value);
                  setInvalid(false);
                }}
                error={errorText(invalid ? 'phone' : failure?.fields?.phone)}
              />
              <Button type="submit" disabled={pending}>
                {pending ? <PendingPlaceholder inline /> : auth('sendCode')}
              </Button>
            </>
          )}
        </form>
      ) : null}
    </div>
  );
}
