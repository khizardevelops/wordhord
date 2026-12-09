import type { ExportBlob, ImportMode, ImportSummary } from '../../../core/domain/ExportBlob';
import { EXPORT_FORMAT } from '../../../core/domain/ExportBlob';
import type { ExtensionSettings } from '../../../core/domain/settings';
import type { LanguageProfile } from '../../../core/domain/LanguageProfile';
import type { Pos, VocabCard } from '../../../core/domain/VocabCard';
import { isPos } from '../../../core/domain/VocabCard';
import { newFsrsData } from '../../../core/domain/cardState';
import { canonicalLemma } from '../../../core/domain/identity';

export const DASHBOARD_EXPORT_FORMAT = 'wordhord-dashboard-export';
export const DASHBOARD_EXPORT_VERSION = 1;

/** Settings as written to an export file: keys are removed, never masked in place. */
export type RedactedSettings = Omit<ExtensionSettings, 'byok'> & {
  redacted: true;
  byok: {
    translation:
      | (Omit<NonNullable<ExtensionSettings['byok']['translation']>, 'apiKey'> & {
          apiKey: '';
        })
      | null;
    tts: (Omit<NonNullable<ExtensionSettings['byok']['tts']>, 'apiKey'> & { apiKey: '' }) | null;
  };
};

export interface DashboardExportFile {
  format: typeof DASHBOARD_EXPORT_FORMAT;
  version: typeof DASHBOARD_EXPORT_VERSION;
  exportedAt: string;
  profiles: LanguageProfile[];
  cards: VocabCard[];
  reviewLogs: ExportBlob['reviewLogs'];
  settings: RedactedSettings;
  /** Human-readable note stored in the file itself. */
  readme: string;
}

function redactProvider(
  provider: NonNullable<ExtensionSettings['byok']['translation']> | null,
): RedactedSettings['byok']['translation'] {
  if (!provider) {
    return null;
  }
  return { ...provider, apiKey: '' };
}

export function redactSettings(settings: ExtensionSettings): RedactedSettings {
  return {
    ...settings,
    byok: {
      translation: redactProvider(settings.byok.translation),
      tts: redactProvider(settings.byok.tts),
    },
    redacted: true,
  };
}

export function buildExportFile(
  blob: ExportBlob,
  settings: ExtensionSettings,
  now: Date = new Date(),
): DashboardExportFile {
  return {
    ...blob,
    format: DASHBOARD_EXPORT_FORMAT,
    version: DASHBOARD_EXPORT_VERSION,
    exportedAt: now.toISOString(),
    settings: redactSettings(settings),
    readme:
      'Wordhord export. Settings are included with every apiKey removed and settings.redacted = true; API keys never leave this device in a file.',
  };
}

export type ParseResult = { ok: true; file: DashboardExportFile } | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Schema validation with the first offending path in the error, like the spec asks. */
export function parseExportFile(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not valid JSON (line 1)' };
  }
  if (!isRecord(raw)) {
    return { ok: false, error: 'Root: expected an object' };
  }

  const format = raw.format;
  if (format !== DASHBOARD_EXPORT_FORMAT && format !== EXPORT_FORMAT) {
    return { ok: false, error: 'format: not a Wordhord export' };
  }
  const version = raw.version;
  if (typeof version !== 'number') {
    return { ok: false, error: 'version: missing' };
  }
  if (version > DASHBOARD_EXPORT_VERSION) {
    return {
      ok: false,
      error: `version: ${version} is newer than this build supports (${DASHBOARD_EXPORT_VERSION})`,
    };
  }
  if (!Array.isArray(raw.profiles)) {
    return { ok: false, error: 'profiles: expected an array' };
  }
  if (!Array.isArray(raw.cards)) {
    return { ok: false, error: 'cards: expected an array' };
  }
  if (!Array.isArray(raw.reviewLogs)) {
    return { ok: false, error: 'reviewLogs: expected an array' };
  }

  for (const [index, card] of raw.cards.entries()) {
    const path = `cards[${index}]`;
    if (!isRecord(card)) {
      return { ok: false, error: `${path}: expected an object` };
    }
    if (typeof card.id !== 'string' || card.id === '') {
      return { ok: false, error: `${path}.id: missing` };
    }
    if (typeof card.lemma !== 'string' || card.lemma === '') {
      return { ok: false, error: `${path}.lemma: missing` };
    }
    if (!isPos(card.pos)) {
      return { ok: false, error: `${path}.pos: unknown part of speech` };
    }
    if (!isRecord(card.fsrs) || typeof card.fsrs.due !== 'string') {
      return { ok: false, error: `${path}.fsrs: missing scheduling data` };
    }
    if (!Array.isArray(card.translations)) {
      return { ok: false, error: `${path}.translations: expected an array` };
    }
  }

  const settings = isRecord(raw.settings) ? raw.settings : null;
  if (raw.format === DASHBOARD_EXPORT_FORMAT && settings === null) {
    return { ok: false, error: 'settings: missing' };
  }

  const file: DashboardExportFile = {
    format: DASHBOARD_EXPORT_FORMAT,
    version: DASHBOARD_EXPORT_VERSION,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : new Date().toISOString(),
    profiles: raw.profiles as LanguageProfile[],
    cards: raw.cards as VocabCard[],
    reviewLogs: raw.reviewLogs as ExportBlob['reviewLogs'],
    readme: typeof raw.readme === 'string' ? raw.readme : '',
    settings: redactSettings(
      settings && isRecord(settings)
        ? nestSettings(settings as unknown as ExtensionSettings)
        : emptySettings(),
    ),
  };
  return { ok: true, file };
}

