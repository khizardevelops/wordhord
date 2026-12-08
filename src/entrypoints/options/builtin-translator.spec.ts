import { describe, expect, it, vi } from 'vitest';
import {
  BuiltinTranslatorError,
  formatBytes,
  prepareBuiltinTranslator,
  readBuiltinAvailability,
} from './builtin-translator';

function fakeApi(overrides: Partial<ChromeTranslatorStatic> = {}): ChromeTranslatorStatic {
  return {
    availability: async () => 'available',
    create: async () => ({ translate: async () => 'to run', destroy: () => {} }),
    ...overrides,
  };
}

function progressEvent(loaded: number, total: number): Event {
  return Object.assign(new Event('downloadprogress'), { loaded, total });
}

describe('readBuiltinAvailability', () => {
  it('reports unsupported when the API is missing', async () => {
    await expect(readBuiltinAvailability('es', 'en', undefined)).resolves.toMatchObject({
      state: 'unsupported',
    });
  });

  it('asks for a language profile when the pair is empty', async () => {
    const result = await readBuiltinAvailability('', 'en', fakeApi());
    expect(result.state).toBe('unavailable');
    expect(result.reason).toContain('language profile');
  });

  it('passes through the four browser states', async () => {
    for (const state of ['available', 'downloadable', 'downloading'] as const) {
      const result = await readBuiltinAvailability('es', 'en', fakeApi({ availability: async () => state }));
      expect(result.state).toBe(state);
    }
  });

  it('explains an unavailable pair instead of surfacing a raw error', async () => {
    const result = await readBuiltinAvailability(
      'es',
      'ja',
      fakeApi({ availability: async () => 'unavailable' }),
    );
    expect(result.state).toBe('unavailable');
    expect(result.reason).toContain('es → ja');
  });

  it('turns a thrown availability call into an unavailable state', async () => {
    const result = await readBuiltinAvailability(
      'es',
      'en',
      fakeApi({
        availability: async () => {
          throw new Error('boom');
        },
      }),
    );
    expect(result).toMatchObject({ state: 'unavailable', reason: 'boom' });
  });
});

describe('prepareBuiltinTranslator', () => {
  it('reports download progress from the monitor event', async () => {
    const seen: Array<{ loaded: number; total: number; fraction: number | null }> = [];
    const api = fakeApi({
      create: async (options) => {
        const monitor = new EventTarget();
        options.monitor?.(monitor);
        monitor.dispatchEvent(progressEvent(512, 1024));
        monitor.dispatchEvent(progressEvent(1024, 1024));
        return { translate: async () => 'to run', destroy: () => {} };
      },
    });

    const handle = prepareBuiltinTranslator('es', 'en', (progress) => seen.push(progress), api);
    await handle.result;

    expect(seen).toEqual([
      { loaded: 512, total: 1024, fraction: 0.5 },
      { loaded: 1024, total: 1024, fraction: 1 },
    ]);
  });

  it('reports an unknown total as a null fraction', async () => {
    const seen: Array<{ fraction: number | null }> = [];
    const api = fakeApi({
      create: async (options) => {
        const monitor = new EventTarget();
        options.monitor?.(monitor);
        monitor.dispatchEvent(progressEvent(512, 0));
        return { translate: async () => 'to run', destroy: () => {} };
      },
    });

    const handle = prepareBuiltinTranslator('es', 'en', (progress) => seen.push(progress), api);
    await handle.result;

    expect(seen[0]?.fraction).toBeNull();
  });

  it('destroys the instance when cancelled while creating', async () => {
    const destroy = vi.fn();
    let resolveCreate: (instance: ChromeTranslatorInstance) => void = () => {};
    const api = fakeApi({
      create: () =>
        new Promise<ChromeTranslatorInstance>((resolve) => {
          resolveCreate = resolve;
        }),
    });

    const handle = prepareBuiltinTranslator('es', 'en', () => {}, api);
    handle.cancel();
    resolveCreate({ translate: async () => 'to run', destroy });

    await expect(handle.result).rejects.toBeInstanceOf(BuiltinTranslatorError);
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('destroys an already created instance on cancel', async () => {
    const destroy = vi.fn();
    const api = fakeApi({
      create: async () => ({ translate: async () => 'to run', destroy }),
    });

    const handle = prepareBuiltinTranslator('es', 'en', () => {}, api);
    await handle.result;
    handle.cancel();

    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('rejects with a typed error when the API is unsupported', async () => {
    const handle = prepareBuiltinTranslator('es', 'en', () => {}, undefined);
    await expect(handle.result).rejects.toMatchObject({ code: 'unsupported' });
  });
});

describe('formatBytes', () => {
  it('formats megabytes for the progress label', () => {
    expect(formatBytes(1.4 * 1024 * 1024)).toBe('1.4 MB');
    expect(formatBytes(24 * 1024 * 1024)).toBe('24 MB');
    expect(formatBytes(0)).toBe('0 MB');
  });
});
