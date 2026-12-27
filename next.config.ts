import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import withSerwistInit from '@serwist/next';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { routing } from './src/i18n/routing';

/* Headers for every response. The Content-Security-Policy is built per request in src/proxy.ts. */
const securityHeaders = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
];

const permissionsPolicy = (camera: '()' | '(self)') =>
  `camera=${camera}, microphone=(), geolocation=()`;

/* The species photographs are optional: list what is in the folder so the page only asks for files that
   exist. Adding a photo needs a rebuild (or a dev-server restart), never a code change. */
function speciesAssets(): Record<string, string> {
  const dir = path.join(process.cwd(), 'public', 'images', 'species');
  const files = existsSync(dir) ? readdirSync(dir) : [];
  const hotspots = files.includes('hotspots.json')
    ? readFileSync(path.join(dir, 'hotspots.json'), 'utf8')
    : '';
  return {
    SPECIES_PHOTOS: JSON.stringify(files.filter((file) => /\.(avif|webp|jpe?g|png)$/i.test(file))),
    SPECIES_HOTSPOTS: hotspots,
  };
}

const nextConfig: NextConfig = {
  env: speciesAssets(),
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  reactStrictMode: true,
  compiler: {
    removeConsole: process.env.NODE_ENV === 'production' ? { exclude: ['error', 'warn'] } : false,
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    dangerouslyAllowSVG: false,
    remotePatterns: [],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          ...securityHeaders,
          { key: 'Permissions-Policy', value: permissionsPolicy('()') },
        ],
      },
      // Only the gate app (QR scanning) may use the camera. Later rules override earlier ones.
      {
        source: '/:locale(en|rw|fr)/gate/:path*',
        headers: [{ key: 'Permissions-Policy', value: permissionsPolicy('(self)') }],
      },
      { source: '/api/:path*', headers: [{ key: 'Cache-Control', value: 'no-store' }] },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
};

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/* Passing additionalPrecacheEntries replaces Serwist's default public/ scan, so list everything here. */
function precacheEntries() {
  const revision = process.env.VERCEL_GIT_COMMIT_SHA ?? randomUUID();
  const iconDir = path.join(process.cwd(), 'public', 'icons');
  return [
    ...routing.locales.map((locale) => ({ url: `/${locale}/~offline`, revision })),
    ...readdirSync(iconDir).map((file) => ({
      url: `/icons/${file}`,
      revision: createHash('sha256')
        .update(readFileSync(path.join(iconDir, file)))
        .digest('hex')
        .slice(0, 16),
    })),
  ];
}

/* The 3D scene is large and many devices never run it, so it is left out of the install-time cache
   (browsers that do load it keep it through the runtime cache in sw.ts). */
function isSceneChunk({ asset }: { asset: { name: string; source: { source(): unknown } } }) {
  return asset.name.endsWith('.js') && /THREE\.|WebGLRenderer/.test(String(asset.source.source()));
}

// The service worker is a production feature. `next dev` and `next typegen` run Turbopack, which the
// Serwist webpack plugin does not support; `next build --webpack` (the build script) gets it.
const skipServiceWorker =
  process.env.NODE_ENV === 'development' || process.argv.includes('typegen');

export default skipServiceWorker
  ? withNextIntl(nextConfig)
  : withSerwistInit({
      swSrc: 'src/app/sw.ts',
      swDest: 'public/sw.js',
      additionalPrecacheEntries: precacheEntries(),
      reloadOnOnline: false,
      exclude: [
        /\.map$/,
        /^manifest.*\.js$/,
        /\.(?:glb|gltf|hdr|ktx2|mp4|webm|pdf)$/i,
        isSceneChunk,
      ],
    })(withNextIntl(nextConfig));
