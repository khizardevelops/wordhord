import { gzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import {
  downloadPack,
  fetchPackManifest,
  inspectPack,
  installPackFromBytes,
  MAX_PACK_BYTES,
  PackError,
  sha256Hex,
} from './download';
import type { PackManifestEntry } from './manifest';
import type { InstalledPack, LexiconPackStore } from './pack-store';

const BASE_URL = 'https://example.test/packs';

class MemoryPackStore implements LexiconPackStore {
  protected readonly packs = new Map<string, { pack: InstalledPack; data: Uint8Array }>();

  async list(): Promise<InstalledPack[]> {
    return [...this.packs.values()].map((value) => value.pack);
  }

  async get(pair: string): Promise<InstalledPack | null> {
    return this.packs.get(pair)?.pack ?? null;
  }

  async read(pair: string): Promise<Uint8Array | null> {
    const value = this.packs.get(pair);
    return value ? new Uint8Array(value.data) : null;
  }

  async put(pack: InstalledPack, data: Uint8Array): Promise<void> {
    this.packs.set(pack.pair, { pack, data: new Uint8Array(data) });
  }

  async remove(pair: string): Promise<void> {
    this.packs.delete(pair);
  }
}

class FailingStore extends MemoryPackStore {
  constructor(private readonly failure: unknown) {
    super();
  }

  override async put(): Promise<void> {
    throw this.failure;
  }
}

function packJson(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema: 1,
    pair: 'es-en',
    built: '2026-12-08',
    license: 'CC BY-SA 4.0',
    counts: { headwords: 2, lemmas: 1, senses: 1, glosses: 1 },
    lemmas: {
      hola: [{ pos: 'interj', glosses: ['hello'] }],
    },
    ...overrides,
  };
}

function gzipped(overrides: Record<string, unknown> = {}): Uint8Array {
  return new Uint8Array(gzipSync(Buffer.from(JSON.stringify(packJson(overrides)), 'utf8')));
}

function baseEntry(): PackManifestEntry {
  return {
    pair: 'es-en',
    version: '2026-12-08',
    file: 'es-en.json.gz',
    bytes: 1,
    sha256: '0'.repeat(64),
    schema: 1,
    lemmaCount: 1,
    headwordCount: 2,
    built: '2026-12-08',
    license: 'CC BY-SA 4.0',
  };
}

async function entryFor(
  bytes: Uint8Array,
  overrides: Partial<PackManifestEntry> = {},
): Promise<PackManifestEntry> {
  return {
    ...baseEntry(),
    bytes: bytes.byteLength,
    sha256: await sha256Hex(bytes),
    ...overrides,
  };
}

function fetchBytes(bytes: Uint8Array): typeof fetch {
  return (async () => new Response(new Uint8Array(bytes))) as typeof fetch;
}

describe('fetchPackManifest', () => {
  it('fetches and validates the catalogue', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({ schema: 1, packs: [baseEntry()] }),
    ) as unknown as typeof fetch;

    const manifest = await fetchPackManifest(BASE_URL, { fetchImpl });
    expect(manifest.packs[0]?.pair).toBe('es-en');
    expect(fetchImpl).toHaveBeenCalledWith(`${BASE_URL}/manifest.json`, expect.any(Object));
  });

  it('reports HTTP failures', async () => {
    const fetchImpl = (async () => new Response('no', { status: 404 })) as typeof fetch;
    await expect(fetchPackManifest(BASE_URL, { fetchImpl })).rejects.toMatchObject({
      code: 'http',
    });
  });

  it('reports network failures', async () => {
    const fetchImpl = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    await expect(fetchPackManifest(BASE_URL, { fetchImpl })).rejects.toMatchObject({
      code: 'network',
    });
  });

  it('reports invalid JSON', async () => {
    const fetchImpl = (async () => new Response('not json')) as typeof fetch;
    await expect(fetchPackManifest(BASE_URL, { fetchImpl })).rejects.toMatchObject({
      code: 'manifest',
    });
  });

  it('reports an invalid catalogue body', async () => {
    const fetchImpl = (async () => Response.json({ schema: 2, packs: [] })) as typeof fetch;
    await expect(fetchPackManifest(BASE_URL, { fetchImpl })).rejects.toMatchObject({
      code: 'manifest',
    });
  });

  it('reports cancellation', async () => {
    const fetchImpl = (async () => {
      throw new DOMException('Aborted', 'AbortError');
    }) as typeof fetch;
    await expect(fetchPackManifest(BASE_URL, { fetchImpl })).rejects.toMatchObject({
      code: 'cancelled',
    });
  });
});