function emptySettings(): ExtensionSettings {
  return {
    activeProfileId: null,
    siteToggles: {},
    highlight: { savedColor: '', dueColor: '', enabled: true },
    byok: { translation: null, tts: null },
    builtinTranslatorEnabled: true,
    builtinTtsEnabled: true,
    ttsVoiceUri: null,
    selectionModifierKey: 'Alt',
    lexicon: { preferOffline: true },
  };
}

/** A file's settings are redacted (no keys), so restore them keyless. */
function nestSettings(settings: ExtensionSettings): ExtensionSettings {
  return {
    ...emptySettings(),
    ...settings,
    byok: {
      translation: settings.byok?.translation ? { ...settings.byok.translation, apiKey: '' } : null,
      tts: settings.byok?.tts ? { ...settings.byok.tts, apiKey: '' } : null,
    },
  };
}

export interface ImportDiff {
  added: number;
  updated: number;
  conflicts: number;
  /** Why the import is blocked for the chosen mode, if it is. */
  mode: ImportMode;
}

/**
 * Dry-run counts for the confirmation dialog. `merge` replaces rows whose imported copy
 * is newer, `skip` keeps every existing id, `overwrite` replaces the whole dataset.
 */
export function diffImport(
  file: Pick<DashboardExportFile, 'cards'>,
  currentCards: readonly VocabCard[],
  mode: ImportMode,
): ImportDiff {
  if (mode === 'overwrite') {
    return { added: file.cards.length, updated: 0, conflicts: 0, mode };
  }

  const cardsById = new Map(currentCards.map((card) => [card.id, card]));
  let added = 0;
  let updated = 0;
  let conflicts = 0;

  for (const card of file.cards) {
    const existing = cardsById.get(card.id);
    if (!existing) {
      added += 1;
    } else if (mode === 'skip') {
      conflicts += 1;
    } else if (existing.updatedAt > card.updatedAt) {
      conflicts += 1;
    } else {
      updated += 1;
    }
  }

  return { added, updated, conflicts, mode };
}

export function describeDiff(diff: ImportDiff): string {
  if (diff.mode === 'overwrite') {
    return `Replaces everything: ${diff.added} cards imported.`;
  }
  return `${diff.added} new, ${diff.updated} updated, ${diff.conflicts} kept local.`;
}

export interface CsvImportResult {
  cards: VocabCard[];
  errors: string[];
}

/**
 * CSV import is create-only and keyed by lemma+pos inside one profile. The first unknown
 * part of speech fails that row, not the file.
 */
export function csvRowsToCards(
  rows: readonly string[][],
  profileId: string,
  now: Date,
  makeId: () => string,
): CsvImportResult {
  const [header = [], ...body] = rows;
  const columns = new Map(header.map((name, index) => [name.trim().toLowerCase(), index]));
  for (const required of ['lemma', 'pos']) {
    if (!columns.has(required)) {
      return { cards: [], errors: [`Header: missing "${required}" column`] };
    }
  }

  const cards: VocabCard[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();

  body.forEach((row, index) => {
    const line = index + 2;
    const lemmaValue = row[columns.get('lemma') ?? -1]?.trim() ?? '';
    const posValue = row[columns.get('pos') ?? -1]?.trim() ?? '';
    if (lemmaValue === '') {
      errors.push(`Line ${line}: lemma is empty`);
      return;
    }
    if (!isPos(posValue)) {
      errors.push(`Line ${line}: unknown part of speech "${posValue}"`);
      return;
    }
    const lemma = canonicalLemma(lemmaValue);
    const identity = `${lemma}\u0000${posValue}`;
    if (seen.has(identity)) {
      errors.push(`Line ${line}: duplicate of an earlier row`);
      return;
    }
    seen.add(identity);

    const translations = (row[columns.get('translations') ?? -1] ?? '')
      .split('|')
      .map((value) => value.trim())
      .filter(Boolean);
    const sentence = row[columns.get('sentence') ?? -1]?.trim() ?? '';
    const sourceUrl = row[columns.get('sourceurl') ?? -1]?.trim() ?? '';
    const createdAt = now.toISOString();

    cards.push({
      id: makeId(),
      languageProfileId: profileId,
      lemma,
      pos: posValue as Pos,
      surfaceForms: [lemmaValue.trim()],
      translations: translations.length > 0 ? translations : [lemmaValue.trim()],
      context: { sentence, sourceUrl, sourceTitle: '', capturedAt: createdAt },
      state: 'New',
      fsrs: newFsrsData(now),
      ankiNoteId: null,
      origin: 'import',
      createdAt,
      updatedAt: createdAt,
    });
  });

  return { cards, errors };
}

/** Counts used after a successful import, mirroring the background summary. */
export function summaryText(summary: ImportSummary): string {
  return `${summary.cards} cards, ${summary.profiles} profiles (${summary.updated} updated, ${summary.skipped} kept local)`;
}
