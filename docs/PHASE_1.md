# Phase 1: foundation, database, security baseline and design system

> Phase 2 has since been added ([PHASE_2.md](PHASE_2.md)). Current totals are 13 migrations, 106 unit tests and
> `TOTAL 360 360 0` for the database; the figures below are as Phase 1 shipped.

## What is in it

- **App:** Next.js 16.5.3 (patched for the 15 December 2026 advisories), React 19, strict TypeScript,
  Tailwind 4, EN / RW / FR with next-intl, installable PWA (Serwist) with a localized offline page.
- **Security baseline:** nonce CSP on `/auth`, `/portal`, `/gate`, `/admin`; static CSP elsewhere; HSTS,
  nosniff, frame denial, referrer and permissions policies (camera only on gate routes); no
  `X-Powered-By`; no browser source maps; `console.*` stripped from builds; secret keys refused in public
  variables; `server-only` guard test.
- **Database:** 12 migrations (applied to the hosted HUMURA project), 357 pgTAP tests, demo seed. See
  [CHECKPOINT_1.md](CHECKPOINT_1.md) and [DB_ADVISORS.md](DB_ADVISORS.md).
- **Design system:** tokens and components; reference page at `/en/design-system`.
- **Public page:** hero, a static blueprint of the processing line, the six cold-chain stages, species and
  delivery areas. The 3D experience is Phase 2 and builds on this page (the blueprint becomes its low-end
  fallback).

Not in it: sign-in, onboarding, portal, gate app, admin console (Phases 3 to 5) and the full docs (Phase 6).

## How to verify (about 10 minutes)

1. `pnpm install`, then `pnpm check`: lint and types clean, 47 unit tests pass.
2. `pnpm build`: succeeds and writes `public/sw.js`. Then `pnpm start`.
3. Open `http://localhost:3000`: it redirects to your language. Switch EN / RW / FR in the header; you stay
   on the same page.
4. `pnpm check:hygiene http://localhost:3000` (second terminal): prints `Bundle hygiene OK`.
5. Headers (PowerShell: use `curl.exe`):
   `curl -I http://localhost:3000/en/admin` shows a `nonce-` in `content-security-policy` and `no-store`;
   `curl -I http://localhost:3000/en` shows no nonce.
6. Offline: in the browser dev tools set the network to Offline and reload. You see the offline page in the
   current language.
7. `pnpm dev`, then open `/en/design-system`.
8. Database (WSL2 or Ubuntu): `sudo bash scripts/db/db-test.sh` ends with `TOTAL 357 357 0`.

## Please confirm (assumptions)

1. **Business values in the live database are placeholders I chose.** They are in the reference-data and
   settings migrations and must be checked before checkout goes live (Phase 5):
   - Delivery fees: Kamonyi RWF 2,000 (free from 150,000; minimum 5 kg), Kigali RWF 5,000 (free from
     300,000; minimum 10 kg), Southern Province RWF 12,000 (free from 600,000; minimum 25 kg), factory
     pickup free. Delivery windows 08:00-17:00.
   - Second-approver thresholds: bank transfers from RWF 500,000, refunds from RWF 200,000, stock
     write-offs from 25 kg. PIN locks after 5 wrong tries.
   - Storage temperatures and shelf life per species.
2. **Site copy** states that batches need an inspection reference (enforced by the database), meat is held at
   0-4 °C and moves in refrigerated trucks. Confirm that matches operations.
3. **Logo:** no HUMURA logo was provided, so the hexagon "H" is a stand-in.
4. **Species on the site:** beef, goat, sheep, poultry. Pork and rabbit exist but are switched off.
5. **Translations:** `pnpm i18n:review` lists the phrases that need a Kinyarwanda or French speaker (most of
   the Kinyarwanda is flagged).
6. **Prices for visitors:** the public catalog function shows the lowest retail price per cut to anonymous
   visitors. Say if prices should be hidden until approval.
7. **Light theme only.**

## Versions (checked against npm on 22 December 2026)

| Package                     | Version          | Note                                                       |
| --------------------------- | ---------------- | ---------------------------------------------------------- |
| next / eslint-config-next   | 16.5.3           |                                                            |
| react / react-dom           | 19.3.1           | `~19.3` because React Three Fiber 9 needs below 19.4       |
| typescript                  | 6.0.3            | 7.x exists; the lint tooling supports below 6.1            |
| eslint                      | 9.39.5           | 10 exists; the React and a11y plugins don't support it yet |
| tailwindcss                 | 4.3.5            |                                                            |
| next-intl / serwist         | 4.17.4 / 9.6.0   |                                                            |
| @supabase/ssr / supabase-js | 0.12.7 / 2.121.0 |                                                            |
| zod / vitest                | 4.6.7 / 5.1.2    |                                                            |
| supabase (CLI) / pnpm       | 3.7.0 / 10.34.10 |                                                            |

Added in later phases (versions seen on the same day): three 0.188.0, @react-three/fiber 9.8.2,
@react-three/drei 10.7.9, gsap 3.15.1, lenis 1.3.32, motion 15.0.3, react-hook-form 7.94.0,
@upstash/ratelimit 2.2.4, @yudiel/react-qr-scanner 2.6.0, qrcode.react 4.2.0, idb 8.0.4,
@react-pdf/renderer 4.9.2, recharts 3.11.3, @tanstack/react-table 9.3.4, @sentry/nextjs 11.29.0.

## Not verified

- Neither GitHub Actions workflow has run on GitHub yet, and SHA-256 repositories with Actions,
  Dependabot or the gitleaks container are untested.
- Supabase cookie refresh is covered by unit tests only; there is no sign-in until Phase 3.
- Lighthouse and real mid-range phones are checked in Phase 2 and Phase 6.
