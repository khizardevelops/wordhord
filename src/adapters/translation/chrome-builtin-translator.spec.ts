import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChromeBuiltinTranslator } from './chrome-builtin-translator';

function installTranslator(overrides: Partial<ChromeTranslatorStatic>): void {
  (globalThis as { Translator?: ChromeTranslatorStatic }).Translator = {
    availability: async () => 'available',
    create: async () => ({
      translate: async () => 'to run',
      destroy: () => {},
    }),
    ...overrides,
  };
}

afterEach(() => {
  delete (globalThis as { Translator?: ChromeTranslatorStatic }).Translator;
  vi.useRealTimers();
});

describe('ChromeBuiltinTranslator', () => {
  it('maps the single string result to one other sense', async () => {
    installTranslator({});

    const senses = await new ChromeBuiltinTranslator().translate('correr', 'es', 'en');

    expect(senses).toEqual([{ pos: 'other', glosses: ['to run'] }]);
  });

  it('reports translator-unavailable when the API is missing', async () => {
    const translator = new ChromeBuiltinTranslator();

    expect(await translator.isAvailable()).toBe(false);
    await expect(translator.translate('correr', 'es', 'en')).rejects.toMatchObject({
      code: 'translator-unavailable',
    });
  });

  it('reports translator-unavailable when the pair is unsupported', async () => {
    installTranslator({ availability: async () => 'unavailable' });

    await expect(new ChromeBuiltinTranslator().translate('correr', 'es', 'en')).rejects.toMatchObject({
      code: 'translator-unavailable',
    });
  });

  it('does not silently download a model from a translation request', async () => {
    const create = vi.fn(async () => ({
      translate: async () => 'to run',
      destroy: () => {},
    }));
    installTranslator({ availability: async () => 'downloadable', create });

    await expect(new ChromeBuiltinTranslator().translate('correr', 'es', 'en')).rejects.toMatchObject({
      code: 'translator-unavailable',
      message: expect.stringContaining('Settings'),
    });
    expect(create).not.toHaveBeenCalled();
  });

  it('reports a downloading model instead of starting a second download', async () => {
    const create = vi.fn(async () => ({
      translate: async () => 'to run',
      destroy: () => {},
    }));
    installTranslator({ availability: async () => 'downloading', create });

    await expect(new ChromeBuiltinTranslator().translate('correr', 'es', 'en')).rejects.toMatchObject({
      code: 'translator-unavailable',
      message: expect.stringContaining('downloading'),
    });
    expect(create).not.toHaveBeenCalled();
  });

  it('times out instead of hanging when create() never settles', async () => {
    vi.useFakeTimers();
    installTranslator({ create: () => new Promise<ChromeTranslatorInstance>(() => {}) });

    const pending = new ChromeBuiltinTranslator().translate('correr', 'es', 'en');
    const assertion = expect(pending).rejects.toMatchObject({ code: 'translation-timeout' });
    await vi.advanceTimersByTimeAsync(10_000);

    await assertion;
  });

  it('times out when translation itself never settles', async () => {
    vi.useFakeTimers();
    installTranslator({
      create: async () => ({ translate: () => new Promise<string>(() => {}), destroy: () => {} }),
    });

    const pending = new ChromeBuiltinTranslator().translate('correr', 'es', 'en');
    const assertion = expect(pending).rejects.toMatchObject({ code: 'translation-timeout' });
    await vi.advanceTimersByTimeAsync(10_000);

    await assertion;
  });

  it('destroys the translator when it arrives after the timeout', async () => {
    vi.useFakeTimers();
    const destroy = vi.fn();
    let resolveCreate: (instance: ChromeTranslatorInstance) => void = () => {};
    installTranslator({
      create: () =>
        new Promise<ChromeTranslatorInstance>((resolve) => {
          resolveCreate = resolve;
        }),
    });

    const pending = new ChromeBuiltinTranslator().translate('correr', 'es', 'en');
    const assertion = expect(pending).rejects.toMatchObject({ code: 'translation-timeout' });
    await vi.advanceTimersByTimeAsync(10_000);
    await assertion;

    resolveCreate({ translate: async () => 'to run', destroy });
    await vi.advanceTimersByTimeAsync(0);

    expect(destroy).toHaveBeenCalledTimes(1);
  });
});
