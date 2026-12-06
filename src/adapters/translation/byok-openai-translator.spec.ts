import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ByokOpenAiTranslator,
  buildTranslationSystemPrompt,
  extractJsonPayload,
} from './byok-openai-translator';
import type { ByokProviderConfig } from '../../core/domain/settings';

const CONFIG: ByokProviderConfig = {
  kind: 'openai-compatible',
  label: 'DeepSeek',
  baseUrl: 'https://api.deepseek.com/v1',
  apiKey: 'sk-test-1234567890',
  model: 'deepseek-chat',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function completion(content: string): Response {
  return jsonResponse({ choices: [{ message: { content } }] });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('ByokOpenAiTranslator', () => {
  it('parses a clean JSON response into senses', async () => {
    const fetchMock = vi.fn(async () =>
      completion('{"senses":[{"pos":"verb","glosses":["to run","to race"]}]}'),
    );
    const translator = new ByokOpenAiTranslator(CONFIG, fetchMock as unknown as typeof fetch);

    const senses = await translator.translate('correr', 'es', 'en');

    expect(senses).toEqual([{ pos: 'verb', glosses: ['to run', 'to race'] }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.deepseek.com/v1/chat/completions');
    expect((init.headers as Record<string, string>).authorization).toBe(
      'Bearer sk-test-1234567890',
    );
    expect(JSON.parse(String(init.body))).toMatchObject({
      model: 'deepseek-chat',
      response_format: { type: 'json_object' },
    });
  });

  it('tolerates fenced and chatty JSON', async () => {
    const fetchMock = vi.fn(async () =>
      completion('Sure!\n```json\n{"senses":[{"pos":"noun","glosses":["bank"]}]}\n```'),
    );
    const translator = new ByokOpenAiTranslator(CONFIG, fetchMock as unknown as typeof fetch);

    expect(await translator.translate('banco', 'es', 'en')).toEqual([
      { pos: 'noun', glosses: ['bank'] },
    ]);
  });

  it('maps 401 to an auth error', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ error: 'unauthorized' }, 401));
    const translator = new ByokOpenAiTranslator(CONFIG, fetchMock as unknown as typeof fetch);

    await expect(translator.translate('correr', 'es', 'en')).rejects.toMatchObject({
      name: 'TranslatorError',
      code: 'translation-auth',
    });
  });

  it('maps 429 to a rate-limited error', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ error: 'slow down' }, 429));
    const translator = new ByokOpenAiTranslator(CONFIG, fetchMock as unknown as typeof fetch);

    await expect(translator.translate('correr', 'es', 'en')).rejects.toMatchObject({
      code: 'translation-rate-limited',
    });
  });

  it('retries once on a network error, then succeeds', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(completion('{"senses":[{"pos":"verb","glosses":["to run"]}]}'));
    const translator = new ByokOpenAiTranslator(CONFIG, fetchMock as unknown as typeof fetch);

    const senses = await translator.translate('correr', 'es', 'en');
    expect(senses[0]?.glosses).toEqual(['to run']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('fails after a second network error', async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const translator = new ByokOpenAiTranslator(CONFIG, fetchMock as unknown as typeof fetch);

    await expect(translator.translate('correr', 'es', 'en')).rejects.toMatchObject({
      code: 'translation-network',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('aborts after the timeout', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const translator = new ByokOpenAiTranslator(
      CONFIG,
      fetchMock as unknown as typeof fetch,
      5_000,
    );

    const pending = translator.translate('correr', 'es', 'en');
    const assertion = expect(pending).rejects.toMatchObject({ code: 'translation-timeout' });
    await vi.advanceTimersByTimeAsync(5_000);
    await assertion;
  });

  it('reports invalid JSON as a parse error', async () => {
    const fetchMock = vi.fn(async () => completion('not json at all'));
    const translator = new ByokOpenAiTranslator(CONFIG, fetchMock as unknown as typeof fetch);

    await expect(translator.translate('correr', 'es', 'en')).rejects.toMatchObject({
      code: 'translation-parse',
    });
  });

  it('is unavailable without an API key or a valid https base URL', async () => {
    const noKey = new ByokOpenAiTranslator({ ...CONFIG, apiKey: ' ' });
    const badUrl = new ByokOpenAiTranslator({ ...CONFIG, baseUrl: 'http://insecure.test' });

    expect(await noKey.isAvailable()).toBe(false);
    expect(await badUrl.isAvailable()).toBe(false);
    expect(await new ByokOpenAiTranslator(CONFIG).isAvailable()).toBe(true);
  });
});

describe('helpers', () => {
  it('extracts the outermost JSON object', () => {
    expect(extractJsonPayload('```json\n{"a":1}\n```')).toBe('{"a":1}');
    expect(extractJsonPayload('prefix {"a":{"b":2}} suffix')).toBe('{"a":{"b":2}}');
    expect(extractJsonPayload('nothing here')).toBeNull();
  });

  it('builds the documented system prompt', () => {
    const prompt = buildTranslationSystemPrompt('es', 'en');
    expect(prompt).toContain('You are a dictionary API');
    expect(prompt).toContain('translation in en');
    expect(prompt).toContain('1-4 senses max');
  });
});
