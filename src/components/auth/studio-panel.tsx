'use client';

import { useTranslations } from 'next-intl';
import type { BuyerTier } from '@/lib/schemas/auth';
import { PassCard } from '../pass/pass-card';
import { GateDrawing } from './gate-drawing';

/** The gate drawing with the badge on its lanyard: it fills in while the form is typed. */
export function StudioPanel({
  name,
  business,
  tier,
}: {
  name: string;
  business: string;
  tier: BuyerTier | '';
}) {
  const t = useTranslations('Auth');
  return (
    <div className="blueprint-grid relative overflow-hidden rounded-3xl border border-steel-300 bg-ice-100 lg:sticky lg:top-20">
      <div className="pointer-events-none absolute inset-x-0 bottom-0 hidden h-72 sm:block">
        <GateDrawing label={t('drawingAlt')} />
      </div>
      <div className="relative flex flex-col items-center px-4 pb-8 sm:pb-40 lg:pb-52">
        <Lanyard />
        <div className="-mt-4 w-full max-w-[21.5rem] rounded-3xl border border-white/70 bg-white/45 p-3 shadow-sm backdrop-blur-md">
          <PassCard
            preview
            name={name}
            business={business}
            tier={tier || null}
            className="mx-auto"
          />
        </div>
      </div>
    </div>
  );
}

function Lanyard() {
  return (
    <svg aria-hidden viewBox="0 0 220 76" className="relative z-10 h-[4.75rem] w-56">
      <path d="M36 -4 L104 58" stroke="var(--color-crimson-600)" strokeWidth="11" />
      <path d="M184 -4 L116 58" stroke="var(--color-crimson-700)" strokeWidth="11" />
      <rect x="96" y="52" width="28" height="12" rx="3" fill="var(--color-steel-700)" />
      <path
        d="M103 62h14v8a7 7 0 0 1-14 0z"
        fill="none"
        stroke="var(--color-steel-500)"
        strokeWidth="3"
      />
    </svg>
  );
}
