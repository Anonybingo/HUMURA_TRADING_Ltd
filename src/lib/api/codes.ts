/** Error codes returned by /api/v1. The web app translates them (Errors namespace); mobile apps can too. */
export const API_ERROR_CODES = [
  'bad_request',
  'invalid_input',
  'unauthenticated',
  'forbidden',
  'mfa_required',
  'invalid_credentials',
  'email_not_confirmed',
  'invalid_code',
  'captcha_failed',
  'rate_limited',
  'weak_password',
  'same_password',
  'reauth_required',
  'phone_not_allowed',
  'provider_disabled',
  'identity_in_use',
  'last_identity',
  'invalid_state',
  'nothing_to_review',
  'not_found',
  'file_too_large',
  'unsupported_file',
  'unavailable',
  'server_error',
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export type ApiFailure = {
  error: { code: ApiErrorCode; fields?: Record<string, string>; retryAfter?: number };
};
