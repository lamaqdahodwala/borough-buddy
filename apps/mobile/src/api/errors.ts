export type ApiErrorCode =
  | 'unauthorized'
  | 'not_found'
  | 'validation'
  | 'conflict'
  | 'network'
  | 'server'
  | 'invalid_response';

const defaultMessages: Record<ApiErrorCode, string> = {
  unauthorized: 'Please sign in again.',
  not_found: 'We couldn’t find that.',
  validation: 'Some details need another look.',
  conflict: 'That can’t be changed right now.',
  network: 'You appear to be offline. Check your connection and try again.',
  server: 'Something went wrong on our side. Please try again.',
  invalid_response: 'We got an unexpected response. Please try again.',
};

/** Typed error with a user-safe message. Never include PII or secrets in `message`. */
export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status?: number;

  constructor(code: ApiErrorCode, message?: string, status?: number) {
    super(message ?? defaultMessages[code]);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function userMessageFor(error: unknown): string {
  return isApiError(error) ? error.message : defaultMessages.server;
}
