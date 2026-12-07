import {
  ankiCardToFsrs,
  mapAnkiCardState,
  parseAnkiBack,
  parseAnkiFront,
  resolveSyncConflict,
  serializeAnkiFront,
  type AnkiSyncSummary,
} from '../../core/domain/anki-sync';
import type { AnkiCardInfo, NewAnkiNote } from '../../core/domain/AnkiNote';
import type { LanguageProfile } from '../../core/domain/LanguageProfile';
import { syncConfigFor } from '../../core/domain/LanguageProfile';
import type { ReviewLog } from '../../core/domain/ReviewGrade';
import type { VocabCard } from '../../core/domain/VocabCard';
import type { AnkiGatewayPort } from '../../core/ports/AnkiGatewayPort';
import type { AnkiSyncPort } from '../../core/ports/AnkiSyncPort';
import type { VocabRepositoryPort } from '../../core/ports/VocabRepositoryPort';
import { uuidv7 } from '../../shared/ids';

const DAY_MS = 86_400_000;

export class AnkiSyncError extends Error {
  constructor(
    readonly code: 'anki-down' | 'anki-cors' | 'anki-unknown',
    message: string,
  ) {
    super(message);
    this.name = 'AnkiSyncError';
  }
}

export interface AnkiSyncEngineDeps {
  cards: VocabRepositoryPort;
  anki: AnkiGatewayPort;
}

function latestReview(logs: readonly ReviewLog[]): string | null {
  let latest: string | null = null;
  for (const log of logs) {
    if (latest === null || log.reviewedAt > latest) {
      latest = log.reviewedAt;
    }
  }
  return latest;
}

function isoFromAnkiMod(mod: number): string | null {
  return mod > 0 ? new Date(mod * 1000).toISOString() : null;
}

function asNote(card: VocabCard, deck: string, front: string): NewAnkiNote {
  return {
    deck,
    front,
    back: card.translations.join('; '),
    contextSentence: card.context.sentence,
    sourceUrl: card.context.sourceUrl,
    pos: card.pos,
  };
}

/**
 * Full two-way sync (Phase 3 Part A1). Pull first, then push, so a newer Anki state is
 * never overwritten by a stale local copy. New notes saved in Wordhord are pushed;
 * Wordhord reviews update note fields, never Anki's scheduler, unless the profile
 * explicitly opts into `adoptSchedule`.
 */
export class AnkiSyncEngine implements AnkiSyncPort {
  constructor(private readonly deps: AnkiSyncEngineDeps) {}

