import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, type WordhordDatabase } from './db';
import { DuplicateCardError } from './errors';
import { DexieVocabRepository } from './dexie-vocab-repository';
import { DexieProfileRepository } from './dexie-profile-repository';
import type { VocabCard } from '../../core/domain/VocabCard';
import type { LanguageProfile } from '../../core/domain/LanguageProfile';
import type { ReviewLog } from '../../core/domain/ReviewGrade';

const NOW = new Date('2026-04-02T10:00:00.000Z');

let db: WordhordDatabase;
let repository: DexieVocabRepository;
let profiles: DexieProfileRepository;

function makeCard(overrides: Partial<VocabCard> = {}): VocabCard {
  return {
    id: 'card-1',
    languageProfileId: 'profile-1',
    lemma: 'bank',
    pos: 'noun',
    surfaceForms: ['bank'],
    translations: ['banco'],
    context: {
      sentence: 'El banco está cerrado.',
      sourceUrl: 'https://example.com',
      sourceTitle: 'Example',
      capturedAt: NOW.toISOString(),
    },
    state: 'New',
    fsrs: {
      due: NOW.toISOString(),
      stability: 0,
      difficulty: 0,
      scheduledDays: 0,
      learningSteps: 0,
      reps: 0,
      lapses: 0,
      lastReview: null,
      fsrsState: 0,
    },
    ankiNoteId: null,
    origin: 'web',
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    ...overrides,
  };
}

function makeProfile(overrides: Partial<LanguageProfile> = {}): LanguageProfile {
  return {
    id: 'profile-1',
    targetLang: 'es',
    nativeLang: 'en',
    active: true,
    ankiDeck: 'LanguageImmersion::es',
    createdAt: NOW.toISOString(),
    ...overrides,
  };
}

function makeLog(overrides: Partial<ReviewLog> = {}): ReviewLog {
  return {
    id: 'log-1',
    cardId: 'card-1',
    grade: 'Good',
    reviewedAt: NOW.toISOString(),
    prevState: 'New',
    newState: 'Learning',
    scheduledIntervalDays: 0,
    source: 'inline',
    ...overrides,
  };
}

beforeEach(async () => {
  db = createDatabase(`wordhord-test-${crypto.randomUUID()}`);
  await db.open();
  repository = new DexieVocabRepository(db);
  profiles = new DexieProfileRepository(db);
});

afterEach(async () => {
  await db.delete();
});

describe('DexieVocabRepository', () => {
  it('creates, reads, updates and deletes cards', async () => {
    const card = makeCard();
    await repository.putCard(card);

    expect(await repository.getCard(card.id)).toEqual(card);

    await repository.putCard({ ...card, translations: ['banco', 'banca'] });
    expect((await repository.getCard(card.id))?.translations).toEqual(['banco', 'banca']);

    await repository.deleteCard(card.id);
    expect(await repository.getCard(card.id)).toBeNull();
  });

  it('enforces identity uniqueness at the database layer', async () => {
    await repository.putCard(makeCard({ id: 'card-1' }));

    await expect(repository.putCard(makeCard({ id: 'card-2' }))).rejects.toBeInstanceOf(
      DuplicateCardError,
    );
  });

  it('allows the same lemma with a different part of speech', async () => {
    await repository.putCard(makeCard({ id: 'bank-noun', pos: 'noun' }));
    await repository.putCard(makeCard({ id: 'bank-verb', pos: 'verb' }));
    await repository.putCard(makeCard({ id: 'bank-other', pos: 'other' }));

    expect(await repository.listCards('profile-1')).toHaveLength(3);
  });

  it('finds a card by identity', async () => {
    await repository.putCard(makeCard({ id: 'bank-noun', pos: 'noun' }));

    const found = await repository.findCardByIdentity('profile-1', 'bank', 'noun');
    expect(found?.id).toBe('bank-noun');
    expect(await repository.findCardByIdentity('profile-1', 'bank', 'verb')).toBeNull();
  });

  it('lists cards for one profile only', async () => {
    await repository.putCard(makeCard({ id: 'a', languageProfileId: 'profile-1' }));
    await repository.putCard(
      makeCard({ id: 'b', languageProfileId: 'profile-2', lemma: 'correr', pos: 'verb' }),
    );

    const cards = await repository.listCards('profile-1');
    expect(cards.map((card) => card.id)).toEqual(['a']);
  });

  it('returns due cards at and before the boundary, sorted by due date', async () => {
    await repository.putCard(
      makeCard({ id: 'due-earlier', fsrs: { ...makeCard().fsrs, due: '2026-04-01T00:00:00.000Z' } }),
    );
    await repository.putCard(
      makeCard({
        id: 'due-exact',
        pos: 'verb',
        fsrs: { ...makeCard().fsrs, due: NOW.toISOString() },
      }),
    );
    await repository.putCard(
      makeCard({
        id: 'not-due',
        pos: 'other',
        fsrs: { ...makeCard().fsrs, due: '2026-05-01T00:00:00.000Z' },
      }),
    );

    const due = await repository.dueCards('profile-1', NOW);
    expect(due.map((card) => card.id)).toEqual(['due-earlier', 'due-exact']);
  });

  it('appends review logs and lists them in chronological order', async () => {
    await repository.putCard(makeCard());
    await repository.appendReviewLog(
      makeLog({ id: 'log-2', reviewedAt: '2026-04-03T10:00:00.000Z' }),
    );
    await repository.appendReviewLog(makeLog({ id: 'log-1' }));

    const logs = await repository.listReviewLogs('card-1');
    expect(logs.map((log) => log.id)).toEqual(['log-1', 'log-2']);
  });

  it('deletes review logs with their card', async () => {
    await repository.putCard(makeCard());
    await repository.appendReviewLog(makeLog());
    await repository.deleteCard('card-1');

    expect(await repository.listReviewLogs('card-1')).toEqual([]);
  });
});

describe('profile and export data', () => {
  it('keeps exactly one active profile', async () => {
    await profiles.putProfile(makeProfile({ id: 'profile-1', active: true }));
    await profiles.putProfile(makeProfile({ id: 'profile-2', targetLang: 'de', active: false }));

    await profiles.setActiveProfile('profile-2');

    const all = await profiles.listProfiles();
    expect(all.filter((profile) => profile.active).map((profile) => profile.id)).toEqual([
      'profile-2',
    ]);
    expect((await profiles.getActiveProfile())?.id).toBe('profile-2');
  });

  it('cascades profile deletion to cards and logs', async () => {
    await profiles.putProfile(makeProfile({ id: 'profile-1' }));
    await repository.putCard(makeCard({ languageProfileId: 'profile-1' }));
    await repository.appendReviewLog(makeLog());

    await profiles.deleteProfile('profile-1');

    expect(await profiles.getProfile('profile-1')).toBeNull();
    expect(await repository.listCards('profile-1')).toEqual([]);
    expect(await repository.listReviewLogs('card-1')).toEqual([]);
  });

  it('round-trips a full export blob', async () => {
    await profiles.putProfile(makeProfile());
    await repository.putCard(makeCard());
    await repository.appendReviewLog(makeLog());

    const blob = await repository.getAllBlobs();
    expect(blob.format).toBe('wordhord-export');
    expect(blob.cards).toHaveLength(1);

    await repository.deleteCard('card-1');
    expect(await repository.getCard('card-1')).toBeNull();

    await repository.replaceAllFromBlob(blob);
    expect((await repository.getCard('card-1'))?.lemma).toBe('bank');
    expect(await repository.listReviewLogs('card-1')).toHaveLength(1);
    expect(await profiles.listProfiles()).toHaveLength(1);
  });
});
