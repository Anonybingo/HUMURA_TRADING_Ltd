'use client';

import { Hotel, Store, User, Warehouse } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { QRCodeSVG } from 'qrcode.react';
import { Logo } from '@/components/brand/logo';
import { Badge } from '@/components/ui/badge';
import type { BuyerTier } from '@/lib/schemas/auth';
import { cn } from '@/lib/utils';

const TIER_ICONS = { retail: Store, wholesale: Warehouse, hospitality: Hotel } as const;

export type PassCardProps = {
  /** Watermarked, without a code or QR: what an applicant sees before approval. */
  preview?: boolean;
  name?: string;
  business?: string;
  tier?: BuyerTier | null;
  photoUrl?: string | null;
  code?: string | null;
  qrPayload?: string | null;
  approvedOn?: string | null;
  className?: string;
};

/** The laminated gate badge. The live preview and the issued pass are the same card. */
export function PassCard({
  preview = false,
  name,
  business,
  tier,
  photoUrl,
  code,
  qrPayload,
  approvedOn,
  className,
}: PassCardProps) {
  const t = useTranslations('Pass');
  const common = useTranslations('Common');
  const TierIcon = tier ? TIER_ICONS[tier] : null;
  const issued = !preview && code && qrPayload;

  return (
    <figure
      data-pass-card={preview ? 'preview' : 'issued'}
      aria-label={preview ? t('previewLabel') : t('passLabel')}
      className={cn(
        'relative w-full max-w-[20rem] overflow-hidden rounded-2xl border border-steel-300 bg-card text-ink shadow-xl shadow-ink/10 [print-color-adjust:exact] print:shadow-none',
        className,
      )}
    >
      <div
        aria-hidden
        className="pass-steel flex h-9 items-center justify-center border-b border-steel-300"
      >
        <span className="h-2.5 w-14 rounded-full border border-steel-500/60 bg-ice-50 shadow-inner" />
      </div>
      <div className="flex items-center justify-between gap-2 border-b-4 border-crimson-600 px-4 py-3">
        <Logo />
        <p className="text-right text-xs leading-tight font-bold text-steel-700">{t('title')}</p>
      </div>
      <div className="flex gap-3 px-4 pt-4">
        <div className="size-20 shrink-0 overflow-hidden rounded-lg border border-steel-300 bg-chill-100">
          {photoUrl ? (
            // Private images come from our own routes (or a local blob preview), not the image optimizer.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photoUrl} alt={t('photoAlt')} className="size-full object-cover" />
          ) : (
            <span className="flex size-full items-center justify-center text-chill-900/50">
              <User aria-hidden className="size-9" />
              <span className="sr-only">{t('photo')}</span>
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              'truncate text-lg leading-tight font-extrabold',
              !name?.trim() && 'text-steel-500',
            )}
          >
            {name?.trim() || t('name')}
          </p>
          <p
            className={cn(
              'truncate text-sm',
              business?.trim() ? 'text-steel-700' : 'text-steel-500',
            )}
          >
            {business?.trim() || t('business')}
          </p>
          {tier && TierIcon ? (
            <Badge variant="chill" className="mt-2">
              <TierIcon aria-hidden />
              {t(`tiers.${tier}`)}
            </Badge>
          ) : null}
        </div>
      </div>
      <div className="flex flex-col items-center px-4 pt-4 pb-3">
        {issued ? (
          <QRCodeSVG
            value={qrPayload}
            level="Q"
            marginSize={2}
            size={176}
            title={t('qrAlt', { code })}
            data-pass-qr
          />
        ) : (
          <div className="pass-hatch flex size-44 items-center justify-center rounded-lg border-2 border-dashed border-steel-300 p-4 text-center">
            {/* On a preview the stamp lies across this box, so the sentence is for screen readers only. */}
            <span
              className={
                preview
                  ? 'sr-only'
                  : 'rounded bg-card px-2 py-1 text-xs font-semibold text-steel-700'
              }
            >
              {t('qrPending')}
            </span>
          </div>
        )}
        <p className="mt-2 font-mono text-xl font-bold tracking-[0.16em]">
          {code && !preview ? (
            code
          ) : (
            <>
              <span aria-hidden className="text-steel-300">
                HMR-••••-••
              </span>
              <span className="sr-only">{t('codePending')}</span>
            </>
          )}
        </p>
        {approvedOn && !preview ? (
          <p className="text-xs text-steel-500">{t('approvedOn', { date: approvedOn })}</p>
        ) : null}
      </div>
      <p className="bg-ink px-4 py-2 text-center text-xs font-semibold text-ice-100">
        {common('location')}
      </p>
      {preview ? <Watermark text={t('watermark')} /> : null}
    </figure>
  );
}

/** A faint repeat across the whole card (no crop can pass as real) and an inspection-style stamp. */
function Watermark({ text }: { text: string }) {
  return (
    <>
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden select-none">
        <div className="absolute -inset-1/2 flex rotate-[-30deg] flex-col items-center justify-center gap-9 text-[0.65rem] font-bold whitespace-nowrap text-crimson-700/15">
          {Array.from({ length: 11 }, (_, row) => (
            <span key={row} className="flex gap-6">
              <span>{text}</span>
              <span>{text}</span>
            </span>
          ))}
        </div>
        <div className="absolute inset-x-5 top-[63%] -translate-y-1/2 rotate-[-12deg] rounded-xl border-[3px] border-double border-crimson-700/75 bg-card/75 px-3 py-2 text-center text-sm leading-snug font-extrabold text-crimson-700">
          {text}
        </div>
      </div>
      <p className="sr-only">{text}</p>
    </>
  );
}
