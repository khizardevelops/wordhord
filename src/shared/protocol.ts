/**
 * Typed message channel between the driving adapters (content script, popup, options)
 * and the background composition root. Every request has one response shape, and every
 * response is a `Result` so a thrown error can never cross the boundary.
 *
 * The eight messages in the phase-1 table (ScanText, ResolveHit, TranslateSelection,
 * SaveCard, ReviewCard, AnkiStatus, GetSettings, SetSettings) are the contract. The
 * remaining requests are the surface the popup/options pages physically need in this
 * phase (delete, stats, profile CRUD, export/import, BYOK probe); they are additive and
 * reported as protocol extensions in the phase report.
 */

import type { ExportBlob, ImportMode, ImportSummary } from '../core/domain/ExportBlob';
import type { CardState, Pos, VocabCard } from '../core/domain/VocabCard';
import type { ReviewLog } from '../core/domain/ReviewGrade';
import type { ReviewGrade, ReviewPreviews } from '../core/domain/ReviewGrade';
import type { Sense } from '../core/domain/Sense';
import type { ExtensionSettings, ByokProviderConfig } from '../core/domain/settings';
import type { LanguageProfile, ProfileSyncConfig } from '../core/domain/LanguageProfile';
import type { AnkiConnectionStatus } from '../core/domain/AnkiNote';
import type { AnkiSyncSummary } from '../core/domain/anki-sync';
import type { AppError, Result } from './result';

export interface ScanMatch {
  start: number;
  end: number;
  cardId: string | null;
  state: CardState | null;
  /** True when the card is due, which selects the emerald highlight palette. */
  due: boolean;
}

export interface ScanTextResponse {
  skipped: boolean;
  skipReason: 'page-too-large' | null;
  profileActive: boolean;
  profileTargetLang: string | null;
  matches: ScanMatch[];
}

export interface CardView {
  card: VocabCard;
  previews: ReviewPreviews | null;
}

export interface PhraseMatch {
  cardId: string;
  /** The saved multi-word surface form, for display in the popover. */
  lemma: string;
}

export interface TranslateSelectionResponse {
  senses: Sense[];
  providerName: string;
  error?: AppError;
  /** Shown when no provider is available at all; the popover offers this link. */
  externalUrl: string;
}

export type AnkiPushResult = 'pushed' | 'queued-failed' | 'deduped' | 'disabled';

export interface SaveCardResponse {
  cardId: string;
  anki: AnkiPushResult;
  duplicate: boolean;
}

export interface ReviewCardResponse {
  state: CardState;
  due: string;
  intervalDays: number;
}

export interface StatsResponse {
  dueCount: number;
  savedCount: number;
  profileActive: boolean;
  profileTargetLang: string | null;
}

export type ScanStatus =
  | 'scanned'
  | 'too-large'
  | 'highlights-unsupported'
  | 'disabled'
  | 'not-scanned';

export interface ScanStatusResponse {
  status: ScanStatus;
  matchCount: number;
}

export interface AnkiStatusResponse {
  status: AnkiConnectionStatus;
  detail?: string;
  noteModelPresent: boolean;
  /** Deck names, present when Anki answered `deckNames`. */
  decks?: string[];
}

export interface SaveCardRequest {
  lemma: string;
  pos: Pos;
  translations: string[];
  senseNote?: string;
  sentence: string;
  sourceUrl: string;
  sourceTitle: string;
}

export interface UpdateCardRequest {
  cardId: string;
  translations?: string[];
  pos?: Pos;
  senseNote?: string | null;
  sentence?: string;
}

export interface TtsSpeakResponse {
  provider: 'builtin' | 'byok';
  providerName: string;
  /** Base64 mp3 for BYOK audio; absent when the page must use speechSynthesis. */
  audioBase64?: string;
  mimeType?: string;
}

export interface TtsStatusResponse {
  providerName: string;
  builtinAvailable: boolean;
  byokConfigured: boolean;
}

export interface PutProfileRequest {
  id?: string;
  targetLang: string;
  nativeLang: string;
  ankiDeck?: string;
  makeActive?: boolean;
  sync?: ProfileSyncConfig;
}

