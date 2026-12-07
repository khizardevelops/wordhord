import initSqlJs, { type Database } from 'sql.js';
import JSZip from 'jszip';
import { beforeAll, describe, expect, it } from 'vitest';
import type { LanguageProfile } from '../../core/domain/LanguageProfile';
import type { VocabCard } from '../../core/domain/VocabCard';
import { newFsrsData } from '../../core/domain/cardState';
import { ANKI_MODEL_NAME } from '../../core/domain/AnkiNote';
import { buildApkg } from './apkg-builder';
import { decodeDueTimestamp, encodeDueTimestamp, fieldChecksum } from './apkg-format';

const EXPORTED_AT = new Date('2026-02-01T12:00:00.000Z');

const PROFILE: LanguageProfile = {
  id: 'profile-1',
  targetLang: 'es',
  nativeLang: 'en',
  active: true,
  ankiDeck: 'LanguageImmersion::es',
  createdAt: '2026-01-01T00:00:00.000Z',
};

function card(overrides: Partial<VocabCard> & Pick<VocabCard, 'id' | 'lemma' | 'pos'>): VocabCard {
  const fsrs = newFsrsData(EXPORTED_AT);
  return {
    languageProfileId: PROFILE.id,
    surfaceForms: [overrides.lemma],
    translations: ['to run'],
    context: {
      sentence: 'Me gusta correr por la mañana.',
      sourceUrl: 'https://example.com/lectura',
      sourceTitle: 'Lectura',
      capturedAt: EXPORTED_AT.toISOString(),
    },
    state: 'New',
    fsrs,
    ankiNoteId: null,
    origin: 'web',
    createdAt: EXPORTED_AT.toISOString(),
    updatedAt: EXPORTED_AT.toISOString(),
    ...overrides,
  };
}

let SQL: Awaited<ReturnType<typeof initSqlJs>>;

async function openPackage(bytes: Uint8Array): Promise<{ db: Database; entries: string[] }> {
  const zip = await JSZip.loadAsync(bytes);
  const entries = Object.keys(zip.files).sort();
  const collection = await zip.file('collection.anki2')!.async('uint8array');
  return { db: new SQL.Database(collection), entries };
}

function rows(db: Database, sql: string): Record<string, string | number | null>[] {
  const statement = db.prepare(sql);
  const out: Record<string, string | number | null>[] = [];
  try {
    while (statement.step()) {
      out.push(statement.getAsObject() as Record<string, string | number | null>);
    }
  } finally {
    statement.free();
  }
  return out;
}

beforeAll(async () => {
  SQL = await initSqlJs({ locateFile: (file) => `node_modules/sql.js/dist/${file}` });
});

