import { z } from '@/lib/zod';
import { PASSWORD_MAX } from '@/lib/auth/password';
import { toE164 } from '@/lib/phone';
import { BUYER_TIERS, emailSchema, passwordSchema, type BuyerTier } from '@/lib/schemas/auth';

export type Mode = 'signin' | 'signup';
export type Method = 'email' | 'phone';

/** One set of fields for all four combinations, so switching never loses what was typed. */
export type StudioValues = {
  full_name: string;
  business_name: string;
  buyer_tier: BuyerTier | '';
  email: string;
  password: string;
  phone: string;
};

export const EMPTY_VALUES: StudioValues = {
  full_name: '',
  business_name: '',
  buyer_tier: '',
  email: '',
  password: '',
  phone: '',
};

/** What the browser checks before sending; the API checks everything again. */
export function studioSchema(mode: Mode, method: Method): z.ZodType<StudioValues, StudioValues> {
  const details =
    mode === 'signup'
      ? {
          full_name: z.string().trim().min(2, 'required').max(120, 'invalid'),
          business_name: z.string().trim().max(160, 'invalid'),
          buyer_tier: z.union([z.enum(BUYER_TIERS), z.literal('')]),
        }
      : {};
  const credentials =
    method === 'phone'
      ? { phone: z.string().refine((value) => toE164(value) !== null, 'phone') }
      : {
          email: emailSchema,
          password:
            mode === 'signup'
              ? passwordSchema
              : z.string().min(1, 'required').max(PASSWORD_MAX, 'password'),
        };
  return z.object({ ...details, ...credentials }) as unknown as z.ZodType<
    StudioValues,
    StudioValues
  >;
}

/** The step after the first button: an emailed or texted code. */
export type CodeTarget = {
  kind: 'phone' | 'signup' | 'recovery';
  /** The phone number (E.164) or email address the code went to. */
  value: string;
  /** Seconds before another code may be asked for. */
  wait: number;
  /** Signing in with an address that was never confirmed: nothing has just been sent. */
  unconfirmed?: boolean;
};
