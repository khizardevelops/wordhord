import { describe, expect, it, vi } from 'vitest';
import { listProviderModels } from './provider-models';
import type { ByokProviderConfig } from '../../core/domain/settings';

const CONFIG: ByokProviderConfig = {
  kind: 'openai-compatible',
  label: 'Groq',
  baseUrl: 'https://api.groq.com/openai/v1',
  apiKey: 'gsk-test-1234567890',
  model: '',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('listProviderModels', () => {
  it('returns the ids the provider reports, filtered to chat models', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        data: [
          { id: 'openai/gpt-oss-120b' },
          { id: 'llama-3.3-70b-versatile' },
          { id: 'whisper-large-v3' },
          { id: 'playai-tts' },
          { id: 'nomic-embed-text-v1_5' },
          { id: 'llama-guard-4-12b' },
          { id: 'openai/gpt-oss-safeguard-20b' },
        ],
      }),
    );

    const models = await listProviderModels(CONFIG, fetchMock as unknown as typeof fetch);

    // `llama-guard` is a moderation helper; `safeguard` is a real chat model.
    expect(models).toEqual([
      'llama-3.3-70b-versatile',
      'openai/gpt-oss-120b',
      'openai/gpt-oss-safeguard-20b',
    ]);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.groq.com/openai/v1/models');
    expect((init.headers as Record<string, string>).authorization).toBe(
      'Bearer gsk-test-1234567890',
    );
  });

  it('drops models the provider declares as non-text, whatever their name', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        data: [
          { id: 'chat-1', output_modalities: ['text'] },
          { id: 'chat-2', output_modalities: ['text', 'image'] },
          { id: 'voice-9', output_modalities: ['speech'] },
          { id: 'ears-9', output_modalities: ['transcription'] },
        ],
      }),
    );

    const models = await listProviderModels(CONFIG, fetchMock as unknown as typeof fetch);

    expect(models).toEqual(['chat-1', 'chat-2']);
  });

  it('keeps matching by name when the provider declares no modalities', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ data: [{ id: 'whisper-large-v3' }, { id: 'chat-1' }] }),
    );

    await expect(listProviderModels(CONFIG, fetchMock as unknown as typeof fetch)).resolves.toEqual(
      ['chat-1'],
    );
  });

  it('accepts the bare array shape some gateways return', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(['m-b', 'm-a', 'm-a']));

    await expect(listProviderModels(CONFIG, fetchMock as unknown as typeof fetch)).resolves.toEqual(
      ['m-a', 'm-b'],
    );
  });

  it('refuses to call the provider without a key', async () => {
    const fetchMock = vi.fn();

    await expect(
      listProviderModels({ ...CONFIG, apiKey: '  ' }, fetchMock as unknown as typeof fetch),
    ).rejects.toMatchObject({ code: 'translation-auth' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports a rejected key as an auth failure', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ error: 'invalid_api_key' }, 401));

    await expect(
      listProviderModels(CONFIG, fetchMock as unknown as typeof fetch),
    ).rejects.toMatchObject({ code: 'translation-auth', message: 'Check your Groq API key' });
  });

  it('surfaces a non-JSON body as a parse failure', async () => {
    const fetchMock = vi.fn(async () => new Response('<html>oops</html>', { status: 200 }));

    await expect(
      listProviderModels(CONFIG, fetchMock as unknown as typeof fetch),
    ).rejects.toMatchObject({ code: 'translation-parse' });
  });
});
