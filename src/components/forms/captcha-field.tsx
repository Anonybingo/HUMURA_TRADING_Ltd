'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { STANDIN_CAPTCHA_TOKEN, type CaptchaMode } from '@/lib/turnstile';

type TurnstileApi = {
  render(element: HTMLElement, options: Record<string, unknown>): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading: Promise<void> | null = null;

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error('turnstile'));
    };
    document.head.append(script);
  });
  return loading;
}

/** Token state for one form. Call `reset()` after every submit: Turnstile tokens work once. */
export function useCaptcha() {
  const [token, setToken] = useState('');
  const [round, setRound] = useState(0);
  const reset = useCallback(() => {
    setToken('');
    setRound((current) => current + 1);
  }, []);
  return { token, setToken, round, reset };
}

export type Captcha = ReturnType<typeof useCaptcha>;

/** The Cloudflare widget, or the local stand-in where test stand-ins are allowed. */
export function CaptchaField({
  mode,
  captcha,
  locale,
}: {
  mode: CaptchaMode;
  captcha: Captcha;
  locale: string;
}) {
  const t = useTranslations('Auth');
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const { setToken, round } = captcha;
  const siteKey = mode.kind === 'live' ? mode.siteKey : null;

  useEffect(() => {
    if (mode.kind === 'standin') setToken(STANDIN_CAPTCHA_TOKEN);
  }, [mode.kind, setToken, round]);

  useEffect(() => {
    if (!siteKey) return;
    let cancelled = false;
    loadTurnstile()
      .then(() => {
        if (cancelled || !box.current || !window.turnstile) return;
        widget.current = window.turnstile.render(box.current, {
          sitekey: siteKey,
          theme: 'light',
          size: 'flexible',
          language: locale === 'rw' ? 'auto' : locale,
          callback: (token: string) => setToken(token),
          'expired-callback': () => setToken(''),
          'error-callback': () => setToken(''),
        });
      })
      .catch(() => setToken(''));
    return () => {
      cancelled = true;
      if (widget.current) window.turnstile?.remove(widget.current);
      widget.current = null;
    };
  }, [siteKey, locale, setToken]);

  useEffect(() => {
    if (round > 0 && widget.current) window.turnstile?.reset(widget.current);
  }, [round]);

  if (mode.kind === 'off') return null;
  if (mode.kind === 'standin') return <p className="text-xs text-steel-500">{t('testMode')}</p>;
  return <div ref={box} role="group" aria-label={t('securityCheck')} className="min-h-[65px]" />;
}
