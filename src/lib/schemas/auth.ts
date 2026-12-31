import { z } from '@/lib/zod';
import { PASSWORD_MAX, PASSWORD_MIN } from '@/lib/auth/password';

export const LOCALES = ['en', 'rw', 'fr'] as const;
export const BUYER_TIERS = ['retail', 'wholesale', 'hospitality'] as const;
export type BuyerTier = (typeof BUYER_TIERS)[number];

export const localeSchema = z.enum(LOCALES).catch('en');
/* Error messages are keys under the `Errors` namespace, for the browser forms and API field errors. */
export const emailSchema = z.string().trim().toLowerCase().max(254, 'email').pipe(z.email('email'));
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN, 'password')
  .max(PASSWORD_MAX, 'password');
const captcha = z.string().max(2048).optional();
const code = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'code');
const phone = z.string().trim().min(6, 'phone').max(24, 'phone');
const fullName = z.string().trim().min(2, 'required').max(120);
/** Chosen on the sign-up screen: saved as hints for the application form, never trusted for anything. */
const signUpHints = {
  full_name: fullName.optional(),
  business_name: z.string().trim().max(160).optional(),
  buyer_tier: z.enum(BUYER_TIERS).optional(),
};
const next = z.string().max(300).optional();

export const signUpSchema = z.object({
  ...signUpHints,
  full_name: fullName,
  email: emailSchema,
  password: passwordSchema,
  captcha,
  locale: localeSchema,
});

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'required').max(PASSWORD_MAX, 'password'),
  captcha,
  next,
  locale: localeSchema,
});

export const phoneStartSchema = z.object({ ...signUpHints, phone, captcha, locale: localeSchema });
export const phoneVerifySchema = z.object({ phone, token: code, next, locale: localeSchema });

export const emailCodeSchema = z.object({
  email: emailSchema,
  token: code,
  type: z.enum(['signup', 'recovery', 'email_change']),
  locale: localeSchema,
});

export const confirmSchema = z.object({
  token_hash: z.string().min(10).max(200),
  type: z.enum(['signup', 'email', 'recovery', 'email_change', 'magiclink', 'invite']),
  locale: localeSchema,
});

export const resetRequestSchema = z.object({ email: emailSchema, captcha, locale: localeSchema });
export const emailResendSchema = resetRequestSchema;
export const passwordUpdateSchema = z.object({ password: passwordSchema, locale: localeSchema });
export const signOutSchema = z.object({ scope: z.enum(['local', 'global']) });
export const mfaEnrollSchema = z.object({});
export const mfaVerifySchema = z.object({ factor_id: z.uuid(), code, next, locale: localeSchema });
