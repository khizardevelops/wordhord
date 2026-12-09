import { PACK_SCHEMA } from './pack';

/**
 * The pack catalogue published beside the release assets. It is deliberately small: the
 * options page fetches it to learn which packs exist and how to verify each one. The pack
 * itself is only fetched on an explicit install.
 */
export interface PackManifest {
  schema: number;
  packs: PackManifestEntry[];
}

export interface PackManifestEntry {
  pair: string;
  version: string;
  file: string;
  bytes: number;
  sha256: string;
  schema: number;
  lemmaCount: number;
  headwordCount?: number;
  built: string;
  license: string;
  /** Optional absolute URL, for mirrors. Defaults to `baseUrl/file`. */
  url?: string;
}

export const MANIFEST_SCHEMA = 1;

export class PackManifestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PackManifestError';
  }
}

const PAIR_PATTERN = /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)+$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/i;
const FILE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function expectRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new PackManifestError(`${label} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function expectString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new PackManifestError(`${label} must be a non-empty string.`);
  }
  return value;
}

function expectInteger(value: unknown, label: string, minimum: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < minimum) {
    throw new PackManifestError(`${label} must be an integer ≥ ${minimum}.`);
  }
  return value;
}

function parseEntry(raw: unknown, index: number): PackManifestEntry {
  const label = `packs[${index}]`;
  const entry = expectRecord(raw, label);

  const pair = expectString(entry.pair, `${label}.pair`);
  if (!PAIR_PATTERN.test(pair)) {
    throw new PackManifestError(`${label}.pair must look like es-en.`);
  }

  const file = expectString(entry.file, `${label}.file`);
  if (!FILE_PATTERN.test(file) || file.includes('..')) {
    throw new PackManifestError(`${label}.file must be a plain file name.`);
  }

  const sha256 = expectString(entry.sha256, `${label}.sha256`).toLowerCase();
  if (!SHA256_PATTERN.test(sha256)) {
    throw new PackManifestError(`${label}.sha256 must be 64 hex characters.`);
  }

  const schema = expectInteger(entry.schema, `${label}.schema`, 1);
  if (schema !== PACK_SCHEMA) {
    throw new PackManifestError(
      `${label}.schema is ${schema}, but this Wordhord build reads schema ${PACK_SCHEMA}.`,
    );
  }

  const url = entry.url === undefined ? undefined : expectString(entry.url, `${label}.url`);
  if (url !== undefined && !/^https?:\/\//i.test(url)) {
    throw new PackManifestError(`${label}.url must be an absolute http(s) URL.`);
  }

  return {
    pair,
    version: expectString(entry.version, `${label}.version`),
    file,
    bytes: expectInteger(entry.bytes, `${label}.bytes`, 1),
    sha256,
    schema,
    lemmaCount: expectInteger(entry.lemmaCount, `${label}.lemmaCount`, 0),
    headwordCount:
      entry.headwordCount === undefined
        ? undefined
        : expectInteger(entry.headwordCount, `${label}.headwordCount`, 0),
    built: expectString(entry.built, `${label}.built`),
    license: expectString(entry.license, `${label}.license`),
    ...(url === undefined ? {} : { url }),
  };
}

export function parsePackManifest(raw: unknown): PackManifest {
  const manifest = expectRecord(raw, 'manifest');
  const schema = expectInteger(manifest.schema, 'manifest.schema', 1);
  if (schema !== MANIFEST_SCHEMA) {
    throw new PackManifestError(
      `manifest.schema is ${schema}, but this Wordhord build reads ${MANIFEST_SCHEMA}.`,
    );
  }
  if (!Array.isArray(manifest.packs)) {
    throw new PackManifestError('manifest.packs must be an array.');
  }
  const packs = manifest.packs.map((entry, index) => parseEntry(entry, index));
  const seen = new Set<string>();
  for (const entry of packs) {
    if (seen.has(entry.pair)) {
      throw new PackManifestError(`manifest lists ${entry.pair} more than once.`);
    }
    seen.add(entry.pair);
  }
  return { schema, packs };
}

function baseUrlWithSlash(baseUrl: string): string {
  return baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
}

export function manifestUrl(baseUrl: string): string {
  return new URL('manifest.json', baseUrlWithSlash(baseUrl)).toString();
}

export function packUrl(baseUrl: string, entry: PackManifestEntry): string {
  return entry.url ?? new URL(entry.file, baseUrlWithSlash(baseUrl)).toString();
}

export function findPack(manifest: PackManifest, pair: string): PackManifestEntry | undefined {
  return manifest.packs.find((entry) => entry.pair === pair);
}
