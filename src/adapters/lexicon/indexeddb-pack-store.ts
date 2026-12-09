import type { InstalledPack, LexiconPackStore } from '../../core/lexicon/pack-store';

export const LEXICON_DB_NAME = 'wordhord-lexicon';

const DB_VERSION = 1;
const PACK_STORE = 'packs';
const BLOB_STORE = 'blobs';
const BLOB_INDEX = 'byPair';

interface BlobRecord {
  key: string;
  pair: string;
  version: string;
  data: ArrayBuffer;
}

function blobKey(pair: string, version: string): string {
  return `${pair}@${version}`;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('IndexedDB transaction failed.'));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('IndexedDB transaction was aborted.'));
  });
}

function deletePairBlobs(store: IDBObjectStore, pair: string, keepKey?: string): void {
  const request = store.index(BLOB_INDEX).openCursor(IDBKeyRange.only(pair));
  request.onsuccess = () => {
    const cursor = request.result;
    if (!cursor) {
      return;
    }
    const record = cursor.value as BlobRecord;
    if (record.key !== keepKey) {
      cursor.delete();
    }
    cursor.continue();
  };
}

/**
 * Dedicated IndexedDB database for pack blobs. Keeping it separate from Dexie means a
 * failed pack write cannot block vocabulary writes, and the blob store can be cleared
 * independently.
 */
export class IndexedDbLexiconPackStore implements LexiconPackStore {
  private database: Promise<IDBDatabase> | null = null;

  async list(): Promise<InstalledPack[]> {
    const db = await this.db();
    const transaction = db.transaction(PACK_STORE, 'readonly');
    const packs = await requestResult(
      transaction.objectStore(PACK_STORE).getAll() as IDBRequest<InstalledPack[]>,
    );
    return packs.sort((a, b) => a.pair.localeCompare(b.pair));
  }

  async get(pair: string): Promise<InstalledPack | null> {
    const db = await this.db();
    const transaction = db.transaction(PACK_STORE, 'readonly');
    const pack = await requestResult(
      transaction.objectStore(PACK_STORE).get(pair) as IDBRequest<InstalledPack | undefined>,
    );
    return pack ?? null;
  }

  async read(pair: string): Promise<Uint8Array | null> {
    const pack = await this.get(pair);
    if (!pack) {
      return null;
    }
    const db = await this.db();
    const transaction = db.transaction(BLOB_STORE, 'readonly');
    const record = await requestResult(
      transaction.objectStore(BLOB_STORE).get(blobKey(pair, pack.version)) as IDBRequest<
        BlobRecord | undefined
      >,
    );
    return record ? new Uint8Array(record.data) : null;
  }

  async put(pack: InstalledPack, data: Uint8Array): Promise<void> {
    const db = await this.db();
    const key = blobKey(pack.pair, pack.version);
    const copy = new Uint8Array(data);
    const transaction = db.transaction([PACK_STORE, BLOB_STORE], 'readwrite');
    const blobs = transaction.objectStore(BLOB_STORE);
    blobs.put({ key, pair: pack.pair, version: pack.version, data: copy.buffer });
    transaction.objectStore(PACK_STORE).put(pack);
    deletePairBlobs(blobs, pack.pair, key);
    await transactionDone(transaction);
  }

  async remove(pair: string): Promise<void> {
    const db = await this.db();
    const transaction = db.transaction([PACK_STORE, BLOB_STORE], 'readwrite');
    transaction.objectStore(PACK_STORE).delete(pair);
    deletePairBlobs(transaction.objectStore(BLOB_STORE), pair);
    await transactionDone(transaction);
  }

  /** Close the connection so tests (and reloads) can drop the database. */
  async close(): Promise<void> {
    if (!this.database) {
      return;
    }
    const db = await this.database;
    this.database = null;
    db.close();
  }

  private db(): Promise<IDBDatabase> {
    if (this.database) {
      return this.database;
    }
    this.database = new Promise((resolve, reject) => {
      const request = indexedDB.open(LEXICON_DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(PACK_STORE)) {
          db.createObjectStore(PACK_STORE, { keyPath: 'pair' });
        }
        if (!db.objectStoreNames.contains(BLOB_STORE)) {
          const store = db.createObjectStore(BLOB_STORE, { keyPath: 'key' });
          store.createIndex(BLOB_INDEX, 'pair', { unique: false });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          this.database = null;
        };
        resolve(db);
      };
      request.onerror = () =>
        reject(request.error ?? new Error('Could not open the lexicon database.'));
      request.onblocked = () =>
        reject(new Error('The lexicon database is blocked by another Wordhord tab.'));
    });
    return this.database;
  }
}
