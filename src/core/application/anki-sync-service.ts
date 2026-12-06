import { ankiFront } from '../domain/identity';
import { ANKI_MODEL_NAME, type AnkiConnectionStatus } from '../domain/AnkiNote';
import type { VocabCard } from '../domain/VocabCard';
import type { AnkiGatewayPort } from '../ports/AnkiGatewayPort';
import type { ProfileRepositoryPort } from '../ports/ProfileRepositoryPort';
import type { VocabRepositoryPort } from '../ports/VocabRepositoryPort';
import type { AnkiPushResult } from '../../shared/protocol';

export interface AnkiStatusSummary {
  status: AnkiConnectionStatus;
  detail?: string;
  noteModelPresent: boolean;
}

/**
 * One-way push to AnkiConnect (context § 9 of the phase prompt).
 *
 * The card is always saved locally first; this service only decides what happened to
 * the Anki mirror. Failures mark `ankiPushFailedAt` so `retryPending` can push later.
 */
export class AnkiSyncService {
  constructor(
    private readonly cards: VocabRepositoryPort,
    private readonly profiles: ProfileRepositoryPort,
    private readonly anki: AnkiGatewayPort,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async pushCard(card: VocabCard): Promise<AnkiPushResult> {
    if (card.ankiNoteId !== null) {
      return 'deduped';
    }

    const deck = await this.deckFor(card.languageProfileId);
    if (!deck) {
      return 'disabled';
    }

    const status = await this.anki.ping();
    if (status !== 'ok') {
      await this.markPushFailed(card);
      return 'queued-failed';
    }

    try {
      const front = ankiFront(card.lemma, card.pos);
      const existing = await this.anki.findNotes(deck, front);
      if (existing.length > 0) {
        await this.storeNoteId(card, existing[0] as number);
        return 'deduped';
      }

      const noteId = await this.addNote(card, deck, front);
      if (noteId === null) {
        await this.markPushFailed(card);
        return 'queued-failed';
      }
      await this.storeNoteId(card, noteId);
      return 'pushed';
    } catch {
      await this.markPushFailed(card);
      return 'queued-failed';
    }
  }

  async status(): Promise<AnkiStatusSummary> {
    const status = await this.anki.ping();
    if (status !== 'ok') {
      return { status, noteModelPresent: false };
    }
    try {
      return { status, noteModelPresent: await this.anki.hasNoteModel() };
    } catch {
      return { status, noteModelPresent: false };
    }
  }

  /** Retries every push-failed card for a profile after a successful ping. */
  async retryPending(languageProfileId: string): Promise<{ retried: number; pushed: number }> {
    const status = await this.anki.ping();
    if (status !== 'ok') {
      return { retried: 0, pushed: 0 };
    }

    const cards = await this.cards.listCards(languageProfileId);
    const pending = cards.filter(
      (card) => card.ankiNoteId === null && typeof card.ankiPushFailedAt === 'string',
    );

    let pushed = 0;
    for (const card of pending) {
      const result = await this.pushCard(card);
      if (result === 'pushed' || result === 'deduped') {
        pushed += 1;
      }
    }
    return { retried: pending.length, pushed };
  }

  async createNoteModel(): Promise<void> {
    await this.anki.createNoteModel();
  }

  get modelName(): string {
    return ANKI_MODEL_NAME;
  }

  private async addNote(card: VocabCard, deck: string, front: string): Promise<number | null> {
    const canAdd = await this.anki.canAddNotes(deck, [front]);
    if (canAdd[0] === false) {
      // Either the note type is missing or its fields do not match; both are surfaced as
      // a failed push so the options page can offer the createModel fix.
      return null;
    }

    const results = await this.anki.addNotes([
      {
        deck,
        front,
        back: card.translations.join('; '),
        contextSentence: card.context.sentence,
        sourceUrl: card.context.sourceUrl,
        pos: card.pos,
      },
    ]);
    const noteId = results[0];
    return typeof noteId === 'number' ? noteId : null;
  }

  private async deckFor(languageProfileId: string): Promise<string | null> {
    const profile = await this.profiles.getProfile(languageProfileId);
    const deck = profile?.ankiDeck.trim();
    return deck && deck.length > 0 ? deck : null;
  }

  private async storeNoteId(card: VocabCard, noteId: number): Promise<void> {
    await this.cards.putCard({
      ...card,
      ankiNoteId: noteId,
      ankiPushFailedAt: null,
      updatedAt: this.now().toISOString(),
    });
  }

  private async markPushFailed(card: VocabCard): Promise<void> {
    await this.cards.putCard({
      ...card,
      ankiPushFailedAt: this.now().toISOString(),
      updatedAt: card.updatedAt,
    });
  }
}
