import { useTranslations } from 'next-intl';
import { Logo } from '@/components/brand/logo';
import { Link } from '@/i18n/navigation';
import { LanguageSwitcher } from './language-switcher';
import { SignInLink } from './sign-in-link';

const SECTIONS = [
  { hash: 'cold-chain', key: 'coldChain' },
  { hash: 'products', key: 'products' },
  { hash: 'delivery', key: 'delivery' },
] as const;

export function SiteHeader() {
  const t = useTranslations('Nav');

  return (
    <header
      data-site-header
      className="sticky top-0 z-30 border-b bg-card/90 backdrop-blur print:hidden"
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
        <Link href="/" className="rounded focus-visible:outline-2 focus-visible:outline-ring">
          <Logo />
        </Link>
        <nav aria-label={t('main')} className="hidden md:block">
          <ul className="flex gap-6 text-sm font-semibold text-steel-700">
            {SECTIONS.map(({ hash, key }) => (
              <li key={hash}>
                <Link href={{ pathname: '/', hash }} className="hover:text-ink">
                  {t(key)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center gap-1 sm:gap-3">
          <SignInLink />
          <LanguageSwitcher />
        </div>
      </div>
    </header>
  );
}
