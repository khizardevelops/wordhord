import { describe, expect, it } from 'vitest';
import { pickVoice, type SpeechVoiceLike } from './speech-synthesis-tts';

const VOICES: SpeechVoiceLike[] = [
  { name: 'English US', lang: 'en-US', voiceURI: 'en-us', localService: true },
  { name: 'Spanish Spain', lang: 'es-ES', voiceURI: 'es-es', localService: true },
  { name: 'Spanish Mexico', lang: 'es-MX', voiceURI: 'es-mx', localService: true },
  { name: 'Spanish Remote', lang: 'es-ES', voiceURI: 'es-remote', localService: false },
];

describe('pickVoice', () => {
  it('prefers the saved voice when it still matches the language', () => {
    expect(pickVoice(VOICES, 'es', 'es-mx')?.voiceURI).toBe('es-mx');
  });

  it('ignores a saved voice from another language', () => {
    expect(pickVoice(VOICES, 'es', 'en-us')?.voiceURI).toBe('es-es');
  });

  it('matches a bare language prefix and prefers local voices', () => {
    expect(pickVoice(VOICES, 'es')?.name).toBe('Spanish Spain');
  });

  it('matches a regional language against a more specific voice', () => {
    expect(pickVoice(VOICES, 'es-419')?.lang).toBe('es-ES');
  });

  it('returns null when no voice speaks the language', () => {
    expect(pickVoice(VOICES, 'fr')).toBeNull();
    expect(pickVoice([], 'es')).toBeNull();
  });
});
