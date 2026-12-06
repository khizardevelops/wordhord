import type { Sense } from '../domain/Sense';

/** Outbound translation port (context § 4). */
export interface TranslatorPort {
  /** Returns ranked senses, e.g. [{ pos: "verb", glosses: ["remover", "desprender"] }] */
  translate(text: string, sourceLang: string, targetLang: string): Promise<Sense[]>;
  /** Shown in the popover footer. */
  readonly name: string;
  isAvailable(): Promise<boolean>;
}
