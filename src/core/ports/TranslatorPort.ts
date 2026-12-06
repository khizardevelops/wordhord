import type { Sense } from '../domain/Sense';
import type { ErrorCode } from '../../shared/result';

/** Typed translator failure; adapters throw this so callers never parse error strings. */
export class TranslatorError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'TranslatorError';
    this.code = code;
  }
}

/** Outbound translation port (context § 4). */
export interface TranslatorPort {
  /** Returns ranked senses, e.g. [{ pos: "verb", glosses: ["remover", "desprender"] }] */
  translate(text: string, sourceLang: string, targetLang: string): Promise<Sense[]>;
  /** Shown in the popover footer. */
  readonly name: string;
  isAvailable(): Promise<boolean>;
}
