export const PACK_SCHEMA = 1;
export const PACK_LICENSE = 'CC BY-SA 4.0';
export const PACK_ATTRIBUTION =
  'Dictionary data derived from Wiktionary, CC BY-SA 4.0. Modified: reduced to lemma→gloss, re-encoded as gzip JSON.';

export interface LexiconExample {
  es: string;
  en?: string;
}

export interface LexiconSense {
  pos: string;
  glosses: string[];
  examples?: LexiconExample[];
}

export interface PackSource {
  name: string;
  url: string;
  bytes?: number;
  sha256?: string;
  retrieved?: string;
}

export interface PackCounts {
  headwords: number;
  lemmas: number;
  senses: number;
  glosses: number;
}

export interface PackMetadata {
  schema: number;
  pair: string;
  built: string;
  source: string;
  license: string;
  attribution: string;
  sources: PackSource[];
}

export interface LexiconPack extends PackMetadata {
  counts: PackCounts;
  lemmas: Record<string, LexiconSense[]>;
}

export interface SourceTranslation {
  word?: string;
  lang_code?: string;
  code?: string;
  sense_index?: string;
}

export interface SourceExample {
  text?: string;
  translation?: string;
  english?: string;
}

export interface SourceSense {
  glosses?: string[];
  examples?: SourceExample[];
}

export interface SourceEntry {
  word?: string;
  pos?: string;
  lang_code?: string;
  translations?: SourceTranslation[];
  senses?: SourceSense[];
}

export interface PackBuilder {
  lemmas: Map<string, LexiconSense[]>;
  headwords: Set<string>;
}

const EXAMPLE_LIMIT = 2;
const EXAMPLE_MAX_CHARS = 300;
const SENSE_RANGE_LIMIT = 20;

export function createPackBuilder(): PackBuilder {
  return { lemmas: new Map(), headwords: new Set() };
}

export function normalizeLemma(word: string): string {
  return word.trim().normalize('NFC').toLowerCase();
}

function translationLanguage(translation: SourceTranslation): string | undefined {
  return translation.lang_code ?? translation.code;
}

function parseSenseIndexes(raw: string | undefined): number[] {
  if (!raw) return [];
  const indexes: number[] = [];
  const add = (value: number) => {
    if (Number.isInteger(value) && value > 0 && !indexes.includes(value)) indexes.push(value);
  };
  for (const part of raw.split(',')) {
    const range = part.trim().match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (range) {
      const start = Number(range[1]);
      const end = Math.min(Number(range[2]), start + SENSE_RANGE_LIMIT - 1);
      for (let index = start; index <= end; index += 1) add(index);
      continue;
    }
    for (const match of part.matchAll(/\d+/g)) add(Number(match[0]));
  }
  return indexes;
}

function normalizeText(raw: string | undefined): string | undefined {
  const text = raw?.replace(/\s+/g, ' ').trim();
  return text ? text : undefined;
}

function uniqueGlosses(words: string[]): string[] {
  const glosses: string[] = [];
  const seen = new Set<string>();
  for (const raw of words) {
    const word = normalizeText(raw);
    if (!word) continue;
    const key = word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    glosses.push(word);
  }
  return glosses;
}

function examplesFor(senses: SourceSense[] | undefined, indexes: number[]): LexiconExample[] {
  const examples: LexiconExample[] = [];
  const seen = new Set<string>();
  for (const index of indexes) {
    for (const example of senses?.[index - 1]?.examples ?? []) {
      const text = normalizeText(example.text);
      if (!text) continue;
      const es =
        text.length > EXAMPLE_MAX_CHARS ? `${text.slice(0, EXAMPLE_MAX_CHARS - 1)}…` : text;
      const en = normalizeText(example.translation ?? example.english);
      const key = `${es}\u0000${en ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      examples.push(en ? { es, en } : { es });
      if (examples.length >= EXAMPLE_LIMIT) return examples;
    }
  }
  return examples;
}

function sameGlosses(left: string[], right: string[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((gloss, index) => gloss === right[index]);
}

function addSense(target: LexiconSense[], sense: LexiconSense): void {
  const existing = target.find(
    (candidate) => candidate.pos === sense.pos && sameGlosses(candidate.glosses, sense.glosses),
  );
  if (!existing) {
    target.push(sense);
    return;
  }
  if (!sense.examples?.length) return;
  const examples = [...(existing.examples ?? [])];
  const seen = new Set(examples.map((example) => example.es));
  for (const example of sense.examples) {
    if (seen.has(example.es)) continue;
    seen.add(example.es);
    examples.push(example);
    if (examples.length >= EXAMPLE_LIMIT) break;
  }
  existing.examples = examples;
}

export function addSourceEntry(
  builder: PackBuilder,
  entry: SourceEntry,
  targetLanguage = 'en',
): boolean {
  const word = normalizeText(entry.word);
  const pos = normalizeText(entry.pos);
  if (!word || !pos) return false;

  const groups = new Map<number, string[]>();
  const general: string[] = [];
  for (const translation of entry.translations ?? []) {
    if (translationLanguage(translation) !== targetLanguage) continue;
    const translated = normalizeText(translation.word);
    if (!translated) continue;
    const indexes = parseSenseIndexes(translation.sense_index);
    if (indexes.length === 0) {
      general.push(translated);
      continue;
    }
    for (const index of indexes) {
      const group = groups.get(index) ?? [];
      group.push(translated);
      groups.set(index, group);
    }
  }

  const senses: LexiconSense[] = [];
  for (const index of [...groups.keys()].sort((left, right) => left - right)) {
    const glosses = uniqueGlosses(groups.get(index) ?? []);
    if (!glosses.length) continue;
    const examples = examplesFor(entry.senses, [index]);
    addSense(senses, examples.length ? { pos, glosses, examples } : { pos, glosses });
  }

  const generalGlosses = uniqueGlosses(general);
  if (generalGlosses.length) addSense(senses, { pos, glosses: generalGlosses });
  if (!senses.length) return false;

  const key = normalizeLemma(word);
  const target = builder.lemmas.get(key) ?? [];
  for (const sense of senses) addSense(target, sense);
  builder.lemmas.set(key, target);
  builder.headwords.add(word.normalize('NFC'));
  return true;
}

export function finalizePack(
  builder: PackBuilder,
  metadata: Omit<PackMetadata, 'schema'>,
): LexiconPack {
  const lemmas: Record<string, LexiconSense[]> = {};
  let senses = 0;
  let glosses = 0;
  for (const key of [...builder.lemmas.keys()].sort()) {
    const entries = builder.lemmas.get(key) ?? [];
    if (!entries.length) continue;
    lemmas[key] = entries;
    senses += entries.length;
    for (const entry of entries) glosses += entry.glosses.length;
  }
  return {
    schema: PACK_SCHEMA,
    ...metadata,
    counts: {
      headwords: builder.headwords.size,
      lemmas: Object.keys(lemmas).length,
      senses,
      glosses,
    },
    lemmas,
  };
}

export function serializePack(pack: LexiconPack): string {
  return `${JSON.stringify(pack, null, 2)}\n`;
}
