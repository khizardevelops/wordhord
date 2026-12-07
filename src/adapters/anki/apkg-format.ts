import { normalizeTerm } from '../../core/matching/normalize';

/**
 * Anki helpers that must match the desktop app exactly, because a mismatch shows up as
 * an unimportable package rather than an error message.
 */

/**
 * `csum` is the first four bytes of the SHA-1 of the first field, read as a big-endian
 * unsigned integer (`rslib/src/notes/mod.rs::field_checksum`). Anki only uses it for
 * duplicate detection and renormalizes on import, so a wrong value is silently
 * tolerated — but Anki's "add note" action refuses duplicates by comparing it, so ours
 * must agree with the app's.
 *
 * The hash lives in `crypto.subtle` rather than `node:crypto` so the builder also runs
 * inside the dashboard page; the platform also exposes it to service workers.
 */
export async function fieldChecksum(firstField: string): Promise<number> {
  const normalized = normalizeTerm(firstField);
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-1',
    new TextEncoder().encode(normalized),
  );
  return new DataView(digest).getUint32(0, false);
}

/** Milliseconds in the past Anki prepends to every due value written as a timestamp. */
export const TIMESTAMP_DUE_OFFSET_MS = 1_000_000_000;

/**
 * A due date encoded as an absolute timestamp: due times inside a `.apkg` are measured
 * against the collection's creation day, so Anki accepts `now - 1e9 ms` as "this
 * timestamp", which keeps our scheduling intact without decoding `crt`.
 */
export function encodeDueTimestamp(due: Date): number {
  return Math.floor(due.getTime() / 1000) - TIMESTAMP_DUE_OFFSET_MS;
}

/** Inverse of `encodeDueTimestamp`, used by the package reader and its round-trip tests. */
export function decodeDueTimestamp(value: number): Date {
  return new Date((value + TIMESTAMP_DUE_OFFSET_MS) * 1000);
}
