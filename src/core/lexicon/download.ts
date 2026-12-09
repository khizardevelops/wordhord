import {
  manifestUrl,
  packUrl,
  parsePackManifest,
  PackManifestError,
  type PackManifest,
  type PackManifestEntry,
} from './manifest';
import { PACK_LICENSE, PACK_SCHEMA } from './pack';
import type { InstalledPack, LexiconPackStore } from './pack-store';

export type PackErrorCode =
  | 'network'
  | 'http'
  | 'integrity'
  | 'schema'
  | 'quota'
  | 'cancelled'
  | 'storage'
  | 'manifest'
  | 'file';

export class PackError extends Error {
  constructor(
    public readonly code: PackErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'PackError';
  }
}

export interface PackDownloadProgress {
  loaded: number;
  total: number;
  fraction: number | null;
}

export interface FetchManifestOptions {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

export interface PackDownloadOptions {
  entry: PackManifestEntry;
  baseUrl: string;
  store: LexiconPackStore;
  onProgress?: (progress: PackDownloadProgress) => void;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export interface InstallPackBytesOptions {
  bytes: Uint8Array;
  store: LexiconPackStore;
  expectedPair?: string;
  now?: () => number;
}

export interface InspectedPack {
  schema: number;
  pair: string;
  built?: string;
  license?: string;
  lemmaCount: number;
  headwordCount?: number;
}

/** Pack files are small today; refuse anything that could exhaust the options page. */
export const MAX_PACK_BYTES = 64 * 1024 * 1024;

const GZIP_MAGIC = [0x1f, 0x8b] as const;

export async function fetchPackManifest(
  baseUrl: string,
  options: FetchManifestOptions = {},
): Promise<PackManifest> {
  const fetchImpl = options.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl(manifestUrl(baseUrl), {
      cache: 'no-store',
      signal: options.signal,
    });
  } catch (cause) {
    if (isAbort(cause)) {
      throw new PackError('cancelled', 'The catalogue check was cancelled.', { cause });
    }
    throw new PackError('network', 'Could not reach the pack catalogue.', { cause });
  }
  if (!response.ok) {
    throw new PackError('http', `The pack catalogue returned HTTP ${response.status}.`);
  }

  let raw: unknown;
  try {
    raw = await response.json();
  } catch (cause) {
    throw new PackError('manifest', 'The pack catalogue is not valid JSON.', { cause });
  }

  try {
    return parsePackManifest(raw);
  } catch (cause) {
    if (cause instanceof PackManifestError) {
      throw new PackError('manifest', cause.message, { cause });
    }
    throw new PackError('manifest', 'The pack catalogue is not valid.', { cause });
  }
}

export async function downloadPack(options: PackDownloadOptions): Promise<InstalledPack> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;
  const total = options.entry.bytes;
  const report = (loaded: number) => {
    options.onProgress?.({
      loaded,
      total,
      fraction: total > 0 ? Math.min(1, loaded / total) : null,
    });
  };

  report(0);
  let response: Response;
  try {
    response = await fetchImpl(packUrl(options.baseUrl, options.entry), {
      cache: 'no-store',
      redirect: 'follow',
      signal: options.signal,
    });
  } catch (cause) {
    if (isAbort(cause)) {
      throw new PackError('cancelled', 'Download cancelled.', { cause });
    }
    throw new PackError('network', 'Could not reach the pack download.', { cause });
  }
  if (!response.ok) {
    throw new PackError('http', `Pack download returned HTTP ${response.status}.`);
  }

  let bytes: Uint8Array;
  try {
    bytes = await readBody(response, total, report, options.signal);
  } catch (cause) {
    if (cause instanceof PackError) {
      throw cause;
    }
    if (isAbort(cause) || options.signal?.aborted) {
      throw new PackError('cancelled', 'Download cancelled.', { cause });
    }
    throw new PackError('network', 'The pack download was interrupted.', { cause });
  }

  if (bytes.byteLength !== total) {
    throw new PackError(
      'integrity',
      `The pack is ${describeBytes(bytes.byteLength)}, but the catalogue says ${describeBytes(total)}.`,
    );
  }

  const digest = await sha256Hex(bytes);
  if (digest !== options.entry.sha256.toLowerCase()) {
    throw new PackError(
      'integrity',
      'The downloaded pack failed its SHA-256 check. It was not installed.',
    );
  }

  const inspected = await inspectPack(bytes);
  if (inspected.schema !== options.entry.schema) {
    throw new PackError(
      'schema',
      `The pack uses schema ${inspected.schema}, but the catalogue says ${options.entry.schema}.`,
    );
  }
  if (inspected.pair !== options.entry.pair) {
    throw new PackError(
      'schema',
      `The pack is for ${inspected.pair}, but the catalogue says ${options.entry.pair}.`,
    );
  }

  const installed: InstalledPack = {
    pair: options.entry.pair,
    version: options.entry.version,
    schema: options.entry.schema,
    bytes: bytes.byteLength,
    sha256: digest,
    lemmaCount: options.entry.lemmaCount,
    ...(options.entry.headwordCount === undefined
      ? {}
      : { headwordCount: options.entry.headwordCount }),
    built: options.entry.built,
    license: options.entry.license,
    installedAt: now(),
  };
  await putInstalled(options.store, installed, bytes);
  report(bytes.byteLength);
  return installed;
}

