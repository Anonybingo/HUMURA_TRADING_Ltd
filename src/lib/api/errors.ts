import 'server-only';
import type { ApiErrorCode } from './codes';

export class ApiError extends Error {
  readonly fields?: Record<string, string>;
  readonly retryAfter?: number;

  constructor(
    readonly code: ApiErrorCode,
    readonly status: number,
    extra: { fields?: Record<string, string>; retryAfter?: number } = {},
  ) {
    super(code);
    this.name = 'ApiError';
    this.fields = extra.fields;
    this.retryAfter = extra.retryAfter;
  }
}

/** Supabase Auth (GoTrue) error codes → our codes. */
export function fromAuthError(error: {
  code?: string;
  status?: number;
  message?: string;
}): ApiError {
  switch (error.code) {
    case 'invalid_credentials':
      return new ApiError('invalid_credentials', 401);
    case 'email_not_confirmed':
    case 'phone_not_confirmed':
      return new ApiError('email_not_confirmed', 403);
    case 'captcha_failed':
      return new ApiError('captcha_failed', 400);
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
    case 'over_sms_send_rate_limit':
      return new ApiError('rate_limited', 429, { retryAfter: 60 });
    case 'otp_expired':
    case 'mfa_verification_failed':
    case 'mfa_challenge_expired':
      return new ApiError('invalid_code', 400);
    case 'weak_password':
      return new ApiError('weak_password', 400, { fields: { password: 'password' } });
    case 'same_password':
      return new ApiError('same_password', 400, { fields: { password: 'samePassword' } });
    case 'reauthentication_needed':
    case 'reauthentication_not_valid':
      return new ApiError('reauth_required', 401);
    case 'signup_disabled':
    case 'phone_provider_disabled':
    case 'email_provider_disabled':
    case 'provider_disabled':
    case 'oauth_provider_not_supported':
    case 'manual_linking_disabled':
    case 'mfa_totp_enroll_not_enabled':
    case 'mfa_totp_verify_not_enabled':
      return new ApiError('provider_disabled', 403);
    case 'identity_already_exists':
    case 'email_exists':
    case 'phone_exists':
    case 'user_already_exists':
      return new ApiError('identity_in_use', 409);
    case 'single_identity_not_deletable':
      return new ApiError('last_identity', 409);
    case 'validation_failed':
      return new ApiError('invalid_input', 400);
    case 'session_not_found':
    case 'session_expired':
    case 'no_authorization':
    case 'bad_jwt':
      return new ApiError('unauthenticated', 401);
    case 'insufficient_aal':
      return new ApiError('mfa_required', 403);
    default:
      if ((error.status ?? 500) >= 500) {
        console.error('Supabase Auth request failed', error.code ?? error.status);
        return new ApiError('unavailable', 503);
      }
      return new ApiError('bad_request', 400);
  }
}

/** Errors raised by the database functions (`HM_…`) → our codes. */
export function fromDbError(error: {
  message?: string;
  code?: string;
  details?: string | null;
}): ApiError {
  const name = /HM_[A-Z_]+/.exec(error.message ?? '')?.[0];
  switch (name) {
    case 'HM_UNAUTHENTICATED':
      return new ApiError('unauthenticated', 401);
    case 'HM_MFA_REQUIRED':
      return new ApiError('mfa_required', 403);
    case 'HM_FORBIDDEN':
    case 'HM_DEVICE_NOT_AUTHORIZED':
    case 'HM_LAST_SUPER_ADMIN':
      return new ApiError('forbidden', 403);
    case 'HM_INVALID_STATE':
      return new ApiError('invalid_state', 409);
    case 'HM_NOTHING_TO_REVIEW':
      return new ApiError('nothing_to_review', 409);
    case 'HM_NOT_FOUND':
      return new ApiError('not_found', 404);
    case 'HM_RATE_LIMITED':
      return new ApiError('rate_limited', 429, { retryAfter: 60 });
    case 'HM_INVALID_INPUT': {
      const field = /field:(\w+)/.exec(error.details ?? '')?.[1];
      return new ApiError('invalid_input', 400, field ? { fields: { [field]: 'invalid' } } : {});
    }
    default:
      if (error.code === '42501') return new ApiError('forbidden', 403);
      console.error('Database request failed', error.code, name);
      return new ApiError('server_error', 500);
  }
}
