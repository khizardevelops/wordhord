/**
 * A tiny Result type shared by every layer. Use cases return `Result` so that a raw
 * thrown error never crosses the message boundary into a content script.
 */

export type Ok<T> = { readonly ok: true; readonly value: T };
export type Err<E> = { readonly ok: false; readonly error: E };
export type Result<T, E> = Ok<T> | Err<E>;

export function ok<T>(value: T): Ok<T> {
  return { ok: true, value };
}

export function err<E>(error: E): Err<E> {
  return { ok: false, error };
}

export type ErrorCode =
  | 'invalid-input'
  | 'not-found'
  | 'duplicate-card'
  | 'storage-unavailable'
  | 'page-too-large'
  | 'matcher-not-ready'
  | 'translator-unavailable'
  | 'translation-auth'
  | 'translation-rate-limited'
  | 'translation-timeout'
  | 'translation-parse'
  | 'translation-network'
  | 'tts-unavailable'
  | 'tts-unsupported'
  | 'anki-down'
  | 'anki-cors'
  | 'anki-note-type-missing'
  | 'anki-unknown'
  | 'unknown';

export interface AppError {
  readonly code: ErrorCode;
  readonly message: string;
  /** Optional human-facing detail; never contains API keys or page text. */
  readonly detail?: string;
}

export function appError(code: ErrorCode, message: string, detail?: string): AppError {
  return detail === undefined ? { code, message } : { code, message, detail };
}

export function isOk<T, E>(result: Result<T, E>): result is Ok<T> {
  return result.ok;
}

export function isErr<T, E>(result: Result<T, E>): result is Err<E> {
  return !result.ok;
}

/** Convert an unknown thrown value into an AppError without leaking stack traces. */
export function toAppError(cause: unknown, code: ErrorCode = 'unknown'): AppError {
  if (cause instanceof Error) {
    return appError(code, cause.message);
  }
  return appError(code, 'Unexpected failure');
}
