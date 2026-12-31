# HUMURA Trading Ltd platform

Web platform for HUMURA Trading Ltd (Kamonyi District, Rwanda): fresh-meat processing, cold-chain
storage and distribution. One Next.js codebase for the public site, sign-in and onboarding, client
portal, gate app, factory console and help centre.

**Status: Phase 3 of 6.** Phase 1 (foundation, database, security baseline, design system):
[docs/PHASE_1.md](docs/PHASE_1.md). Phase 2 (3D cold-chain landing page and cut explorer):
[docs/PHASE_2.md](docs/PHASE_2.md). Phase 3 (sign-in, onboarding, staff MFA, Factory Pass and its setup):
[docs/PHASE_3.md](docs/PHASE_3.md). Adding the species photographs:
[docs/IMAGE_ASSETS.md](docs/IMAGE_ASSETS.md).

## Quick start

Needs Node 22.18 or newer (see `.nvmrc`) and Git. pnpm comes through Corepack.

```bash
corepack enable
pnpm install
cp .env.example .env.local        # Windows PowerShell: Copy-Item .env.example .env.local
pnpm dev                          # http://localhost:3000
```

Supabase keys are optional for the public pages (the cut explorer then has no prices or stock). Sign-in needs
them: see [docs/PHASE_3.md](docs/PHASE_3.md).

## Scripts

| Command                         | What it does                                                                       |
| ------------------------------- | ---------------------------------------------------------------------------------- |
| `pnpm dev`                      | Development server (Turbopack, no service worker)                                  |
| `pnpm build` / `pnpm start`     | Production build (webpack, with the Serwist service worker) and server             |
| `pnpm check`                    | Lint, typecheck and unit tests                                                     |
| `pnpm check:hygiene [url]`      | No source maps, secrets or app logging in the build; headers too if a URL is given |
| `pnpm i18n:review`              | Lists phrases that still need a native-speaker check                               |
| `pnpm db:test` / `db:test:seed` | Apply all migrations to a throwaway Postgres and run pgTAP (Linux or WSL2)         |
| `pnpm db:seed:local`            | Load demo data into a local Supabase database only                                 |
| `pnpm db:checksums`             | Fail if an already-applied migration was edited or deleted                         |
| `pnpm supabase <cmd>`           | The pinned Supabase CLI (v3, `supabase/config.jsonc`)                              |

## Folder map

```
src/app/[locale]/   pages (en, rw, fr), error and offline screens
src/app/api/v1/     typed JSON API: auth, onboarding, account, admin, gate
src/services/       QR signing, uploads, SMS
src/app/sw.ts       service worker (caches build files and offline pages only)
src/proxy.ts        locale routing, Content-Security-Policy, cache headers, cookie refresh
src/components/     design system (ui/, domain/) and site parts
src/lib/            security (CSP), env validation, data access, catalog, device tiers, Supabase helpers
src/messages/       translations (en is the source of truth)
supabase/           migrations, pgTAP tests, demo seed, CLI config
scripts/            database test harness, hygiene and review scripts
docs/               phase notes, database notes, advisor findings
```

## Security model in one paragraph

`src/proxy.ts` is not an authorization boundary. It sets headers, routes locales and refreshes cookies.
Authorization is enforced next to the data: Postgres row-level security with column-level grants, RPC
functions that check the caller's role and MFA level, and a server-only data access layer (started in Phase 2
with the public catalog).
Protected areas get a per-request nonce CSP; public pages get a static CSP so they stay statically rendered.

## Troubleshooting

- **Build fails with "must be the publishable key"**: `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` holds a
  secret or `service_role` key. Use the publishable key, and rotate the secret if it was ever committed.
- **No service worker after building**: build with `pnpm build` (it passes `--webpack`).
- **Corepack "Cannot find matching keyid"**: run `npm install -g corepack@latest`.
- **`pnpm db:test` on Windows**: run it inside WSL2 (Ubuntu) with `postgresql-16`, `postgresql-16-pgtap`
  and `postgresql-16-plpgsql-check` installed.
