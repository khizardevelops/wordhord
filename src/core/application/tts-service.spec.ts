import { describe, expect, it } from 'vitest';
import { TtsService } from './tts-service';
import { TtsError, type TtsAudio, type TtsPort } from '../ports/TtsPort';

class FakeTts implements TtsPort {
  readonly calls: string[] = [];

  constructor(
    readonly name: string,
    private readonly behaviour: {
      audio?: TtsAudio | null;
      error?: TtsError;
      available?: boolean;
    } = {},
  ) {}

  async isAvailable(): Promise<boolean> {
    return this.behaviour.available ?? true;
  }

  async synthesize(text: string): Promise<TtsAudio | null> {
    this.calls.push(text);
    if (this.behaviour.error) {
      throw this.behaviour.error;
    }
    return this.behaviour.audio ?? null;
  }
}

const AUDIO: TtsAudio = { bytes: new Uint8Array([1, 2, 3]), mimeType: 'audio/mpeg' };

describe('TtsService', () => {
  it('prefers BYOK audio and returns it base64-encoded', async () => {
    const byok = new FakeTts('OpenAI', { audio: AUDIO });
    const builtin = new FakeTts('built-in');
    const service = new TtsService({ byok, builtin });

    const result = await service.speak('correr', 'es');

    expect(result).toMatchObject({ provider: 'byok', providerName: 'OpenAI', mimeType: 'audio/mpeg' });
    expect(result.audioBase64).toBe('AQID');
    expect(builtin.calls).toEqual([]);
  });

  it('falls back to the built-in voice when the provider fails', async () => {
    const byok = new FakeTts('OpenAI', {
      error: new TtsError('tts-unsupported', 'no audio endpoint'),
    });
    const service = new TtsService({ byok, builtin: new FakeTts('built-in') });

    const result = await service.speak('correr', 'es');

    expect(result).toEqual({ provider: 'builtin', providerName: 'built-in' });
  });

  it('reports tts-unavailable when nothing is configured', async () => {
    const service = new TtsService({ byok: null, builtin: null });
    await expect(service.speak('correr', 'es')).rejects.toMatchObject({ code: 'tts-unavailable' });
  });

  it('skips an unavailable BYOK provider without calling it', async () => {
    const byok = new FakeTts('OpenAI', { available: false, audio: AUDIO });
    const service = new TtsService({ byok, builtin: new FakeTts('built-in') });

    await service.speak('correr', 'es');
    expect(byok.calls).toEqual([]);
  });

  it('serves repeated text from the cache', async () => {
    const byok = new FakeTts('OpenAI', { audio: AUDIO });
    const service = new TtsService({ byok, builtin: null });

    await service.speak('correr', 'es');
    await service.speak('correr', 'es');

    expect(byok.calls).toHaveLength(1);
    expect(service.cacheSize()).toBe(1);
  });

  it('evicts the least recently used entry', async () => {
    const byok = new FakeTts('OpenAI', { audio: AUDIO });
    const service = new TtsService({ byok, builtin: null }, 2);

    await service.speak('uno', 'es');
    await service.speak('dos', 'es');
    await service.speak('uno', 'es');
    await service.speak('tres', 'es');

    expect(service.cacheSize()).toBe(2);
    await service.speak('dos', 'es');
    expect(byok.calls.filter((text) => text === 'dos')).toHaveLength(2);
  });

  it('rejects empty text', async () => {
    const service = new TtsService({ byok: null, builtin: new FakeTts('built-in') });
    await expect(service.speak('   ', 'es')).rejects.toMatchObject({ code: 'tts-unavailable' });
  });

  it('reports provider availability for the footer', async () => {
    const service = new TtsService({ byok: new FakeTts('OpenAI'), builtin: new FakeTts('built-in') });
    expect(await service.status()).toEqual({
      providerName: 'OpenAI',
      builtinAvailable: true,
      byokConfigured: true,
    });
  });
});

describe('bytesToBase64', () => {
  it('handles chunks larger than the argument limit', async () => {
    const { bytesToBase64 } = await import('./tts-service');
    const bytes = new Uint8Array(70_000).fill(65);
    const encoded = bytesToBase64(bytes);
    expect(atob(encoded)).toHaveLength(70_000);
  });
});
