import { describe, expect, it } from 'vitest';
import {
  PACK_ATTRIBUTION,
  PACK_LICENSE,
  PACK_SCHEMA,
  addSourceEntry,
  createPackBuilder,
  finalizePack,
  normalizeLemma,
  serializePack,
  type SourceEntry,
} from './pack';

function metadata() {
  return {
    pair: 'es-en',
    built: '2026-12-08',
    source: 'Kaikki Spanish extract',
    license: PACK_LICENSE,
    attribution: PACK_ATTRIBUTION,
    sources: [
      {
        name: 'Kaikki Spanish extract',
        url: 'https://kaikki.org/dictionary/downloads/es/es-extract.jsonl.gz',
      },
    ],
  };
}

const gato: SourceEntry = {
  word: 'Gato',
  pos: 'noun',
  lang_code: 'es',
  translations: [
    { lang_code: 'en', word: 'cat', sense_index: '1' },
    { lang_code: 'en', word: 'cat', sense_index: '1' },
    { lang_code: 'de', word: 'Katze', sense_index: '1' },
    { lang_code: 'en', word: 'hooker', sense_index: '2, 3' },
    { code: 'en', word: 'john', sense_index: '3' },
    { lang_code: 'en', word: '   ', sense_index: '1' },
  ],
  senses: [
    { examples: [{ text: 'El gato duerme.' }] },
    {
      examples: [
        { text: 'Ese gato cobra caro.', translation: 'That cat charges a lot.' },
        { text: 'Ese gato cobra caro.', translation: 'That cat charges a lot.' },
      ],
    },
    {},
  ],
};

describe('normalizeLemma', () => {
  it('trims, NFC-normalizes and lowercases', () => {
    expect(normalizeLemma('  Japo\u0301n ')).toBe('japón');
    expect(normalizeLemma('GATO')).toBe('gato');
  });
});

describe('addSourceEntry', () => {
  it('keeps only the target language and groups glosses by sense index', () => {
    const builder = createPackBuilder();
    expect(addSourceEntry(builder, gato)).toBe(true);
    const entries = builder.lemmas.get('gato');
    expect(entries).toEqual([
      { pos: 'noun', glosses: ['cat'], examples: [{ es: 'El gato duerme.' }] },
      {
        pos: 'noun',
        glosses: ['hooker'],
        examples: [{ es: 'Ese gato cobra caro.', en: 'That cat charges a lot.' }],
      },
      { pos: 'noun', glosses: ['hooker', 'john'] },
    ]);
    expect(builder.headwords.has('Gato')).toBe(true);
  });

  it('merges duplicate entries and their examples', () => {
    const builder = createPackBuilder();
    addSourceEntry(builder, gato);
    addSourceEntry(builder, {
      word: 'gato',
      pos: 'noun',
      lang_code: 'es',
      translations: [{ lang_code: 'en', word: 'cat', sense_index: '1' }],
      senses: [{ examples: [{ text: 'Otro gato.' }] }],
    });
    const entries = builder.lemmas.get('gato') ?? [];
    expect(entries).toHaveLength(3);
    expect(entries[0]?.examples?.map((example) => example.es)).toEqual([
      'El gato duerme.',
      'Otro gato.',
    ]);
  });

  it('preserves multi-word headwords', () => {
    const builder = createPackBuilder();
    addSourceEntry(builder, {
      word: 'a pesar de',
      pos: 'phrase',
      lang_code: 'es',
      translations: [{ lang_code: 'en', word: 'despite', sense_index: '1' }],
    });
    expect(builder.lemmas.get('a pesar de')).toEqual([
      { pos: 'phrase', glosses: ['despite'] },
    ]);
  });

  it('keeps translations without a sense index in a general group', () => {
    const builder = createPackBuilder();
    addSourceEntry(builder, {
      word: 'sin-indice',
      pos: 'adv',
      lang_code: 'es',
      translations: [{ lang_code: 'en', word: 'without index' }],
    });
    expect(builder.lemmas.get('sin-indice')).toEqual([
      { pos: 'adv', glosses: ['without index'] },
    ]);
  });

  it('skips entries with no target-language gloss', () => {
    const builder = createPackBuilder();
    expect(
      addSourceEntry(builder, {
        word: 'perro',
        pos: 'noun',
        lang_code: 'es',
        translations: [{ lang_code: 'fr', word: 'chien', sense_index: '1' }],
      }),
    ).toBe(false);
    expect(addSourceEntry(builder, { word: 'nada', pos: 'noun', lang_code: 'es' })).toBe(false);
    expect(builder.lemmas.size).toBe(0);
  });
});

describe('finalizePack', () => {
  it('sorts lemmas, counts everything and keeps the schema stable', () => {
    const builder = createPackBuilder();
    addSourceEntry(builder, {
      word: 'zorro',
      pos: 'noun',
      lang_code: 'es',
      translations: [{ lang_code: 'en', word: 'fox', sense_index: '1' }],
    });
    addSourceEntry(builder, {
      word: 'abeja',
      pos: 'noun',
      lang_code: 'es',
      translations: [{ lang_code: 'en', word: 'bee', sense_index: '1' }],
    });
    const pack = finalizePack(builder, metadata());
    expect(pack.schema).toBe(PACK_SCHEMA);
    expect(Object.keys(pack.lemmas)).toEqual(['abeja', 'zorro']);
    expect(pack.counts).toEqual({ headwords: 2, lemmas: 2, senses: 2, glosses: 2 });
    expect(JSON.parse(serializePack(pack))).toEqual(pack);
  });
});
