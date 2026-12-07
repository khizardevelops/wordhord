import { describe, expect, it } from 'vitest';
import { AnkiSyncEngine, AnkiSyncError } from './sync-engine';
import { FakeAnkiGateway, InMemoryProfileRepository, InMemoryVocabRepository } from '../../test/doubles';
import { makeCard, makeLog, makeProfile, TEST_NOW } from '../../test/factories';
import { serializeAnkiFront } from '../../core/domain/anki-sync';
import type { AnkiCardInfo, NewAnkiNote } from '../../core/domain/AnkiNote';
import type { ProfileSyncConfig } from '../../core/domain/LanguageProfile';

const DECK = 'LanguageImmersion::es';
const EARLY = '2026-05-01T10:00:00.000Z';
const LATE = '2026-05-02T10:00:00.000Z';
const EARLY_SECONDS = Math.floor(Date.parse(EARLY) / 1000);
const LATE_SECONDS = Math.floor(Date.parse(LATE) / 1000);

function profileWith(sync: Partial<ProfileSyncConfig> = {}) {
  return makeProfile({
    sync: { pull: true, pushGrades: true, adoptSchedule: false, ...sync },
  });
}

function note(overrides: Partial<NewAnkiNote> = {}): NewAnkiNote {
  return {
    deck: DECK,
    front: serializeAnkiFront('bank', 'noun'),
    back: 'banco',
    contextSentence: 'El banco está cerrado.',
    sourceUrl: 'https://example.com/article',
    pos: 'noun',
    ...overrides,
  };
}

function schedule(overrides: Partial<AnkiCardInfo> = {}): Partial<AnkiCardInfo> {
  return {
    deckName: DECK,
    queue: 2,
    type: 2,
    interval: 10,
    reps: 3,
    lapses: 1,
    mod: EARLY_SECONDS,
    ...overrides,
  };
}

function setup() {
  const cards = new InMemoryVocabRepository();
  const profiles = new InMemoryProfileRepository();
  const anki = new FakeAnkiGateway();
  const engine = new AnkiSyncEngine({ cards, anki });
  return { cards, profiles, anki, engine };
}

