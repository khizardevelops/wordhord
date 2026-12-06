import { describe, expect, it } from 'vitest';
import { TranslatorError, type TranslatorPort } from '../ports/TranslatorPort';
import type { Sense } from '../domain/Sense';
import { SaveCardService, TranslateService, buildExternalTranslateUrl } from './translate-and-save-service';
import {
  InMemoryProfileRepository,
  InMemoryVocabRepository,
  RecordingAnkiPush,
} from '../../test/doubles';
import { makeCard, makeProfile, TEST_NOW } from '../../test/factories';

class StubTranslator implements TranslatorPort {
  readonly name = 'stub';
  constructor(
    private readonly result: Sense[] | Error,
    readonly available = true,
  ) {}

  async translate(): Promise<Sense[]> {
    if (this.result instanceof Error) {
      throw this.result;
    }
    return this.result;
  }

  async isAvailable(): Promise<boolean> {
    return this.available;
  }
}

async function setupSave(outcome: 'pushed' | 'queued-failed' | 'deduped' | 'disabled' = 'pushed') {
  const cards = new InMemoryVocabRepository();
  const profiles = new InMemoryProfileRepository();
  await profiles.putProfile(makeProfile());
  const anki = new RecordingAnkiPush(outcome);
  const service = new SaveCardService({ cards, profiles, anki, now: () => TEST_NOW });
  return { service, cards, profiles, anki };
}

describe('TranslateService', () => {
  it('returns senses and the provider name', async () => {
    const profiles = new InMemoryProfileRepository();
    await profiles.putProfile(makeProfile());
    const service = new TranslateService(
      new StubTranslator([{ pos: 'verb', glosses: ['to run'] }]),
      profiles,
    );

    const result = await service.execute({
      text: 'correr',
      sentence: 'Me gusta correr.',
      sourceUrl: 'https://x.test',
      sourceTitle: 'X',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.providerName).toBe('stub');
    expect(result.value.senses).toEqual([{ pos: 'verb', glosses: ['to run'] }]);
    expect(result.value.error).toBeUndefined();
  });

  it('maps a typed translator failure into the response instead of throwing', async () => {
    const profiles = new InMemoryProfileRepository();
    await profiles.putProfile(makeProfile());
    const service = new TranslateService(
      new StubTranslator(new TranslatorError('translation-auth', 'Check your API key')),
      profiles,
    );

    const result = await service.execute({
      text: 'correr',
      sentence: '',
      sourceUrl: '',
      sourceTitle: '',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.error?.code).toBe('translation-auth');
    expect(result.value.senses).toEqual([]);
  });

  it('offers a Google Translate fallback link', async () => {
    const profiles = new InMemoryProfileRepository();
    await profiles.putProfile(makeProfile());
    const service = new TranslateService(
      new StubTranslator(new TranslatorError('translator-unavailable', 'none')),
      profiles,
    );

    const result = await service.execute({
      text: 'correr ahora',
      sentence: '',
      sourceUrl: '',
      sourceTitle: '',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const url = new URL(result.value.externalUrl);
    expect(url.hostname).toBe('translate.google.com');
    expect(url.searchParams.get('sl')).toBe('es');
    expect(url.searchParams.get('tl')).toBe('en');
    expect(url.searchParams.get('text')).toBe('correr ahora');
  });

  it('rejects empty selections before any network call', async () => {
    const profiles = new InMemoryProfileRepository();
    const service = new TranslateService(new StubTranslator([]), profiles);

    const result = await service.execute({
      text: '   ',
      sentence: '',
      sourceUrl: '',
      sourceTitle: '',
    });
    expect(result.ok).toBe(false);
  });
});

describe('buildExternalTranslateUrl', () => {
  it('encodes the text', () => {
    const url = buildExternalTranslateUrl('a&b', 'es', 'en');
    expect(url).toContain('text=a%26b');
  });
});

describe('SaveCardService', () => {
  const request = {
    lemma: 'correr',
    pos: 'verb' as const,
    translations: ['to run'],
    sentence: 'Me gusta correr.',
    sourceUrl: 'https://x.test/a',
    sourceTitle: 'A',
  };

  it('creates a New card with FSRS state and pushes to Anki', async () => {
    const { service, cards, anki } = await setupSave('pushed');

    const result = await service.execute(request);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({ anki: 'pushed', duplicate: false });

    const stored = await cards.getCard(result.value.cardId);
    expect(stored?.state).toBe('New');
    expect(stored?.fsrs.fsrsState).toBe(0);
    expect(stored?.surfaceForms).toEqual(['correr']);
    expect(anki.calls).toHaveLength(1);
  });

  it('dedupes by identity and appends the new surface form instead of erroring', async () => {
    const { service, cards } = await setupSave('deduped');
    await cards.putCard(makeCard({ lemma: 'correr', pos: 'verb', surfaceForms: ['corriendo'] }));

    const result = await service.execute({ ...request, lemma: 'Correr' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.duplicate).toBe(true);
    expect(result.value.anki).toBe('deduped');

    const original = await cards.getCard('card-bank-noun');
    expect(original?.surfaceForms).toEqual(['corriendo', 'Correr']);
    // Still one card for this identity, not a second row.
    expect(await cards.listCards('profile-es')).toHaveLength(1);
  });

  it('keeps the save when Anki is unreachable', async () => {
    const { service, cards } = await setupSave('queued-failed');

    const result = await service.execute(request);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.anki).toBe('queued-failed');
    expect(await cards.getCard(result.value.cardId)).not.toBeNull();
  });

  it('reports a disabled Anki push when no deck is configured', async () => {
    const { service } = await setupSave('disabled');
    const result = await service.execute(request);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.anki).toBe('disabled');
  });

  it('rejects blank lemmas, unknown parts of speech and empty translations', async () => {
    const { service } = await setupSave();

    const blank = await service.execute({ ...request, lemma: '   ' });
    const badPos = await service.execute({ ...request, pos: 'gerund' as never });
    const noGloss = await service.execute({ ...request, translations: ['  '] });

    expect([blank.ok, badPos.ok, noGloss.ok]).toEqual([false, false, false]);
  });

  it('refuses to save without an active profile', async () => {
    const cards = new InMemoryVocabRepository();
    const service = new SaveCardService({
      cards,
      profiles: new InMemoryProfileRepository(),
      anki: new RecordingAnkiPush(),
      now: () => TEST_NOW,
    });

    const result = await service.execute(request);
    expect(result.ok).toBe(false);
  });
});