describe('buildApkg', () => {
  it('produces a zip with a schema 11 collection and an empty media database', async () => {
    const result = await buildApkg({
      profile: PROFILE,
      cards: [card({ id: 'card-1', lemma: 'correr', pos: 'verb' })],
      exportedAt: EXPORTED_AT,
    });

    expect(result.cards).toBe(1);
    expect(result.skipped).toBe(0);
    expect(result.deck).toBe('LanguageImmersion::es');

    const { db, entries } = await openPackage(result.bytes);
    try {
      expect(entries).toEqual(['collection.anki2', 'media']);
      const [[col]] = [rows(db, 'SELECT ver, crt, models, decks, dconf FROM col')];
      expect(col?.ver).toBe(11);
      expect(col?.crt).toBe(0);
      // Anki builds the hierarchy from this name, so the package keeps the profile's path.
      expect(JSON.parse(String(col?.decks))['1'].name).toBe('LanguageImmersion::es');
      expect(Object.keys(JSON.parse(String(col?.dconf)))).toEqual(['1']);
    } finally {
      db.close();
    }
  });

  it('writes the Wordhord note type with the same fields AnkiConnect returns', async () => {
    const result = await buildApkg({
      profile: PROFILE,
      cards: [card({ id: 'card-1', lemma: 'correr', pos: 'verb' })],
      exportedAt: EXPORTED_AT,
    });
    const { db } = await openPackage(result.bytes);
    try {
      const models = JSON.parse(String(rows(db, 'SELECT models FROM col')[0]?.models));
      const notetype = Object.values(models)[0] as Record<string, unknown>;
      expect(notetype.name).toBe(ANKI_MODEL_NAME);
      expect((notetype.flds as { name: string }[]).map((f) => f.name)).toEqual([
        'Front',
        'Back',
        'ContextSentence',
        'SourceURL',
        'PartOfSpeech',
      ]);
      expect(notetype.req).toEqual([[0, 'all', [0]]]);
      const template = (notetype.tmpls as { qfmt: string; afmt: string }[])[0];
      expect(template?.qfmt).toBe('{{Front}}');
      expect(template?.afmt).toContain('{{FrontSide}}');
    } finally {
      db.close();
    }
  });

  it('writes one note and one card per saved card, with Anki separators and a checksum', async () => {
    const result = await buildApkg({
      profile: PROFILE,
      cards: [
        card({ id: 'card-1', lemma: 'correr', pos: 'verb', translations: ['to run', 'to jog'] }),
        card({ id: 'card-2', lemma: 'banco', pos: 'noun', translations: ['bank'] }),
      ],
      exportedAt: EXPORTED_AT,
    });
    const { db } = await openPackage(result.bytes);
    try {
      const notes = rows(db, 'SELECT guid, flds, sfld, csum FROM notes ORDER BY flds');
      expect(notes).toHaveLength(2);
      const bank = notes.find((note) => String(note.guid) === 'card-2');
      // Anki stores fields joined by a literal U+001F unit separator.
      expect(String(bank?.flds).split('\u001f')).toEqual([
        'banco (noun)',
        'bank',
        'Me gusta correr por la mañana.',
        'https://example.com/lectura',
        'noun',
      ]);
      expect(bank?.sfld).toBe('banco (noun)');
      expect(bank?.csum).toBe(await fieldChecksum('banco (noun)'));
      expect(rows(db, 'SELECT id FROM cards')).toHaveLength(2);
    } finally {
      db.close();
    }
  });

  it('is deterministic: the same cards always produce the same note ids and guids', async () => {
    const cards = [card({ id: 'card-1', lemma: 'correr', pos: 'verb' })];
    const first = await buildApkg({ profile: PROFILE, cards, exportedAt: EXPORTED_AT });
    const second = await buildApkg({ profile: PROFILE, cards, exportedAt: EXPORTED_AT });
    const open = async (bytes: Uint8Array) => {
      const { db } = await openPackage(bytes);
      const out = rows(db, 'SELECT id, guid, sfld FROM notes ORDER BY id');
      db.close();
      return out;
    };
    expect(await open(first.bytes)).toEqual(await open(second.bytes));
    expect(await open(first.bytes)).toEqual([
      { id: EXPORTED_AT.getTime() + 0, guid: 'card-1', sfld: 'correr (verb)' },
    ]);
  });

  it('schedules review cards in Anki s review queue with a real due timestamp', async () => {
    const due = new Date('2026-03-01T08:00:00.000Z');
    const result = await buildApkg({
      profile: PROFILE,
      cards: [
        card({
          id: 'card-1',
          lemma: 'correr',
          pos: 'verb',
          state: 'Known',
          fsrs: {
            ...newFsrsData(EXPORTED_AT),
            fsrsState: 2,
            due: due.toISOString(),
            scheduledDays: 12,
            reps: 4,
          },
        }),
      ],
      exportedAt: EXPORTED_AT,
    });
    const { db } = await openPackage(result.bytes);
    try {
      const [only] = rows(db, 'SELECT type, queue, due, ivl, reps FROM cards');
      expect(only?.type).toBe(2);
      expect(only?.queue).toBe(2);
      expect(only?.ivl).toBe(12);
      expect(only?.reps).toBe(4);
      expect(decodeDueTimestamp(Number(only?.due)).toISOString()).toBe(due.toISOString());
    } finally {
      db.close();
    }
  });

  it('keeps new cards in the new queue and skips cards without translations', async () => {
    const result = await buildApkg({
      profile: PROFILE,
      cards: [
        card({ id: 'card-1', lemma: 'correr', pos: 'verb' }),
        card({ id: 'card-2', lemma: 'hola', pos: 'other', translations: [] }),
      ],
      exportedAt: EXPORTED_AT,
    });
    expect(result).toMatchObject({ cards: 1, skipped: 1 });
    const { db } = await openPackage(result.bytes);
    try {
      const [only] = rows(db, 'SELECT type, queue, due, ivl FROM cards');
      expect(only?.type).toBe(0);
      expect(only?.queue).toBe(0);
      expect(only?.ivl).toBe(0);
      expect(Number(only?.due)).toBeGreaterThan(0);
    } finally {
      db.close();
    }
  });
});

describe('apkg format helpers', () => {
  it("round-trips an absolute due timestamp through Anki's offset encoding", () => {
    const due = new Date('2026-05-04T10:30:00.000Z');
    expect(decodeDueTimestamp(encodeDueTimestamp(due)).toISOString()).toBe(due.toISOString());
  });

  it('hashes the first field exactly like Anki', async () => {
    // Anki: u32::from_be_bytes(sha1(field)[..4]) — sha1("banco (noun)") starts 212d11e9.
    await expect(fieldChecksum('banco (noun)')).resolves.toBe(0x212d11e9);
  });

  it('normalizes the field before hashing, as Anki does on import', async () => {
    await expect(fieldChecksum('  Banco   (noun) ')).resolves.toBe(
      await fieldChecksum('banco (noun)'),
    );
  });
});
