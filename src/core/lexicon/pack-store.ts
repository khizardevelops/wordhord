/**
 * Installed offline dictionary packs. The blob is versioned and the small pointer record is
 * flipped only after the blob is written, so a failed update never breaks a working pack.
 */
export interface InstalledPack {
  pair: string;
  version: string;
  schema: number;
  bytes: number;
  sha256: string;
  lemmaCount: number;
  headwordCount?: number;
  built: string;
  license: string;
  installedAt: number;
}

export interface LexiconPackStore {
  list(): Promise<InstalledPack[]>;
  get(pair: string): Promise<InstalledPack | null>;
  /** The gzip bytes for the installed pack, or null when the pointer or blob is missing. */
  read(pair: string): Promise<Uint8Array | null>;
  put(pack: InstalledPack, data: Uint8Array): Promise<void>;
  remove(pair: string): Promise<void>;
}