/** Request/response pairs, keyed by message type. */
export interface RequestMap {
  ScanText: { request: { text: string; frameUrl: string }; response: ScanTextResponse };
  MatchPhrases: {
    request: { candidates: string[] };
    response: { match: PhraseMatch | null };
  };
  ResolveHit: { request: { cardId: string }; response: CardView };
  TranslateSelection: {
    request: { text: string; sentence: string; sourceUrl: string; sourceTitle: string };
    response: TranslateSelectionResponse;
  };
  SaveCard: { request: SaveCardRequest; response: SaveCardResponse };
  ReviewCard: { request: { cardId: string; grade: ReviewGrade }; response: ReviewCardResponse };
  DeleteCard: { request: { cardId: string }; response: { deleted: true } };
  AnkiStatus: { request: Record<string, never>; response: AnkiStatusResponse };
  SyncAnki: { request: { profileId?: string }; response: AnkiSyncSummary };
  GetSettings: { request: Record<string, never>; response: ExtensionSettings };
  SetSettings: {
    request: { patch: Partial<ExtensionSettings> };
    response: ExtensionSettings;
  };
  GetStats: { request: Record<string, never>; response: StatsResponse };
  GetProfiles: { request: Record<string, never>; response: LanguageProfile[] };
  PutProfile: { request: PutProfileRequest; response: LanguageProfile };
  DeleteProfile: { request: { id: string }; response: { deleted: true } };
  SetActiveProfile: { request: { id: string }; response: LanguageProfile };
  CreateAnkiNoteModel: { request: Record<string, never>; response: { created: true } };
  ExportData: { request: Record<string, never>; response: ExportBlob };
  ImportData: {
    request: { blob: ExportBlob; mode?: ImportMode };
    response: ImportSummary;
  };
  ListCards: { request: { profileId?: string }; response: VocabCard[] };
  UpdateCard: { request: UpdateCardRequest; response: VocabCard };
  DeleteCards: { request: { cardIds: string[] }; response: { deleted: number } };
  ListReviewLogs: { request: Record<string, never>; response: ReviewLog[] };
  EraseAllData: { request: Record<string, never>; response: { erased: true } };
  Speak: { request: { text: string; lang: string }; response: TtsSpeakResponse };
  TtsStatus: { request: Record<string, never>; response: TtsStatusResponse };
  TestByokTranslation: {
    request: { config: ByokProviderConfig };
    response: { ok: boolean; message: string };
  };
  ListProviderModels: {
    request: { config: ByokProviderConfig };
    response: { models: string[] };
  };
  ReportScanStatus: { request: { status: ScanStatus; matchCount: number }; response: { ack: true } };
  GetScanStatus: { request: { tabId: number }; response: ScanStatusResponse };
}

export type MessageType = keyof RequestMap;

export type Message = {
  [K in MessageType]: RequestMap[K]['request'] & { type: K };
}[MessageType];

export type MessageRequest<K extends MessageType> = RequestMap[K]['request'];
export type MessageResponse<K extends MessageType> = Result<RequestMap[K]['response'], AppError>;

/** Broadcast from background to every content script after settings change. */
export interface SettingsChangedBroadcast {
  type: 'SettingsChanged';
  settings: ExtensionSettings;
}

export type BroadcastMessage = SettingsChangedBroadcast;

export function isMessage(value: unknown): value is Message {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as { type?: unknown };
  return typeof candidate.type === 'string' && candidate.type in MESSAGE_TYPES;
}

/** Runtime list used for validation; kept in sync with `RequestMap` by the compiler. */
const MESSAGE_TYPES: Record<MessageType, true> = {
  ScanText: true,
  MatchPhrases: true,
  ResolveHit: true,
  TranslateSelection: true,
  SaveCard: true,
  ReviewCard: true,
  DeleteCard: true,
  AnkiStatus: true,
  SyncAnki: true,
  GetSettings: true,
  SetSettings: true,
  GetStats: true,
  GetProfiles: true,
  PutProfile: true,
  DeleteProfile: true,
  SetActiveProfile: true,
  CreateAnkiNoteModel: true,
  ExportData: true,
  ImportData: true,
  ListCards: true,
  UpdateCard: true,
  DeleteCards: true,
  ListReviewLogs: true,
  EraseAllData: true,
  Speak: true,
  TtsStatus: true,
  TestByokTranslation: true,
  ListProviderModels: true,
  ReportScanStatus: true,
  GetScanStatus: true,
};
