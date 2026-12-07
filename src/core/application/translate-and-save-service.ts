import { newFsrsData } from '../domain/cardState';
import { canonicalLemma, withSurfaceForm } from '../domain/identity';
import { isPos, type VocabCard } from '../domain/VocabCard';
import { TranslatorError, type TranslatorPort } from '../ports/TranslatorPort';
import type { AnkiPushPort } from '../ports/AnkiPushPort';
import type { ProfileRepositoryPort } from '../ports/ProfileRepositoryPort';
import type { VocabRepositoryPort } from '../ports/VocabRepositoryPort';
import { uuidv7 } from '../../shared/ids';
import {
  appError,
  err,
  ok,
  toAppError,
  type AppError,
  type Result,
} from '../../shared/result';
import type {
  SaveCardRequest,
  SaveCardResponse,
  TranslateSelectionResponse,
} from '../../shared/protocol';

const EXTERNAL_TRANSLATE_BASE = 'https://translate.google.com/';

/** Translation is opt-in networking: nothing is sent until the user asks for it. */
export class TranslateService {
  constructor(
    private readonly translator: TranslatorPort,
    private readonly profiles: ProfileRepositoryPort,
  ) {}

  async execute(request: {
    text: string;
    sentence: string;
    sourceUrl: string;
    sourceTitle: string;
  }): Promise<Result<TranslateSelectionResponse, AppError>> {
    const text = request.text.trim();
    if (text.length === 0) {
      return err(appError('invalid-input', 'Select some text to translate'));
    }

    const profile = await this.profiles.getActiveProfile();
    if (!profile) {
      return err(appError('invalid-input', 'Add a language profile in Settings first'));
    }

    const externalUrl = buildExternalTranslateUrl(text, profile.targetLang, profile.nativeLang);

    try {
      const senses = await this.translator.translate(text, profile.targetLang, profile.nativeLang);
      if (senses.length === 0) {
        return ok({
          senses: [],
          providerName: this.translator.name,
          externalUrl,
          error: appError('translation-parse', 'The translator returned no usable senses'),
        });
      }
      return ok({ senses, providerName: this.translator.name, externalUrl });
    } catch (cause) {
      const error =
        cause instanceof TranslatorError
          ? appError(cause.code, cause.message)
          : toAppError(cause, 'translation-network');
      return ok({ senses: [], providerName: this.translator.name, externalUrl, error });
    }
  }
}

export function buildExternalTranslateUrl(
  text: string,
  sourceLang: string,
  targetLang: string,
): string {
  const params = new URLSearchParams({
    sl: sourceLang,
    tl: targetLang,
    text,
    op: 'translate',
  });
  return `${EXTERNAL_TRANSLATE_BASE}?${params.toString()}`;
}

export interface SaveCardDeps {
  cards: VocabRepositoryPort;
  profiles: ProfileRepositoryPort;
  anki: AnkiPushPort;
  now?: () => Date;
}

export class SaveCardService {
  private readonly now: () => Date;

  constructor(private readonly deps: SaveCardDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  async execute(request: SaveCardRequest): Promise<Result<SaveCardResponse, AppError>> {
    const lemma = canonicalLemma(request.lemma ?? '');
    if (lemma.length === 0) {
      return err(appError('invalid-input', 'Pick a word or phrase to save'));
    }
    if (!isPos(request.pos)) {
      return err(appError('invalid-input', 'Choose a part of speech'));
    }
    const translations = (request.translations ?? [])
      .filter((value): value is string => typeof value === 'string')
      .map((value) => value.trim())
      .filter((value) => value.length > 0);
    if (translations.length === 0) {
      return err(appError('invalid-input', 'Select at least one translation'));
    }

    const profile = await this.deps.profiles.getActiveProfile();
    if (!profile) {
      return err(appError('invalid-input', 'Add a language profile in Settings first'));
    }

    const now = this.now();
    const nowIso = now.toISOString();
    const existing = await this.deps.cards.findCardByIdentity(profile.id, lemma, request.pos);

    const card: VocabCard = existing
      ? {
          ...existing,
          // Re-saving a known word keeps the user's chosen translations but remembers the
          // new surface form so future pages highlight it too.
          surfaceForms: withSurfaceForm(existing.surfaceForms, request.lemma),
          updatedAt: nowIso,
        }
      : {
          id: uuidv7(now),
          languageProfileId: profile.id,
          lemma,
          pos: request.pos,
          surfaceForms: withSurfaceForm([], request.lemma),
          translations,
          ...(request.senseNote ? { senseNote: request.senseNote } : {}),
          context: {
            sentence: request.sentence ?? '',
            sourceUrl: request.sourceUrl ?? '',
            sourceTitle: request.sourceTitle ?? '',
            capturedAt: nowIso,
          },
          state: 'New',
          fsrs: newFsrsData(now),
          ankiNoteId: null,
          origin: 'web',
          ankiPushFailedAt: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

    if (existing && !sameStringList(existing.translations, translations)) {
      // A brand-new sense for an existing word still refreshes the translation list.
      card.translations = translations;
    }

    await this.deps.cards.putCard(card);

    const anki = await this.deps.anki.pushCard(card);

    return ok({ cardId: card.id, anki, duplicate: existing !== null });
  }
}

function sameStringList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}
