'use client';

import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

const TABS = [
  { href: '/admin', key: 'applications' },
  { href: '/admin/devices', key: 'devices' },
  { href: '/admin/team', key: 'team' },
] as const;

export function AdminNav() {
  const t = useTranslations('Admin.nav');
  const path = usePathname();
  return (
    <nav aria-label={t('label')} className="mt-2 border-b border-steel-300 print:hidden">
      <ul className="-mb-px flex gap-1 overflow-x-auto">
        {TABS.map(({ href, key }) => {
          const current =
            href === '/admin'
              ? path === '/admin' || path.startsWith('/admin/applications')
              : path === href;
          return (
            <li key={key}>
              <Link
                href={href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 items-center border-b-2 px-3 text-sm font-bold whitespace-nowrap',
                  current
                    ? 'border-crimson-600 text-ink'
                    : 'border-transparent text-steel-500 hover:text-ink',
                )}
              >
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
