import type { ApiErrorCode, ApiFailure } from './codes';

export type ApiResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      code: ApiErrorCode | 'network';
      fields?: Record<string, string>;
      retryAfter?: number;
    };

/** Browser calls to /api/v1. Never throws: network trouble comes back as `code: 'network'`. */
export async function callApi<T>(
  path: string,
  { method = 'POST', body, form }: { method?: string; body?: unknown; form?: FormData } = {},
): Promise<ApiResult<T>> {
  try {
    const response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
    });
    const data: unknown = await response.json().catch(() => null);
    if (response.ok) return { ok: true, data: data as T };
    const error = (data as ApiFailure | null)?.error;
    return {
      ok: false,
      code: error?.code ?? 'server_error',
      fields: error?.fields,
      retryAfter: error?.retryAfter,
    };
  } catch {
    return { ok: false, code: 'network' };
  }
}

/** A full page load, so the server sees the new session cookies. `next` is a locale-less path. */
export function goTo(locale: string, next: string) {
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load is wanted here
  window.location.assign(`/${locale}${next}`);
}
