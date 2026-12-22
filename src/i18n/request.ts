import { hasLocale } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';
import type { Messages } from '@/messages/en';
import { routing } from './routing';

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;

  return {
    locale,
    // This folder is bundled as a whole by the dynamic import, so keep tests out of it.
    messages: ((await import(`@/messages/${locale}`)) as { default: Messages }).default,
    timeZone: 'Africa/Kigali',
  };
});
