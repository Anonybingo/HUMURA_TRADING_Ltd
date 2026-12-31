export const PASSWORD_MIN = 12;
/** bcrypt, which Supabase uses, ignores anything past 72 bytes. */
export const PASSWORD_MAX = 72;

const COMMON = [
  'password',
  'passw0rd',
  'qwerty',
  '123456',
  'humura',
  'kamonyi',
  'rwanda',
  'kigali',
  'iloveyou',
  'welcome',
];

/** A rough 0-4 score for the meter. It guides the user; the server only enforces length. */
export function passwordStrength(value: string): 0 | 1 | 2 | 3 | 4 {
  if (value.length < PASSWORD_MIN) return value.length === 0 ? 0 : 1;
  const variety = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(value)).length;
  const unique = new Set(value).size;
  let score = 2 + (value.length >= 16 ? 1 : 0) + (variety >= 3 ? 1 : 0);
  const lower = value.toLowerCase();
  if (unique < 6 || COMMON.some((word) => lower.includes(word))) score -= 1;
  return Math.max(1, Math.min(4, score)) as 1 | 2 | 3 | 4;
}