describe('downloadPack', () => {
  it('downloads, verifies and stores a pack', async () => {
    const bytes = gzipped();
    const store = new MemoryPackStore();
    const installed = await downloadPack({
      entry: await entryFor(bytes),
      baseUrl: BASE_URL,
      store,
      fetchImpl: fetchBytes(bytes),
      now: () => 123,
    });

    expect(installed.pair).toBe('es-en');
    expect(installed.version).toBe('2026-12-08');
    expect(installed.sha256).toBe(await sha256Hex(bytes));
    expect(installed.installedAt).toBe(123);
    expect(await store.read('es-en')).toEqual(bytes);
  });

  it('reports streaming progress and ends at 100%', async () => {
    const bytes = gzipped();
    const entry = await entryFor(bytes);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, 24));
        controller.enqueue(bytes.slice(24));
        controller.close();
      },
    });
    const progress: number[] = [];
    await downloadPack({
      entry,
      baseUrl: BASE_URL,
      store: new MemoryPackStore(),
      fetchImpl: (async () => new Response(stream)) as typeof fetch,
      onProgress: (update) => progress.push(update.fraction ?? -1),
    });

    expect(progress[0]).toBe(0);
    expect(progress.at(-1)).toBe(1);
    expect(progress.length).toBeGreaterThan(2);
  });

  it('rejects a checksum mismatch without storing the pack', async () => {
    const bytes = gzipped();
    const store = new MemoryPackStore();
    await expect(
      downloadPack({
        entry: await entryFor(bytes, { sha256: 'a'.repeat(64) }),
        baseUrl: BASE_URL,
        store,
        fetchImpl: fetchBytes(bytes),
      }),
    ).rejects.toMatchObject({ code: 'integrity' });
    expect(await store.list()).toEqual([]);
  });

  it('rejects a pack for another language pair', async () => {
    const bytes = gzipped({ pair: 'en-es' });
    await expect(
      downloadPack({
        entry: await entryFor(bytes),
        baseUrl: BASE_URL,
        store: new MemoryPackStore(),
        fetchImpl: fetchBytes(bytes),
      }),
    ).rejects.toMatchObject({ code: 'schema' });
  });

  it('rejects a newer pack schema', async () => {
    const bytes = gzipped({ schema: 2 });
    await expect(
      downloadPack({
        entry: await entryFor(bytes, { schema: 2 }),
        baseUrl: BASE_URL,
        store: new MemoryPackStore(),
        fetchImpl: fetchBytes(bytes),
      }),
    ).rejects.toMatchObject({ code: 'schema' });
  });

  it('rejects a short body', async () => {
    const bytes = gzipped();
    await expect(
      downloadPack({
        entry: await entryFor(bytes, { bytes: bytes.byteLength + 10 }),
        baseUrl: BASE_URL,
        store: new MemoryPackStore(),
        fetchImpl: fetchBytes(bytes),
      }),
    ).rejects.toMatchObject({ code: 'integrity' });
  });

  it('rejects a body larger than the catalogue says', async () => {
    const bytes = gzipped();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    });
    await expect(
      downloadPack({
        entry: await entryFor(bytes, { bytes: bytes.byteLength - 1 }),
        baseUrl: BASE_URL,
        store: new MemoryPackStore(),
        fetchImpl: (async () => new Response(stream)) as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: 'integrity' });
  });

  it('reports HTTP and network failures', async () => {
    const bytes = gzipped();
    const entry = await entryFor(bytes);
    await expect(
      downloadPack({
        entry,
        baseUrl: BASE_URL,
        store: new MemoryPackStore(),
        fetchImpl: (async () => new Response('no', { status: 500 })) as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: 'http' });

    await expect(
      downloadPack({
        entry,
        baseUrl: BASE_URL,
        store: new MemoryPackStore(),
        fetchImpl: (async () => {
          throw new TypeError('offline');
        }) as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: 'network' });
  });

  it('reports cancellation', async () => {
    const bytes = gzipped();
    const controller = new AbortController();
    controller.abort();
    await expect(
      downloadPack({
        entry: await entryFor(bytes),
        baseUrl: BASE_URL,
        store: new MemoryPackStore(),
        fetchImpl: fetchBytes(bytes),
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ code: 'cancelled' });
  });

  it('maps quota and storage failures', async () => {
    const bytes = gzipped();
    const entry = await entryFor(bytes);
    await expect(
      downloadPack({
        entry,
        baseUrl: BASE_URL,
        store: new FailingStore(new DOMException('full', 'QuotaExceededError')),
        fetchImpl: fetchBytes(bytes),
      }),
    ).rejects.toMatchObject({ code: 'quota' });

    await expect(
      downloadPack({
        entry,
        baseUrl: BASE_URL,
        store: new FailingStore(new Error('disk on fire')),
        fetchImpl: fetchBytes(bytes),
      }),
    ).rejects.toMatchObject({ code: 'storage' });
  });
});

describe('inspectPack', () => {
  it('describes a valid pack', async () => {
    const bytes = gzipped();
    await expect(inspectPack(bytes)).resolves.toMatchObject({
      schema: 1,
      pair: 'es-en',
      built: '2026-12-08',
      license: 'CC BY-SA 4.0',
      lemmaCount: 1,
      headwordCount: 2,
    });
  });

  it('rejects a file that is not gzip', async () => {
    await expect(inspectPack(new TextEncoder().encode('hello'))).rejects.toMatchObject({
      code: 'schema',
    });
  });

  it('rejects gzip that is not JSON', async () => {
    const bytes = new Uint8Array(gzipSync(Buffer.from('not json', 'utf8')));
    await expect(inspectPack(bytes)).rejects.toMatchObject({ code: 'schema' });
  });

  it('refuses packs larger than the import limit', async () => {
    const tooBig = new Uint8Array(MAX_PACK_BYTES + 1);
    await expect(
      installPackFromBytes({ bytes: tooBig, store: new MemoryPackStore() }),
    ).rejects.toMatchObject({ code: 'file' });
  });
});

describe('installPackFromBytes', () => {
  it('installs a valid local pack', async () => {
    const bytes = gzipped();
    const store = new MemoryPackStore();
    const installed = await installPackFromBytes({
      bytes,
      store,
      expectedPair: 'es-en',
      now: () => 456,
    });

    expect(installed).toMatchObject({
      pair: 'es-en',
      version: '2026-12-08',
      schema: 1,
      bytes: bytes.byteLength,
      lemmaCount: 1,
      headwordCount: 2,
      installedAt: 456,
    });
    expect(await store.read('es-en')).toEqual(bytes);
  });

  it('rejects a pack for the wrong pair', async () => {
    await expect(
      installPackFromBytes({
        bytes: gzipped(),
        store: new MemoryPackStore(),
        expectedPair: 'fr-en',
      }),
    ).rejects.toMatchObject({ code: 'file' });
  });

  it('maps a store failure to storage', async () => {
    await expect(
      installPackFromBytes({
        bytes: gzipped(),
        store: new FailingStore(new Error('nope')),
      }),
    ).rejects.toMatchObject({ code: 'storage' });
  });
});

describe('PackError', () => {
  it('keeps the error code', () => {
    const error = new PackError('integrity', 'bad');
    expect(error.code).toBe('integrity');
    expect(error.name).toBe('PackError');
  });
});
