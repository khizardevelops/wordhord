import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { IndexedDbLexiconPackStore, LEXICON_DB_NAME } from './indexeddb-pack-store';
import type { InstalledPack } from '../../core/lexicon/pack-store';

const SHA = 'f2e2d950e19c65e8d0c5b1ece1af10139de0f1b29e441e6580475cb2bde70e8b';

function installed(overrides: Partial<InstalledPack> = {}): InstalledPack {
  return {
    pair: 'es-en',
    version: '2026-12-08',
    schema: 1,
    bytes: 3,
    sha256: SHA,
    lemmaCount: 1,
    headwordCount: 2,
    built: '2026-12-08',
    license: 'CC BY-SA 4.0',
    installedAt: 100,
    ...overrides,
  };
}

function bytes(...values: number[]): Uint8Array {
  return new Uint8Array(values);
}

function deleteDatabase(): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(LEXICON_DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
}

function openRawDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(LEXICON_DB_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function blobKeys(): Promise<IDBValidKey[]> {
  const db = await openRawDatabase();
  try {
    const transaction = db.transaction('blobs', 'readonly');
    return await new Promise((resolve, reject) => {
      const request = transaction.objectStore('blobs').getAllKeys();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

describe('IndexedDbLexiconPackStore', () => {
  let store: IndexedDbLexiconPackStore;

  beforeEach(async () => {
    await deleteDatabase();
    store = new IndexedDbLexiconPackStore();
  });

  afterEach(async () => {
    await store.close();
  });

  it('stores and reads a pack', async () => {
    const pack = installed();
    const data = bytes(1, 2, 3);
    await store.put(pack, data);

    await expect(store.get('es-en')).resolves.toEqual(pack);
    expect(await store.read('es-en')).toEqual(data);
    await expect(store.list()).resolves.toEqual([pack]);
  });

  it('returns null for missing packs and blobs', async () => {
    await expect(store.get('fr-en')).resolves.toBeNull();
    await expect(store.read('fr-en')).resolves.toBeNull();
  });

  it('lists pairs in a stable order', async () => {
    await store.put(installed({ pair: 'fr-en', version: 'a' }), bytes(1));
    await store.put(installed({ pair: 'de-en', version: 'a' }), bytes(2));
    await store.put(installed({ pair: 'es-en', version: 'a' }), bytes(3));

    await expect(store.list()).resolves.toEqual([
      installed({ pair: 'de-en', version: 'a' }),
      installed({ pair: 'es-en', version: 'a' }),
      installed({ pair: 'fr-en', version: 'a' }),
    ]);
  });

  it('atomically replaces a version and removes the old blob', async () => {
    await store.put(installed({ version: 'v1', bytes: 2 }), bytes(1, 1));
    await store.put(installed({ version: 'v2', bytes: 3 }), bytes(2, 2, 2));

    expect((await store.get('es-en'))?.version).toBe('v2');
    expect(await store.read('es-en')).toEqual(bytes(2, 2, 2));
    expect(await blobKeys()).toEqual(['es-en@v2']);
  });

  it('removes both the pointer and the blob', async () => {
    await store.put(installed(), bytes(1, 2, 3));
    await store.remove('es-en');

    await expect(store.get('es-en')).resolves.toBeNull();
    await expect(store.read('es-en')).resolves.toBeNull();
    expect(await blobKeys()).toEqual([]);
  });

  it('removes only the requested pair', async () => {
    await store.put(installed({ pair: 'es-en', version: 'a' }), bytes(1));
    await store.put(installed({ pair: 'fr-en', version: 'a' }), bytes(2));

    await store.remove('es-en');

    await expect(store.list()).resolves.toEqual([installed({ pair: 'fr-en', version: 'a' })]);
    expect(await blobKeys()).toEqual(['fr-en@a']);
  });

  it('does not expose a stale blob when the pointer is missing', async () => {
    await store.put(installed(), bytes(1, 2, 3));
    const db = await openRawDatabase();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('packs', 'readwrite');
      transaction.objectStore('packs').delete('es-en');
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    db.close();

    await expect(store.read('es-en')).resolves.toBeNull();
  });
});
