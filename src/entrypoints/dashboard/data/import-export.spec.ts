import { describe, expect, it } from 'vitest';
import { makeCard, makeLog, makeProfile } from '../../../test/factories';
import { DEFAULT_SETTINGS, type ExtensionSettings } from '../../../core/domain/settings';
import { parseCsv, toCsv } from '../collection/collection-logic';
import {
  buildExportFile,
  csvRowsToCards,
  describeDiff,
  diffImport,
  parseExportFile,
  redactSettings,
} from './import-export';

const NOW = new Date('2026-05-06T12:00:00.000Z');
const SETTINGS: ExtensionSettings = {
  ...DEFAULT_SETTINGS,
  byok: {
    translation: {
      kind: 'openai-compatible',
      label: 'DeepSeek',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-super-secret-key',
      model: 'deepseek-chat',
    },
    tts: {
      kind: 'openai-compatible',
      label: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'sk-another-secret',
      model: 'gpt-4o-mini-tts',
    },
  },
};

function exportFile() {
  return buildExportFile(
    {
      format: 'wordhord-export',
      version: 1,
      exportedAt: NOW.toISOString(),
      profiles: [makeProfile()],
      cards: [makeCard()],
      reviewLogs: [makeLog()],
    },
    SETTINGS,
    NOW,
  );
}

describe('redaction', () => {
  it('strips every api key and marks the settings as redacted', () => {
    const redacted = redactSettings(SETTINGS);
    const serialized = JSON.stringify(redacted);
    expect(serialized).not.toContain('sk-super-secret-key');
    expect(serialized).not.toContain('sk-another-secret');
    expect(redacted.redacted).toBe(true);
    expect(redacted.byok.translation?.baseUrl).toBe('https://api.deepseek.com/v1');
  });

  it('keeps keys out of a full export file', () => {
    const serialized = JSON.stringify(exportFile());
    expect(serialized).not.toContain('sk-super-secret-key');
    expect(serialized).toContain('"redacted":true');
  });
});

describe('parseExportFile', () => {
  it('round-trips a dashboard export', () => {
    const result = parseExportFile(JSON.stringify(exportFile()));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.file.cards).toHaveLength(1);
      expect(result.file.settings.redacted).toBe(true);
    }
  });

  it('accepts a phase-1 export without settings', () => {
    const legacy = {
      format: 'wordhord-export',
      version: 1,
      exportedAt: NOW.toISOString(),
      profiles: [],
      cards: [],
      reviewLogs: [],
    };
    const result = parseExportFile(JSON.stringify(legacy));
    expect(result.ok).toBe(true);
  });

  it('rejects corrupt JSON with a path-style error', () => {
    expect(parseExportFile('{oops')).toEqual({
      ok: false,
      error: 'This file is not valid JSON (line 1)',
    });
  });

  it('rejects a newer version and unknown cards', () => {
    const newer = { ...exportFile(), version: 9 };
    expect(parseExportFile(JSON.stringify(newer))).toMatchObject({ ok: false });
    if (parseExportFile(JSON.stringify(newer)).ok === false) {
      expect(parseExportFile(JSON.stringify(newer))).toHaveProperty(
        'error',
        'version: 9 is newer than this build supports (1)',
      );
    }

    const badCard = exportFile();
    badCard.cards[0] = { ...badCard.cards[0]!, pos: 'gerund' as never };
    expect(parseExportFile(JSON.stringify(badCard))).toEqual({
      ok: false,
      error: 'cards[0].pos: unknown part of speech',
    });
  });
});

describe('diffImport', () => {
  const file = exportFile();
  const localCard = makeCard({ id: 'card-bank-noun', updatedAt: '2026-05-01T00:00:00.000Z' });

  it('fills in absent cards for every mode', () => {
    expect(diffImport(file, [], 'merge')).toMatchObject({ added: 1, updated: 0 });
    expect(diffImport(file, [], 'skip')).toMatchObject({ added: 1, updated: 0 });
  });

  it('lets a newer imported copy win in merge mode', () => {
    const olderImport = { ...file, cards: [{ ...file.cards[0]!, updatedAt: '2026-04-01T00:00:00.000Z' }] };
    expect(diffImport(olderImport, [localCard], 'merge')).toMatchObject({
      updated: 0,
      conflicts: 1,
    });
    expect(diffImport(file, [localCard], 'merge')).toMatchObject({
      updated: 1,
      conflicts: 0,
    });
  });

  it('keeps every local row in skip mode and replaces everything in overwrite mode', () => {
    expect(diffImport(file, [localCard], 'skip')).toMatchObject({
      conflicts: 1,
      updated: 0,
    });
    expect(diffImport(file, [localCard], 'overwrite')).toMatchObject({
      added: 1,
      conflicts: 0,
    });
    expect(describeDiff(diffImport(file, [localCard], 'overwrite'))).toContain(
      'Replaces everything',
    );
  });
});

describe('CSV import', () => {
  it('creates cards from lemma+pos and reports bad rows', () => {
    const rows = [
      ['lemma', 'pos', 'translations', 'sentence', 'sourceUrl'],
      ['Bancos', 'noun', 'bank | bench', 'El banco.', 'https://example.com'],
      ['correr', 'gerund', 'to run', '', ''],
      ['', 'verb', 'x', '', ''],
      ['bancos', 'noun', 'dup', '', ''],
    ];

    const result = csvRowsToCards(rows, 'profile-es', NOW, (() => {
      let next = 0;
      return () => `id-${next++}`;
    })());

    expect(result.cards).toHaveLength(1);
    expect(result.cards[0]).toMatchObject({
      lemma: 'bancos',
      pos: 'noun',
      translations: ['bank', 'bench'],
      languageProfileId: 'profile-es',
    });
    expect(result.errors).toEqual([
      'Line 3: unknown part of speech "gerund"',
      'Line 4: lemma is empty',
      'Line 5: duplicate of an earlier row',
    ]);
  });

  it('round-trips an exported collection through the parser', () => {
    const csv = toCsv([
      makeCard({
        lemma: 'ser, estar',
        translations: ['to be, exist'],
        context: { ...makeCard().context, sentence: 'A "quote"\nnext' },
      }),
    ]);

    const result = csvRowsToCards(parseCsv(csv), 'profile-es', NOW, () => 'id-1');
    expect(result.errors).toEqual([]);
    expect(result.cards[0]).toMatchObject({
      lemma: 'ser, estar',
      translations: ['to be, exist'],
      context: { sentence: 'A "quote"\nnext' },
    });
  });

  it('fails clearly when the header is missing lemma', () => {
    expect(csvRowsToCards([['word', 'pos']], 'p', NOW, () => 'x')).toEqual({
      cards: [],
      errors: ['Header: missing "lemma" column'],
    });
  });
});
