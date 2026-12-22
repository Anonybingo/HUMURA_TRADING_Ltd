/// <reference lib="webworker" />
import {
  CacheFirst,
  ExpirationPlugin,
  NetworkOnly,
  Serwist,
  type PrecacheEntry,
  type RuntimeCaching,
  type SerwistGlobalConfig,
} from 'serwist';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const LOCALES = ['en', 'rw', 'fr'] as const;

/*
 * Deliberately narrow: only hashed build assets are cached at runtime. Pages, API calls and Supabase
 * requests are never stored, so nothing from an authenticated screen can linger on a shared device.
 * (The gate app's offline data gets its own IndexedDB store in Phase 4.)
 */
const runtimeCaching: RuntimeCaching[] = [
  {
    matcher: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith('/_next/static/'),
    handler: new CacheFirst({
      cacheName: 'next-static',
      plugins: [new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 30 * 24 * 60 * 60 })],
    }),
  },
  {
    matcher: ({ request }) => request.mode === 'navigate',
    handler: new NetworkOnly(),
  },
];

/* Each locale gets its own precached offline page; English is the catch-all. */
const offlineFor = (locale: string) => ({
  url: `/${locale}/~offline`,
  matcher: ({ request }: { request: Request }) => {
    const { pathname } = new URL(request.url);
    return (
      request.destination === 'document' &&
      (pathname === `/${locale}` || pathname.startsWith(`/${locale}/`))
    );
  },
});

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching,
  fallbacks: {
    entries: [
      ...LOCALES.map(offlineFor),
      { url: '/en/~offline', matcher: ({ request }) => request.destination === 'document' },
    ],
  },
});

serwist.addEventListeners();
