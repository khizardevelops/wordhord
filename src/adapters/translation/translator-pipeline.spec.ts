import { describe, expect, it } from 'vitest';
import { TranslatorPipeline } from './translator-pipeline';
import { TranslatorError, type TranslatorPort } from '../../core/ports/TranslatorPort';
import type { Sense } from '../../core/domain/Sense';

class FakeProvider implements TranslatorPort {
  readonly calls: string[] = [];

  constructor(
    readonly name: string,
    private readonly behaviour: { senses?: Sense[]; error?: TranslatorError; available?: boolean },
  ) {}

  async isAvailable(): Promise<boolean> {
    return this.behaviour.available ?? true;
  }

  async translate(text: string): Promise<Sense[]> {
    this.calls.push(text);
    if (this.behaviour.error) {
      throw this.behaviour.error;
    }
    return this.behaviour.senses ?? [];
  }
}

const GLOSS: Sense[] = [{ pos: 'verb', glosses: ['to run'] }];

describe('TranslatorPipeline', () => {
  it('prefers BYOK when it is configured and apple', async () => {
    const byok = new FakeProvider('DeepSeek', { senses: GLOSS });
    const builtin = new FakeProvider('built-in', { senses: [{ pos: 'other', glosses: ['run'] }] });
    const pipeline = new TranslatorPipeline({ byok, builtin });

    expect(await pipeline.translate('correr', 'es', 'en')).toEqual(GLOSS);
    expect(pipeline.name).toBe('DeepSeek');
    expect(builtin.calls).toHaveLength(0);
  });

  it('falls through to the built-in translator when BYOK fails', async () => {
    const byok = new FakeProvider('DeepSeek', {
      error: new TranslatorError('translation-auth', 'bad key'),
    });
    const builtin = new FakeProvider('built-in', {
      senses: [{ pos: 'other', glosses: ['to run'] }],
    });
    const pipeline = new TranslatorPipeline({ byok, builtin });

    const senses = await pipeline.translate('correr', 'es', 'en');
    expect(senses).toEqual([{ pos: 'other', glosses: ['to run'] }]);
    expect(pipeline.name).toBe('built-in');
  });

  it('skips an unavailable BYOK provider without calling it', async () => {
    const byok = new FakeProvider('DeepSeek', { senses: GLOSS, available: false });
    const builtin = new FakeProvider('built-in', {
      senses: [{ pos: 'other', glosses: ['run'] }],
    });
    const pipeline = new TranslatorPipeline({ byok, builtin });

    await pipeline.translate('correr', 'es', 'en');
    expect(byok.calls).toHaveLength(0);
    expect(pipeline.name).toBe('built-in');
  });

  it('throws the BYOK error when no provider succeeds, keeping the provider name', async () => {
    const byok = new FakeProvider('DeepSeek', {
      error: new TranslatorError('translation-rate-limited', 'slow down'),
    });
    const builtin = new FakeProvider('built-in', {
      error: new TranslatorError('translator-unavailable', 'no model'),
    });
    const pipeline = new TranslatorPipeline({ byok, builtin });

    await expect(pipeline.translate('correr', 'es', 'en')).rejects.toMatchObject({
      code: 'translation-rate-limited',
    });
    expect(pipeline.name).toBe('built-in');
  });

  it('reports translator-unavailable when nothing is configured', async () => {
    const pipeline = new TranslatorPipeline({ byok: null, builtin: null });

    expect(await pipeline.isAvailable()).toBe(false);
    await expect(pipeline.translate('correr', 'es', 'en')).rejects.toMatchObject({
      code: 'translator-unavailable',
    });
    expect(pipeline.name).toBe('none');
  });
});