  async syncProfile(profile: LanguageProfile, now: Date): Promise<AnkiSyncSummary> {
    const config = syncConfigFor(profile);
    const deck = profile.ankiDeck.trim();
    if (deck.length === 0) {
      throw new AnkiSyncError('anki-unknown', 'This profile has no Anki deck name');
    }

    const status = await this.deps.anki.ping();
    if (status !== 'ok') {
      throw new AnkiSyncError(
        status === 'down' ? 'anki-down' : status === 'cors' ? 'anki-cors' : 'anki-unknown',
        status === 'down'
          ? 'Anki is not running'
          : status === 'cors'
            ? 'Anki is blocking the extension (CORS)'
            : 'AnkiConnect did not respond normally',
      );
    }

    const summary: AnkiSyncSummary = {
      pulled: 0,
      pushed: 0,
      updated: 0,
      conflicts: 0,
      orphans: 0,
      finishedAt: now.toISOString(),
    };

    const noteIds = await this.deps.anki.findNotesInDeck(deck);
    const noteIdSet = new Set(noteIds);
    const notes = noteIds.length > 0 ? await this.deps.anki.notesInfo(noteIds) : [];
    const cardIds = notes.flatMap((note) => note.cards);
    const cardInfos = cardIds.length > 0 ? await this.deps.anki.cardsInfo(cardIds) : [];

    // A note may own several cards; the first card is the scheduling representative.
    const scheduleByNote = new Map<number, AnkiCardInfo>();
    for (const card of cardInfos) {
      const current = scheduleByNote.get(card.noteId);
      if (!current || card.cardId < current.cardId) {
        scheduleByNote.set(card.noteId, card);
      }
    }
    const noteById = new Map(notes.map((note) => [note.noteId, note]));

    const logsByCard = new Map<string, ReviewLog[]>();
    for (const log of await this.deps.cards.listAllReviewLogs(profile.id)) {
      const list = logsByCard.get(log.cardId) ?? [];
      list.push(log);
      logsByCard.set(log.cardId, list);
    }

    const localCards = await this.deps.cards.listCards(profile.id);
    const localById = new Map(localCards.map((card) => [card.id, card]));
    const seenNoteIds = new Set<number>();
    const notesToTag = new Set<number>();
    const orphans = new Set<string>();

    if (config.pull) {
      for (const note of notes) {
        const schedule = scheduleByNote.get(note.noteId);
        if (!schedule) {
          continue;
        }
        seenNoteIds.add(note.noteId);

        const parsed = parseAnkiFront(note.front);
        if (parsed.lemma.length === 0) {
          continue;
        }

        const local = await this.deps.cards.findCardByIdentity(
          profile.id,
          parsed.lemma,
          parsed.pos,
        );
        const ankiReviewedAt = isoFromAnkiMod(schedule.mod);
        const ankiUpdatedAt = ankiReviewedAt ?? now.toISOString();

        if (!local) {
          const mappedState = mapAnkiCardState(schedule);
          const card: VocabCard = {
            id: uuidv7(now),
            languageProfileId: profile.id,
            lemma: parsed.lemma,
            pos: parsed.pos,
            surfaceForms: [parsed.lemma],
            translations:
              parseAnkiBack(note.back).length > 0 ? parseAnkiBack(note.back) : [parsed.lemma],
            context: {
              sentence: note.contextSentence,
              sourceUrl: note.sourceUrl,
              sourceTitle: '',
              capturedAt: now.toISOString(),
            },
            state: mappedState ?? 'New',
            fsrs: ankiCardToFsrs(schedule, now),
            ankiNoteId: note.noteId,
            origin: 'anki',
            ankiSyncStatus: 'synced',
            ankiPushFailedAt: null,
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
          };
          await this.deps.cards.putCard(card);
          localById.set(card.id, card);
          notesToTag.add(note.noteId);
          summary.pulled += 1;
          continue;
        }

        const decision = resolveSyncConflict({
          localReviewedAt: latestReview(logsByCard.get(local.id) ?? []) ?? local.fsrs.lastReview,
          ankiReviewedAt,
          localUpdatedAt: local.updatedAt,
          ankiUpdatedAt,
        });
        const mappedState = mapAnkiCardState(schedule);

        const updated: VocabCard = { ...local };
        let changed = false;

        if (decision.fsrs === 'anki' && mappedState !== null) {
          updated.state = mappedState;
          updated.fsrs = ankiCardToFsrs(schedule, now);
          changed = true;
          summary.pulled += 1;
        }

        if (decision.content === 'anki') {
          const translations = parseAnkiBack(note.back);
          if (translations.length > 0 && !sameList(translations, updated.translations)) {
            updated.translations = translations;
            changed = true;
          }
          if (
            note.contextSentence !== updated.context.sentence ||
            note.sourceUrl !== updated.context.sourceUrl
          ) {
            updated.context = {
              ...updated.context,
              sentence: note.contextSentence,
              sourceUrl: note.sourceUrl,
            };
            changed = true;
          }
        }

        if (updated.ankiNoteId !== note.noteId) {
          updated.ankiNoteId = note.noteId;
          changed = true;
        }
        const syncStatus = decision.conflict ? 'conflict-resolved' : 'synced';
        if (updated.ankiSyncStatus !== syncStatus) {
          updated.ankiSyncStatus = syncStatus;
          changed = true;
        }
        if (updated.ankiPushFailedAt) {
          updated.ankiPushFailedAt = null;
          changed = true;
        }

        if (changed) {
          updated.updatedAt = now.toISOString();
          await this.deps.cards.putCard(updated);
          localById.set(updated.id, updated);
        }
        if (decision.conflict) {
          summary.conflicts += 1;
        }
      }

      for (const card of localCards) {
        if (card.ankiNoteId === null) {
          continue;
        }
        if (seenNoteIds.has(card.ankiNoteId) || noteIdSet.has(card.ankiNoteId)) {
          continue;
        }
        const orphan: VocabCard = {
          ...card,
          ankiNoteId: null,
          ankiSyncStatus: 'pending-push',
          updatedAt: now.toISOString(),
        };
        await this.deps.cards.putCard(orphan);
        localById.set(orphan.id, orphan);
        orphans.add(orphan.id);
        summary.orphans += 1;
      }
    }

    // Push new local cards. Orphans are deliberately excluded: they were just cleared
    // because their note disappeared, so re-creating them in the same pass would undo
    // the orphan handling.
    for (const card of [...localById.values()]) {
      if (card.ankiNoteId !== null || orphans.has(card.id)) {
        continue;
      }
      const result = await this.pushCard(card, deck, now);
      if (result === 'pushed' || result === 'deduped') {
        summary.pushed += 1;
        const refreshed = await this.deps.cards.getCard(card.id);
        if (refreshed) {
          localById.set(card.id, refreshed);
        }
      }
    }

    if (config.pushGrades) {
      for (const card of localById.values()) {
        if (card.ankiNoteId === null) {
          continue;
        }
        const note = noteById.get(card.ankiNoteId);
        const schedule = scheduleByNote.get(card.ankiNoteId);
        if (!note || !schedule) {
          continue;
        }

        const ankiUpdatedAt = isoFromAnkiMod(schedule.mod) ?? now.toISOString();
        if (card.updatedAt > ankiUpdatedAt) {
          const fields = {
            Back: card.translations.join('; '),
            ContextSentence: card.context.sentence,
            SourceURL: card.context.sourceUrl,
          };
          if (
            fields.Back !== note.back ||
            fields.ContextSentence !== note.contextSentence ||
            fields.SourceURL !== note.sourceUrl
          ) {
            await this.deps.anki.updateNoteFields(card.ankiNoteId, fields);
            summary.updated += 1;
          }
        }

        if (config.adoptSchedule) {
          const localReviewedAt =
            latestReview(logsByCard.get(card.id) ?? []) ?? card.fsrs.lastReview;
          const ankiReviewedAt = isoFromAnkiMod(schedule.mod);
          if (localReviewedAt !== null && (ankiReviewedAt === null || localReviewedAt > ankiReviewedAt)) {
            const dueDays = Math.max(
              0,
              Math.round((Date.parse(card.fsrs.due) - now.getTime()) / DAY_MS),
            );
            await this.deps.anki.setSpecificValueOfCard(
              schedule.cardId,
              ['due', 'ivl'],
              [String(dueDays), String(Math.max(0, card.fsrs.scheduledDays))],
            );
          }
        }
      }
    }

    if (notesToTag.size > 0) {
      await this.deps.anki.addNoteTags([...notesToTag], ['wordhord']);
    }

    return summary;
  }

