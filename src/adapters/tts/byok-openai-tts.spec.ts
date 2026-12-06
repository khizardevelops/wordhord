import { describe, expect, it, vi } from 'vitest';
import { ByokOpenAiTts } from './byok-openai-tts';
import type { ByokProviderConfig } from '../../core/domain/settings';

const CONFIG: ByokProviderConfig = {
  kind: 'openai-compatible',
  label: 'OpenAI',
  baseUrl: 'https://api.openai.com/v1/',
  apiKey: 'sk-test',
  model: 'gpt-4o-mini-tts',
};

function audioResponse(bytes = [1, 2, 3]): Response {
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: { 'content-type': 'audio/mpeg' },
  });
}

describe('ByokOpenAiTts', () => {
  it('posts the speech request and returns the audio bytes', async () => {
    const fetchMock = vi.fn(async () => audioResponse());
    const tts = new ByokOpenAiTts(CONFIG, fetchMock as unknown as typeof fetch);

    const audio = await tts.synthesize('correr', 'es');

    expect(audio.bytes).toEqual(new Uint8Array([1, 2, 3]));
    expect(audio.mimeType).toBe('audio/mpeg');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.openai.com/v1/audio/speech');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer sk-test');
    expect(JSON.parse(String(init.body))).toEqual({
      model: 'gpt-4o-mini-tts',
      input: 'correr',
      voice: 'alloy',
      response_format: 'mp3',
    });
  });

  it('reports a chat-only provider as tts-unsupported on 404', async () => {
    const tts = new ByokOpenAiTts(
      { ...CONFIG, label: 'DeepSeek' },
      (async () => new Response('not found', { status: 404 })) as typeof fetch,
    );

    await expect(tts.synthesize('correr', 'es')).rejects.toMatchObject({
      code: 'tts-unsupported',
      message: 'DeepSeek has no speech endpoint at /audio/speech',
    });
  });

  it('maps 401 to translation-auth and 429 to rate limited', async () => {
    const unauthorized = new ByokOpenAiTts(
      CONFIG,
      (async () => new Response('', { status: 401 })) as typeof fetch,
    );
    await expect(unauthorized.synthesize('correr', 'es')).rejects.toMatchObject({
      code: 'translation-auth',
    });

    const limited = new ByokOpenAiTts(
      CONFIG,
      (async () => new Response('', { status: 429 })) as typeof fetch,
    );
    await expect(limited.synthesize('correr', 'es')).rejects.toMatchObject({
      code: 'translation-rate-limited',
    });
  });

  it('times out instead of hanging', async () => {
    vi.useFakeTimers();
    const tts = new ByokOpenAiTts(
      CONFIG,
      ((_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        })) as unknown as typeof fetch,
    );

    const pending = tts.synthesize('correr', 'es');
    const assertion = expect(pending).rejects.toMatchObject({ code: 'translation-timeout' });
    await vi.advanceTimersByTimeAsync(30_000);
    await assertion;
    vi.useRealTimers();
  });

  it('rejects empty audio', async () => {
    const tts = new ByokOpenAiTts(
      CONFIG,
      (async () => new Response(new Uint8Array([]), { status: 200 })) as typeof fetch,
    );
    await expect(tts.synthesize('correr', 'es')).rejects.toMatchObject({
      code: 'translation-parse',
    });
  });
});