describe('AnkiSyncEngine', () => {
  it('pulls an unknown note into a card with origin anki and the mapped state', async () => {
    const { cards, anki, engine } = setup();
    const { noteId } = anki.seedNote(note(), schedule({ interval: 10 }));

    const summary = await engine.syncProfile(profileWith(), TEST_NOW);

    const card = await cards.findCardByIdentity('profile-es', 'bank', 'noun');
    expect(card).not.toBeNull();
    expect(card?.origin).toBe('anki');
    expect(card?.ankiNoteId).toBe(noteId);
    expect(card?.state).toBe('Known');
    expect(card?.translations).toEqual(['banco']);
    expect(summary.pulled).toBe(1);
    expect(anki.tagCalls).toEqual([{ noteIds: [noteId], tags: ['wordhord'] }]);
  });

  it('adopts newer Anki state and flags the conflict', async () => {
    const { cards, anki, engine } = setup();
    const { noteId } = anki.seedNote(
      note(),
      schedule({ interval: 30, queue: 2, mod: LATE_SECONDS }),
    );
    await cards.putCard(
      makeCard({
        ankiNoteId: noteId,
        state: 'New',
        updatedAt: EARLY,
        fsrs: {
          due: EARLY,
          stability: 0,
          difficulty: 0,
          scheduledDays: 0,
          learningSteps: 0,
          reps: 0,
          lapses: 0,
          lastReview: EARLY,
          fsrsState: 0,
        },
      }),
    );

    const summary = await engine.syncProfile(profileWith(), TEST_NOW);

    const card = await cards.getCard('card-bank-noun');
    expect(card?.state).toBe('Known');
    expect(card?.fsrs.scheduledDays).toBe(30);
    expect(card?.ankiSyncStatus).toBe('conflict-resolved');
    expect(summary.pulled).toBe(1);
    expect(summary.conflicts).toBe(1);
  });

  it('keeps newer local state and pushes the local content fields', async () => {
    const { cards, anki, engine } = setup();
    const { noteId } = anki.seedNote(
      note({ back: 'banco viejo', contextSentence: 'Contexto viejo.' }),
      schedule({ mod: EARLY_SECONDS }),
    );
    await cards.putCard(
      makeCard({
        ankiNoteId: noteId,
        translations: ['banco', 'banca'],
        updatedAt: LATE,
        context: {
          sentence: 'Contexto nuevo.',
          sourceUrl: 'https://example.com/new',
          sourceTitle: 'New',
          capturedAt: LATE,
        },
        fsrs: {
          due: LATE,
          stability: 4,
          difficulty: 5,
          scheduledDays: 4,
          learningSteps: 0,
          reps: 2,
          lapses: 0,
          lastReview: LATE,
          fsrsState: 2,
        },
      }),
    );
    cards.logs.push(
      makeLog({ id: 'log-local-newer', cardId: 'card-bank-noun', reviewedAt: LATE }),
    );

    const summary = await engine.syncProfile(profileWith(), TEST_NOW);

    const card = await cards.getCard('card-bank-noun');
    expect(card?.translations).toEqual(['banco', 'banca']);
    expect(card?.ankiSyncStatus).toBe('conflict-resolved');
    expect(summary.conflicts).toBe(1);
    expect(anki.updateCalls).toEqual([
      {
        noteId,
        fields: {
          Back: 'banco; banca',
          ContextSentence: 'Contexto nuevo.',
          SourceURL: 'https://example.com/new',
        },
      },
    ]);
  });

  it('clears an orphaned note id without recreating the note', async () => {
    const { cards, anki, engine } = setup();
    await cards.putCard(makeCard({ ankiNoteId: 999 }));

    const summary = await engine.syncProfile(profileWith(), TEST_NOW);

    const card = await cards.getCard('card-bank-noun');
    expect(card?.ankiNoteId).toBeNull();
    expect(card?.ankiSyncStatus).toBe('pending-push');
    expect(summary.orphans).toBe(1);
    expect(summary.pushed).toBe(0);
    expect(anki.records.size).toBe(0);
  });

  it('pushes a local-only card and stores its new note id', async () => {
    const { cards, anki, engine } = setup();
    await cards.putCard(makeCard());

    const summary = await engine.syncProfile(profileWith(), TEST_NOW);

    const card = await cards.getCard('card-bank-noun');
    expect(card?.ankiNoteId).not.toBeNull();
    expect(card?.ankiSyncStatus).toBe('synced');
    expect(summary.pushed).toBe(1);
    expect(anki.records.size).toBe(1);
  });

  it('reports a down Anki server as a typed error, not a crash', async () => {
    const { anki, engine } = setup();
    anki.status = 'down';

    await expect(engine.syncProfile(profileWith(), TEST_NOW)).rejects.toMatchObject({
      name: 'AnkiSyncError',
      code: 'anki-down',
    });
    await expect(engine.syncProfile(profileWith(), TEST_NOW)).rejects.toBeInstanceOf(
      AnkiSyncError,
    );
  });

  it('leaves a suspended card state untouched', async () => {
    const { cards, anki, engine } = setup();
    const due = '2026-07-01T00:00:00.000Z';
    const { noteId } = anki.seedNote(note(), schedule({ queue: -1, mod: LATE_SECONDS }));
    await cards.putCard(
      makeCard({
        ankiNoteId: noteId,
        state: 'Known',
        fsrs: {
          due,
          stability: 9,
          difficulty: 5,
          scheduledDays: 9,
          learningSteps: 0,
          reps: 5,
          lapses: 0,
          lastReview: EARLY,
          fsrsState: 2,
        },
      }),
    );

    await engine.syncProfile(profileWith(), TEST_NOW);

    const card = await cards.getCard('card-bank-noun');
    expect(card?.state).toBe('Known');
    expect(card?.fsrs.due).toBe(due);
  });

  it('only overwrites Anki scheduling when adoptSchedule is explicitly on', async () => {
    const { cards, anki, engine } = setup();
    const { noteId, cardId } = anki.seedNote(note(), schedule({ mod: EARLY_SECONDS }));
    await cards.putCard(
      makeCard({
        ankiNoteId: noteId,
        updatedAt: LATE,
        fsrs: {
          due: '2026-05-20T00:00:00.000Z',
          stability: 14,
          difficulty: 5,
          scheduledDays: 14,
          learningSteps: 0,
          reps: 3,
          lapses: 0,
          lastReview: LATE,
          fsrsState: 2,
        },
      }),
    );
    cards.logs.push(
      makeLog({ id: 'log-adopt', cardId: 'card-bank-noun', reviewedAt: LATE }),
    );

    await engine.syncProfile(profileWith({ adoptSchedule: true }), TEST_NOW);

    expect(anki.scheduleCalls).toEqual([
      { cardId, keys: ['due', 'ivl'], newValues: ['14', '14'] },
    ]);
  });
});
