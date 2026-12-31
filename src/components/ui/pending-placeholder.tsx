import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

/**
 * The one loading look used by Phase 3 (route `loading.tsx` files and busy buttons), so a custom
 * loader can replace it here later.
 */
export function PendingPlaceholder({
  inline = false,
  className,
}: {
  inline?: boolean;
  className?: string;
}) {
  const t = useTranslations('Common');
  return (
    <span
      role="status"
      data-pending
      className={cn(
        inline ? 'inline-flex items-center' : 'flex min-h-60 w-full items-center justify-center',
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          'animate-pulse rounded-full bg-current opacity-40',
          inline ? 'h-1 w-8' : 'h-1.5 w-32',
        )}
      />
      <span className="sr-only">{t('loading')}</span>
    </span>
  );
}