export async function installPackFromBytes(
  options: InstallPackBytesOptions,
): Promise<InstalledPack> {
  if (options.bytes.byteLength > MAX_PACK_BYTES) {
    throw new PackError(
      'file',
      `That file is ${describeBytes(options.bytes.byteLength)}; the limit is ${describeBytes(MAX_PACK_BYTES)}.`,
    );
  }
  const inspected = await inspectPack(options.bytes);
  if (options.expectedPair !== undefined && inspected.pair !== options.expectedPair) {
    throw new PackError('file', `This pack is for ${inspected.pair}, not ${options.expectedPair}.`);
  }

  const now = options.now ?? Date.now;
  const installedAt = now();
  const built = inspected.built ?? new Date(installedAt).toISOString().slice(0, 10);
  const installed: InstalledPack = {
    pair: inspected.pair,
    version: built,
    schema: inspected.schema,
    bytes: options.bytes.byteLength,
    sha256: await sha256Hex(options.bytes),
    lemmaCount: inspected.lemmaCount,
    ...(inspected.headwordCount === undefined ? {} : { headwordCount: inspected.headwordCount }),
    built,
    license: inspected.license ?? PACK_LICENSE,
    installedAt,
  };
  await putInstalled(options.store, installed, options.bytes);
  return installed;
}

export async function inspectPack(bytes: Uint8Array): Promise<InspectedPack> {
  if (
    bytes.byteLength < GZIP_MAGIC.length ||
    bytes[0] !== GZIP_MAGIC[0] ||
    bytes[1] !== GZIP_MAGIC[1]
  ) {
    throw new PackError('schema', 'This file is not a gzip dictionary pack.');
  }

  let text: string;
  try {
    const stream = new Blob([new Uint8Array(bytes)])
      .stream()
      .pipeThrough(new DecompressionStream('gzip'));
    text = await new Response(stream).text();
  } catch (cause) {
    throw new PackError('schema', 'The gzip dictionary pack could not be decompressed.', {
      cause,
    });
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (cause) {
    throw new PackError('schema', 'The dictionary pack is not valid JSON.', { cause });
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new PackError('schema', 'The dictionary pack is not an object.');
  }

  const pack = raw as {
    schema?: unknown;
    pair?: unknown;
    built?: unknown;
    license?: unknown;
    counts?: { lemmas?: unknown; headwords?: unknown };
    lemmas?: unknown;
  };
  if (pack.schema !== PACK_SCHEMA) {
    throw new PackError(
      'schema',
      `This pack uses schema ${String(pack.schema)}, but this build reads schema ${PACK_SCHEMA}.`,
    );
  }
  if (typeof pack.pair !== 'string' || pack.pair.trim().length === 0) {
    throw new PackError('schema', 'The dictionary pack has no language pair.');
  }
  if (typeof pack.lemmas !== 'object' || pack.lemmas === null || Array.isArray(pack.lemmas)) {
    throw new PackError('schema', 'The dictionary pack has no lemma table.');
  }

  const lemmaCount =
    typeof pack.counts?.lemmas === 'number' && Number.isInteger(pack.counts.lemmas)
      ? pack.counts.lemmas
      : Object.keys(pack.lemmas).length;
  const headwordCount =
    typeof pack.counts?.headwords === 'number' && Number.isInteger(pack.counts.headwords)
      ? pack.counts.headwords
      : undefined;

  return {
    schema: PACK_SCHEMA,
    pair: pack.pair,
    ...(typeof pack.built === 'string' ? { built: pack.built } : {}),
    ...(typeof pack.license === 'string' ? { license: pack.license } : {}),
    lemmaCount,
    ...(headwordCount === undefined ? {} : { headwordCount }),
  };
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function readBody(
  response: Response,
  total: number,
  report: (loaded: number) => void,
  signal: AbortSignal | undefined,
): Promise<Uint8Array> {
  if (!response.body) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    report(bytes.byteLength);
    return bytes;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    if (signal?.aborted) {
      await reader.cancel().catch(() => undefined);
      throw new PackError('cancelled', 'Download cancelled.');
    }
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    loaded += value.byteLength;
    if (loaded > total) {
      await reader.cancel().catch(() => undefined);
      throw new PackError(
        'integrity',
        `The download is larger than the catalogue says (${describeBytes(loaded)} > ${describeBytes(total)}).`,
      );
    }
    chunks.push(value);
    report(loaded);
  }
  return concatChunks(chunks, loaded);
}

function concatChunks(chunks: Uint8Array[], length: number): Uint8Array {
  const out = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function putInstalled(
  store: LexiconPackStore,
  pack: InstalledPack,
  bytes: Uint8Array,
): Promise<void> {
  try {
    await store.put(pack, bytes);
  } catch (cause) {
    if (isQuotaError(cause)) {
      throw new PackError('quota', await quotaMessage(), { cause });
    }
    throw new PackError('storage', 'The pack could not be saved to local storage.', { cause });
  }
}

async function quotaMessage(): Promise<string> {
  const free = await freeSpace();
  return free === null
    ? 'There is not enough browser storage for this pack. Remove some data and try again.'
    : `There is not enough browser storage for this pack (${describeBytes(free)} free).`;
}

async function freeSpace(): Promise<number | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
      return null;
    }
    const estimate = await navigator.storage.estimate();
    if (estimate.quota === undefined || estimate.usage === undefined) {
      return null;
    }
    return Math.max(0, estimate.quota - estimate.usage);
  } catch {
    return null;
  }
}

function isAbort(cause: unknown): boolean {
  return (
    (typeof DOMException !== 'undefined' &&
      cause instanceof DOMException &&
      cause.name === 'AbortError') ||
    (typeof cause === 'object' &&
      cause !== null &&
      (cause as { name?: unknown }).name === 'AbortError')
  );
}

function isQuotaError(cause: unknown): boolean {
  const name =
    typeof cause === 'object' && cause !== null ? (cause as { name?: unknown }).name : undefined;
  return name === 'QuotaExceededError';
}

function describeBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return 'an unknown size';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
