import type { ErrorCode } from '../../shared/result';

/** Typed TTS failure so callers never parse provider error strings. */
export class TtsError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'TtsError';
    this.code = code;
  }
}

export interface TtsAudio {
  bytes: Uint8Array;
  mimeType: string;
}

/**
 * Outbound speech port. `synthesize` returns `null` when the provider is the browser's
 * own speech engine: that engine only exists in a page (never in the service worker), so
 * the requesting UI speaks the text locally.
 */
export interface TtsPort {
  readonly name: string;
  isAvailable(): Promise<boolean>;
  synthesize(text: string, lang: string): Promise<TtsAudio | null>;
}
