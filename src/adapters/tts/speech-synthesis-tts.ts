import type { TtsAudio, TtsPort } from '../../core/ports/TtsPort';

export interface SpeechVoiceLike {
  name: string;
  lang: string;
  voiceURI: string;
  localService?: boolean;
}

/**
 * Best voice for a target language: exact tag first, then prefix match, preferring local
 * (offline) voices. Pure so the options page and tests can share it.
 */
export function pickVoice<T extends SpeechVoiceLike>(
  voices: readonly T[],
  lang: string,
  preferredUri?: string | null,
): T | null {
  if (voices.length === 0) {
    return null;
  }
  const target = lang.toLowerCase();
  const preferred = preferredUri
    ? voices.find((voice) => voice.voiceURI === preferredUri && matches(voice, target))
    : undefined;
  if (preferred) {
    return preferred;
  }

  const candidates = voices.filter((voice) => matches(voice, target));
  if (candidates.length === 0) {
    return null;
  }
  const exact = candidates.filter((voice) => voice.lang.toLowerCase() === target);
  const pool = exact.length > 0 ? exact : candidates;
  return pool.find((voice) => voice.localService) ?? pool[0] ?? null;
}

function matches(voice: SpeechVoiceLike, target: string): boolean {
  const value = voice.lang.toLowerCase();
  return (
    value === target ||
    value.startsWith(`${target}-`) ||
    target.startsWith(`${value}-`) ||
    // `es-419` should still find `es-ES`: compare the primary subtag.
    value.split('-')[0] === target.split('-')[0]
  );
}

/**
 * Browser `speechSynthesis` provider. `synthesize` returns `null`: the requesting page
 * speaks the text with the voice chosen by `pickVoice`.
 */
export class SpeechSynthesisTts implements TtsPort {
  readonly name = 'built-in';

  /**
   * Always true: this provider is a marker. The service worker has no
   * `speechSynthesis`, so the requesting page is the only place that can tell whether a
   * voice exists; it does that in `speakWithBrowser`.
   */
  async isAvailable(): Promise<boolean> {
    return true;
  }

  /** `null` = "speak this in the requesting page", which owns the real engine. */
  async synthesize(): Promise<TtsAudio | null> {
    return null;
  }
}
