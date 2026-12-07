import JSZip from 'jszip';
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import wasmBinary from 'sql.js/dist/sql-wasm.wasm?url';
import type { LanguageProfile } from '../../core/domain/LanguageProfile';
import type { VocabCard } from '../../core/domain/VocabCard';
import { ANKI_MODEL_FIELDS, ANKI_MODEL_NAME } from '../../core/domain/AnkiNote';
import { serializeAnkiFront } from '../../core/domain/anki-sync';
import { APKG_SCHEMA_SQL, insertCollectionRow } from './apkg-schema';
import { buildNotetype } from './apkg-notetype';
import { encodeDueTimestamp, fieldChecksum } from './apkg-format';

export interface ApkgExportInput {
  profile: LanguageProfile;
  cards: readonly VocabCard[];
  exportedAt: Date;
}

export interface ApkgExportResult {
  bytes: Uint8Array;
  /** Cards written into the package. */
  cards: number;
  /** Cards left out because they have no translations to put on the back. */
  skipped: number;
  deck: string;
}

export const APKG_MEDIA_ENTRY = 'media' as const;
export const APKG_COLLECTION_ENTRY = 'collection.anki2' as const;

// Stable ids: a package exported twice must describe the same note type and deck, or
// Anki creates duplicates on the second import instead of updating the first.
const NOTETYPE_ID = 1_601_234_567_890;
const DECK_ID = 1_601_234_567_891;
const DEFAULT_DECK_CONF_ID = 1;

const FRONT_TEMPLATE = '{{Front}}';
const BACK_TEMPLATE =
  '{{FrontSide}}<hr id=answer>{{Back}}' +
  '{{#ContextSentence}}<div class=wordhord-context>{{ContextSentence}}</div>{{/ContextSentence}}' +
  '{{#SourceURL}}<div class=wordhord-source><a href="{{SourceURL}}">{{SourceURL}}</a></div>{{/SourceURL}}';

export const APKG_CSS = [
  '.card {',
  '  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;',
  '  font-size: 20px;',
  '  text-align: left;',
  '  color: #1f2933;',
  '  background: #fbfbfa;',
  '}',
  '.wordhord-context { margin-top: 12px; font-size: 15px; font-style: italic; color: #52606d; }',
  '.wordhord-source { margin-top: 6px; font-size: 12px; word-break: break-all; }',
].join('\n');

let sqlPromise: Promise<SqlJsStatic> | null = null;

function loadSql(): Promise<SqlJsStatic> {
  sqlPromise ??= initSqlJs({ locateFile: () => wasmBinary });
  return sqlPromise;
}

/**
 * Deck records keep their full `Parent::Child` name: Anki derives the hierarchy from
 * those records, so a record holding only the leaf name would land in a top-level deck.
 */
function deckDefinition(deck: string): string {
  return JSON.stringify({
    '1': {
      id: DECK_ID,
      name: deck,
      extendNew: 0,
      extendRev: 0,
      conf: DEFAULT_DECK_CONF_ID,
      newToday: [0, 0],
      revToday: [0, 0],
      lrnToday: [0, 0],
      timeToday: [0, 0],
      collapsed: false,
      browserCollapsed: false,
      desc: '',
      dyn: 0,
      usn: -1,
      mod: 0,
    },
  });
}

const DEFAULT_DECK_CONF = JSON.stringify({
  '1': {
    id: DEFAULT_DECK_CONF_ID,
    name: 'Default',
    autoplay: true,
    timer: 0,
    maxTaken: 60,
    replayq: true,
    mod: 0,
    usn: -1,
    new: {
      bury: false,
      delays: [1, 10],
      initialFactor: 2500,
      ints: [1, 4, 7],
      order: 1,
      perDay: 20,
    },
    lapse: { delays: [10], leechAction: 1, leechFails: 8, minInt: 1, mult: 0 },
    rev: {
      bury: false,
      ease4: 1.3,
      fuzz: 0.05,
      ivlFct: 1,
      maxIvl: 36500,
      minSpace: 1,
      perDay: 200,
    },
  },
});