  private async pushCard(
    card: VocabCard,
    deck: string,
    now: Date,
  ): Promise<'pushed' | 'deduped' | 'queued-failed'> {
    const front = serializeAnkiFront(card.lemma, card.pos);
    const existing = await this.deps.anki.findNotes(deck, front);
    if (existing.length > 0) {
      const noteId = existing[0];
      if (noteId !== undefined) {
        await this.deps.cards.putCard({
          ...card,
          ankiNoteId: noteId,
          ankiSyncStatus: 'synced',
          ankiPushFailedAt: null,
          updatedAt: now.toISOString(),
        });
      }
      return 'deduped';
    }

    const canAdd = await this.deps.anki.canAddNotes(deck, [front]);
    if (canAdd[0] === false) {
      await this.deps.cards.putCard({
        ...card,
        ankiPushFailedAt: now.toISOString(),
        ankiSyncStatus: 'pending-push',
      });
      return 'queued-failed';
    }

    const noteIds = await this.deps.anki.addNotes([asNote(card, deck, front)]);
    const noteId = noteIds[0];
    if (typeof noteId !== 'number') {
      await this.deps.cards.putCard({
        ...card,
        ankiPushFailedAt: now.toISOString(),
        ankiSyncStatus: 'pending-push',
      });
      return 'queued-failed';
    }

    await this.deps.cards.putCard({
      ...card,
      ankiNoteId: noteId,
      ankiSyncStatus: 'synced',
      ankiPushFailedAt: null,
      updatedAt: now.toISOString(),
    });
    return 'pushed';
  }
}

function sameList(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}
