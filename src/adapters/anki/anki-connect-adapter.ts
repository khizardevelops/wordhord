import {
  ANKI_MODEL_FIELDS,
  ANKI_MODEL_NAME,
  type AnkiCardInfo,
  type AnkiConnectionStatus,
  type AnkiNoteInfo,
  type NewAnkiNote,
} from '../../core/domain/AnkiNote';
import type { AnkiGatewayPort } from '../../core/ports/AnkiGatewayPort';

export const ANKI_CONNECT_ENDPOINT = 'http://127.0.0.1:8765';
const ANKI_API_VERSION = 6;
const REQUEST_TIMEOUT_MS = 8_000;

export class AnkiHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'AnkiHttpError';
  }
}

export class AnkiApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AnkiApiError';
  }
}

interface AnkiEnvelope<T> {
  result: T;
  error: string | null;
}

interface AnkiNotePayload {
  deckName: string;
  modelName: string;
  fields: Record<string, string>;
  options: { allowDuplicate: boolean };
  tags: string[];
}

function escapeQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function noteToPayload(note: NewAnkiNote): AnkiNotePayload {
  return {
    deckName: note.deck,
    modelName: ANKI_MODEL_NAME,
    fields: {
      Front: note.front,
      Back: note.back,
      ContextSentence: note.contextSentence,
      SourceURL: note.sourceUrl,
      PartOfSpeech: note.pos,
    },
    options: { allowDuplicate: false },
    tags: ['wordhord'],
  };
}

/**
 * Thin AnkiConnect client. Only the background worker may call this; AnkiConnect is the
 * one fixed host permission in the manifest.
 */
export class AnkiConnectAdapter implements AnkiGatewayPort {
  constructor(
    private readonly endpoint: string = ANKI_CONNECT_ENDPOINT,
    private readonly fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
  ) {}

  async ping(): Promise<AnkiConnectionStatus> {
    try {
      await this.invoke<number>('version', {});
      return 'ok';
    } catch (cause) {
      if (cause instanceof AnkiHttpError && cause.status === 403) {
        return 'cors';
      }
      if (cause instanceof TypeError) {
        // A network-level failure means either "Anki is closed" or "Anki is up but its
        // CORS allow-list rejects us". An opaque probe distinguishes the two.
        return (await this.isReachableWithoutCors()) ? 'cors' : 'down';
      }
      return 'unknown';
    }
  }

  async findNotes(deck: string, frontExact: string): Promise<number[]> {
    const query = `deck:"${escapeQueryValue(deck)}" Front:"${escapeQueryValue(frontExact)}"`;
    const ids = await this.invoke<number[]>('findNotes', { query });
    return Array.isArray(ids) ? ids : [];
  }

  async findNotesInDeck(deck: string): Promise<number[]> {
    const query = `deck:"${escapeQueryValue(deck)}"`;
    const ids = await this.invoke<number[]>('findNotes', { query });
    return Array.isArray(ids) ? ids : [];
  }

  async canAddNotes(deck: string, fronts: string[]): Promise<boolean[]> {
    const notes = fronts.map((front) =>
      noteToPayload({
        deck,
        front,
        back: '',
        contextSentence: '',
        sourceUrl: '',
        pos: 'other',
      }),
    );
    const envelope = await this.invokeEnvelope<boolean[]>('canAddNotes', { notes });
    if (envelope.error !== null || !Array.isArray(envelope.result)) {
      return fronts.map(() => false);
    }
    return envelope.result.map((value) => value === true);
  }

  async addNotes(notes: NewAnkiNote[]): Promise<Array<number | null>> {
    const envelope = await this.invokeEnvelope<Array<number | null>>('addNotes', {
      notes: notes.map(noteToPayload),
    });
    if (envelope.error !== null || !Array.isArray(envelope.result)) {
      return notes.map(() => null);
    }
    return envelope.result.map((id) => (typeof id === 'number' ? id : null));
  }

  async notesInfo(ids: number[]): Promise<AnkiNoteInfo[]> {
    const raw = await this.invoke<
      Array<{
        noteId: number;
        fields: Record<string, { value: string }>;
        cards?: number[];
        tags?: string[];
      }>
    >('notesInfo', { notes: ids });

    return (Array.isArray(raw) ? raw : []).map((note) => ({
      noteId: note.noteId,
      front: note.fields.Front?.value ?? '',
      back: note.fields.Back?.value ?? '',
      contextSentence: note.fields.ContextSentence?.value ?? '',
      sourceUrl: note.fields.SourceURL?.value ?? '',
      partOfSpeech: note.fields.PartOfSpeech?.value ?? '',
      cards: Array.isArray(note.cards) ? note.cards : [],
      tags: Array.isArray(note.tags) ? note.tags : [],
    }));
  }

  async cardsInfo(ids: number[]): Promise<AnkiCardInfo[]> {
    const raw = await this.invoke<
      Array<{
        cardId: number;
        note: number;
        deckName: string;
        queue: number;
        type: number;
        due: number;
        interval: number;
        reps: number;
        lapses: number;
        mod: number;
      }>
    >('cardsInfo', { cards: ids });

    return (Array.isArray(raw) ? raw : []).map((card) => ({
      cardId: card.cardId,
      noteId: card.note,
      deckName: card.deckName,
      queue: card.queue,
      type: card.type,
      due: card.due,
      interval: card.interval,
      reps: card.reps,
      lapses: card.lapses,
      mod: card.mod,
    }));
  }

  async updateNoteFields(noteId: number, fields: Record<string, string>): Promise<void> {
    await this.invoke('updateNoteFields', { note: { id: noteId, fields } });
  }

  async addNoteTags(noteIds: number[], tags: string[]): Promise<void> {
    await this.invoke('addTags', { notes: noteIds, tags: tags.join(' ') });
  }

  async setSpecificValueOfCard(
    cardId: number,
    keys: string[],
    newValues: string[],
  ): Promise<void> {
    await this.invoke('setSpecificValueOfCard', {
      card: cardId,
      keys,
      newValues,
    });
  }

  async deckNames(): Promise<string[]> {
    const names = await this.invoke<string[]>('deckNames', {});
    return Array.isArray(names) ? names : [];
  }

  async hasNoteModel(): Promise<boolean> {
    const names = await this.invoke<string[]>('modelNames', {});
    return Array.isArray(names) && names.includes(ANKI_MODEL_NAME);
  }

  async createNoteModel(): Promise<void> {
    await this.invoke('createModel', {
      modelName: ANKI_MODEL_NAME,
      inOrderFields: [...ANKI_MODEL_FIELDS],
      css: '.card { font-family: system-ui, sans-serif; font-size: 20px; text-align: left; }',
      isCloze: false,
    });
  }

  private async isReachableWithoutCors(): Promise<boolean> {
    try {
      await this.fetchImpl(this.endpoint, { method: 'POST', mode: 'no-cors', body: '' });
      return true;
    } catch {
      return false;
    }
  }

  private async invoke<T>(action: string, params: unknown): Promise<T> {
    const envelope = await this.invokeEnvelope<T>(action, params);
    if (envelope.error !== null) {
      throw new AnkiApiError(envelope.error);
    }
    return envelope.result;
  }

  private async invokeEnvelope<T>(
    action: string,
    params: unknown,
  ): Promise<AnkiEnvelope<T>> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await this.fetchImpl(this.endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, version: ANKI_API_VERSION, params }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new AnkiHttpError(response.status, `AnkiConnect responded ${response.status}`);
      }

      return (await response.json()) as AnkiEnvelope<T>;
    } finally {
      clearTimeout(timeout);
    }
  }
}
