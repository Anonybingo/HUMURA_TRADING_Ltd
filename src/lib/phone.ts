/** Phone numbers. SMS codes go only to Rwandan mobile numbers unless an admin adds more prefixes. */
export const DEFAULT_PHONE_PREFIX = '+250';
const RWANDA_MOBILE = /^\+2507\d{8}$/;
const E164 = /^\+[1-9]\d{7,14}$/;

/** `0788 123 456`, `788123456`, `250788123456` and `+250788123456` all become `+250788123456`. */
export function toE164(input: string): string | null {
  const text = input.replace(/[\s().-]/g, '');
  let candidate = text;
  if (text.startsWith('00')) candidate = `+${text.slice(2)}`;
  else if (/^0[27]\d{8}$/.test(text)) candidate = `${DEFAULT_PHONE_PREFIX}${text.slice(1)}`;
  else if (/^7\d{8}$/.test(text)) candidate = `${DEFAULT_PHONE_PREFIX}${text}`;
  else if (/^250\d{9}$/.test(text)) candidate = `+${text}`;
  return E164.test(candidate) ? candidate : null;
}

/** Can this number receive a sign-in code? */
export function canReceiveCode(
  e164: string,
  allowedPrefixes: readonly string[] = [DEFAULT_PHONE_PREFIX],
): boolean {
  if (!allowedPrefixes.some((prefix) => e164.startsWith(prefix))) return false;
  return e164.startsWith(DEFAULT_PHONE_PREFIX) ? RWANDA_MOBILE.test(e164) : E164.test(e164);
}

export const maskPhone = (phone: string) => `${phone.slice(0, 4)}•••${phone.slice(-3)}`;