function cardRow(input: {
  card: VocabCard;
  noteId: number;
  deckId: number;
  exportedAtSeconds: number;
}): Array<string | number> {
  const { card } = input;
  // Relearning cards map onto Anki's review queue with a young interval, which is the
  // closest legacy equivalent; learning cards keep Anki's learning queue.
  const inReviewQueue = card.fsrs.fsrsState === 2 || card.fsrs.fsrsState === 3;
  const queue = inReviewQueue ? 2 : card.fsrs.fsrsState === 1 ? 1 : 0;
  const due = inReviewQueue
    ? encodeDueTimestamp(new Date(card.fsrs.due))
    : card.fsrs.fsrsState === 1
      ? Math.max(1, Math.min(3, Math.round(card.fsrs.learningSteps)))
      : Math.max(1, input.deckId - 1);
  const interval = queue === 0 ? 0 : Math.max(1, Math.round(card.fsrs.scheduledDays));

  return [
    input.noteId,
    input.noteId,
    input.deckId,
    0,
    input.exportedAtSeconds,
    -1,
    queue,
    queue,
    due,
    interval,
    2500,
    Math.max(0, Math.round(card.fsrs.reps)),
    Math.max(0, Math.round(card.fsrs.lapses)),
    0,
    0,
    0,
    0,
    '',
  ];
}

/**
 * Builds an importable `.apkg` (collection.anki2, schema 11) for one profile. Used as the
 * offline fallback when AnkiConnect is unavailable (Phase 3 § B1). Every id is derived
 * deterministically from the card, so re-exporting updates the same notes in Anki.
 */
export async function buildApkg(input: ApkgExportInput): Promise<ApkgExportResult> {
  const exportedAtSeconds = Math.floor(input.exportedAt.getTime() / 1000);
  const cards = input.cards.filter((card) => card.translations.length > 0);
  const skipped = input.cards.length - cards.length;

  const SQL = await loadSql();
  const db: Database = new SQL.Database();
  try {
    for (const statement of APKG_SCHEMA_SQL) {
      db.run(statement);
    }

    const notetype = buildNotetype({
      id: NOTETYPE_ID,
      name: ANKI_MODEL_NAME,
      fieldNames: ANKI_MODEL_FIELDS,
      frontTemplate: FRONT_TEMPLATE,
      backTemplate: BACK_TEMPLATE,
      css: APKG_CSS,
      modifiedSeconds: exportedAtSeconds,
    });
    insertCollectionRow(db, {
      models: JSON.stringify({ [String(NOTETYPE_ID)]: notetype }),
      decks: deckDefinition(input.profile.ankiDeck),
      dconf: DEFAULT_DECK_CONF,
    });

    const noteInsert = db.prepare(
      'INSERT INTO notes (id, guid, mid, mod, usn, tags, flds, sfld, csum, flags, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, "")',
    );
    const cardInsert = db.prepare(
      'INSERT INTO cards VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    try {
      for (const [index, card] of cards.entries()) {
        const noteId = exportedAtSeconds * 1000 + index;
        const front = serializeAnkiFront(card.lemma, card.pos);
        const fields = [
          front,
          card.translations.join('; '),
          card.context.sentence,
          card.context.sourceUrl,
          card.pos,
        ];
        const updatedSeconds = Math.floor(new Date(card.updatedAt).getTime() / 1000);
        noteInsert.run([
          noteId,
          card.id,
          NOTETYPE_ID,
          Number.isFinite(updatedSeconds) ? updatedSeconds : exportedAtSeconds,
          -1,
          '',
          fields.join('\u001f'),
          front,
          await fieldChecksum(front),
        ]);
        cardInsert.run(
          cardRow({
            card,
            noteId,
            deckId: DECK_ID,
            exportedAtSeconds,
          }),
        );
      }
    } finally {
      noteInsert.free();
      cardInsert.free();
    }

    const collection = db.export();
    const zip = new JSZip();
    // Base 10 entry names plus a zero-length `media` database is what Anki writes for a
    // package without media; readers older than 2.1 expect exactly that.
    zip.file(APKG_COLLECTION_ENTRY, collection);
    zip.file(APKG_MEDIA_ENTRY, new Uint8Array(0));
    const bytes = await zip.generateAsync({ type: 'uint8array' });

    return { bytes, cards: cards.length, skipped, deck: input.profile.ankiDeck };
  } finally {
    db.close();
  }
}
