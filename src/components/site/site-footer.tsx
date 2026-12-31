import { useTranslations } from 'next-intl';
import { Logo } from '@/components/brand/logo';
import { Link } from '@/i18n/navigation';

export function SiteFooter() {
  const common = useTranslations('Common');
  const footer = useTranslations('Footer');

  return (
    <footer className="border-t bg-card print:hidden">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between">
        <Logo />
        <div className="text-sm text-steel-700 sm:text-right">
          <p className="font-semibold text-ink">{common('tagline')}</p>
          <p>{common('location')}</p>
          <p>{footer('copyright', { year: String(new Date().getFullYear()) })}</p>
          <p>
            <Link href="/privacy" className="underline underline-offset-4 hover:text-ink">
              {footer('privacy')}
            </Link>
          </p>
        </div>
      </div>
    </footer>
  );
}
