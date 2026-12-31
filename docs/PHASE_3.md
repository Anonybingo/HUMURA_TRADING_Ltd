# Phase 3: sign-in, onboarding, staff MFA and the Factory Pass

## What is in it

- **Sign-in and sign-up** (`/en/auth`, `/rw/auth`, `/fr/auth`): email or +250 phone, Continue with Google, a
  password strength meter, and a live preview of the Factory Pass that fills in as you type. The preview is
  watermarked and carries no code and no QR. Code entry, password reset and emailed-link pages.
- **Onboarding** (`/en/portal/onboarding`): four steps for retailers, wholesalers and hotels or restaurants, with
  the TIN, the RDB or RCA certificate (PDF, JPG or PNG up to 4 MB, checked by content, no SVG), an optional photo
  (converted to WebP) and the Law N° 058/2021 consent. A half-finished form survives a reload. The TIN and the
  documents are never kept in the browser.
- **Status screens:** resume, waiting for approval, not approved (with the reason), suspended.
- **Account settings:** link Google, add or change email or phone, delivery details, language, sign out here or
  everywhere. Changing business details (name, TIN, photo, documents) sends an approved account back for review.
- **Staff** (`/en/admin`): an authenticator app is required. Approval queue with per-tier checklists and document
  viewing, approve / reject / suspend / reactivate, gate devices, staff roles.
- **Factory Pass:** approval creates a code (`HMR-XXXX-XX`) and a signed QR (`HMR2.<key>.<code>.<signature>`,
  ECDSA P-256, no personal data). Print it or save the QR.
- **Gate check:** `POST /api/v1/gate/verify` (see below). The gate screen itself belongs to a later phase.
- **Privacy notice** (`/en/privacy`).
- **Database:** `20261231084512_phase3_account_self_service.sql` is **already applied** to the hosted HUMURA
  project. Nothing else on that project was changed.

Your open items: the packing and halal wording are unchanged. Mixed pork and halal carts are flagged for separate
crates, which was already the live setting. Every new loading and pending state uses
`src/components/ui/pending-placeholder.tsx`, so your loader can replace it in one place.

## How it is protected

- Sessions live in HttpOnly cookies. Every sign-in call goes through the server, so page scripts never see a token.
- Writes from a browser must come from the app itself (Origin check). Mobile and gate requests use a bearer token.
- Rate limits (Upstash) and the security check (Cloudflare Turnstile). If either is not configured, the forms stay
  closed instead of running unprotected.
- A wrong password and an unknown email give the same message. Sign-up and password reset never say whether an
  address already has an account (this needs **Confirm email** switched on, see below).
- Documents and photos are in private storage and are only served through the app, after an ownership or role check.

## Setup

### 1. Environment file

```powershell
Copy-Item .env.example .env.local
node scripts/qr/generate-keys.mjs k2027   # paste the three lines it prints into .env.local
```

Fill in `NEXT_PUBLIC_APP_URL`, the two Supabase values, `SUPABASE_SECRET_KEY` (Project Settings > API keys), and
for local testing `HUMURA_ALLOW_TEST_STANDINS=true`. Keep the Turnstile and Upstash lines empty for now.

### 2. Supabase dashboard (project `jgpxttrlrwmhqnfmlveu`)

| Where (Authentication)      | Set                                                                                                   |
| --------------------------- | ----------------------------------------------------------------------------------------------------- |
| Sign In / Providers, Email  | Confirm email **on**; minimum password length **12**; email OTP length **6**                          |
| URL Configuration           | Site URL = your app address; add redirect URL `<app address>/auth/callback**`                         |
| Sign In / Providers         | **Allow manual linking** on (for "Link Google")                                                       |
| Sign In / Providers, Google | Client ID and secret; in Google Cloud add `https://jgpxttrlrwmhqnfmlveu.supabase.co/auth/v1/callback` |
| Sign In / Providers, Phone  | On; SMS OTP length **6**                                                                              |
| Multi-Factor                | TOTP on                                                                                               |
| Attack Protection           | **Leave CAPTCHA off until you have the Turnstile keys**                                               |
| Emails, templates           | Optional, see below                                                                                   |

Email templates (optional). The default links work when opened in the same browser. To make them work on any
device, link to the app instead and show the code too:

```text
Confirm signup:  {{ .SiteURL }}/en/auth/confirm?token_hash={{ .TokenHash }}&type=email          code: {{ .Token }}
Reset password:  {{ .SiteURL }}/en/auth/confirm?token_hash={{ .TokenHash }}&type=recovery       code: {{ .Token }}
Change email:    {{ .SiteURL }}/en/auth/confirm?token_hash={{ .TokenHash }}&type=email_change   code: {{ .Token }}
```

