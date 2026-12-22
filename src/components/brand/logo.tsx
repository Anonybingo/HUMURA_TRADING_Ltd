import { cn } from '@/lib/utils';

/** HUMURA mark: a cold-store hexagon around an H, with one crimson live dot. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className={cn('size-9', className)}>
      <path
        d="M20 2 35.6 11v18L20 38 4.4 29V11Z"
        fill="#0f172a"
        stroke="#cbd5e1"
        strokeWidth="1.5"
      />
      <path d="M14 12v16M26 12v16M14 20h12" stroke="#f8fafc" strokeWidth="3.4" fill="none" />
      <circle cx="31" cy="9" r="3.4" fill="#dc2626" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className="leading-none">
        <span className="block text-base font-extrabold tracking-wide">HUMURA</span>
        <span className="block font-mono text-[0.65rem] tracking-[0.2em] text-steel-500 uppercase">
          Trading Ltd
        </span>
      </span>
    </span>
  );
}