**Supabase's built-in email sender only delivers to members of your Supabase organisation,** and only a few
messages an hour. For testing, use your own member address for the admin account and a test phone number for the
client: under Phone, choose any SMS provider with placeholder values and add the test number `250780000001=123456`.

### 3. First administrator

Create an account in the app with your own email and confirm it, then run this once in the SQL editor:

```sql
update public.profiles
   set role = 'super_admin', account_status = 'approved', approved_at = now()
 where email = 'YOUR_EMAIL';
```

Open `/en/admin` and set up the authenticator app. Other staff sign up the same way, then you give them a role
under **Team**.

## Check it on your machines

```powershell
pnpm install
pnpm build
pnpm start
```

For your iPhone on the same Wi-Fi, set `NEXT_PUBLIC_APP_URL=http://<your computer's address>:3000` (and the
matching redirect URL in Supabase) before building.

1. **Create account** with the test phone number (code `123456`). The pass preview fills in as you type and stays
   watermarked.
2. Complete the four steps. Press Continue on an empty step once: the messages should disappear as you fill the
   fields. Reload half-way: your answers are still there, the TIN and files are not.
3. Sign in as the administrator, open the application, check the document link, and approve it.
4. As the client: the pass shows your name, photo, tier, code and QR. Print it and save the QR.
5. As the administrator: suspend and reactivate the client, and register then revoke a gate device (its token is
   shown only once).
6. In Account settings, change the language, delivery details and sign out all devices.
7. Switch the language to RW and FR on each screen. The new Kinyarwanda and French text needs your review.

## Gate check

```text
POST /api/v1/gate/verify
Authorization: Bearer <gate officer access token, after the authenticator step>
x-gate-device-token: <token from Admin > Gate devices>

{ "qr": "HMR2...." , "direction": "entry" }        or   { "code": "HMR-XXXX-XX", "direction": "exit" }
```

The answer is `verified`, `pending`, `blocked` or `invalid`, with the name and tier. Every attempt is logged.

## Before real customers

- **Turnstile:** site key in the environment, secret key in Supabase (Attack Protection, CAPTCHA on).
- **Upstash:** the two REST values. Then remove `HUMURA_ALLOW_TEST_STANDINS`.
- **Email:** your own SMTP sender in Supabase.
- **SMS:** a provider in `SMS_GATEWAY_URL` (adjust `src/services/sms.ts` to its format), and the **Send SMS hook**
  (Authentication > Hooks) pointing to `https://<your site>/api/v1/auth/hooks/send-sms`, with its secret in
  `SEND_SMS_HOOK_SECRET`. The hook only works on a public address, not on localhost.
- **Privacy (Law N° 058/2021):** register with the NCSA as a data controller, and get its authorisation for keeping
  data outside Rwanda (the database is in the EU, `eu-west-3`). Have the privacy notice checked by a lawyer and add
  a privacy contact.
- **Google:** publish the OAuth consent screen. The button should then use Google's official mark.

## Test results

| Check                                                | Result                                   |
| ---------------------------------------------------- | ---------------------------------------- |
| Database tests (pgTAP, 10 files)                     | 387 passed, 0 failed                     |
| Unit tests (20 files)                                | 225 passed, 0 failed                     |
| Browser flows (stand-ins, see below)                 | 53 passed, 0 failed, 0 policy violations |
| Supabase advisors (hosted, after the Phase 3 change) | see `docs/DB_ADVISORS.md`                |

Database tests per file: `00000_test_helpers` 1/1, `10_schema_security` 34/34, `15_plpgsql_check` 4/4,
`20_identity_rls` 48/48, `30_onboarding_approval` 57/57, `40_catalog_checkout` 58/58,
`45_payments_four_eyes` 55/55, `50_gate_pin` 99/99, `60_rpc_authorization_matrix` 4/4,
`70_phase3_self_service` 27/27.

The browser flows ran against stand-ins for Supabase Auth and Storage, Turnstile, Upstash, SMS and Google, on a
local database built from the migrations. **The real services have not been exercised yet.** Please check steps
1 to 7 above against your hosted project.

## Known limits

- Replaced or abandoned uploads are not deleted from storage yet.
- The gate check does not return the client's photo yet; the gate screen will need it.
- The loader and the remaining visual details are left for your polish pass.
