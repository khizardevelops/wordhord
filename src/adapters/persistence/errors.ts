/** Thrown when a card insert collides with an existing (profile, lemma, pos) identity. */
export class DuplicateCardError extends Error {
  readonly identity: string;

  constructor(identity: string) {
    super(`A card already exists for ${identity}`);
    this.name = 'DuplicateCardError';
    this.identity = identity;
  }
}

/** Thrown when IndexedDB cannot be opened (private mode, quota, corrupted state). */
export class StorageUnavailableError extends Error {
  constructor(cause?: unknown) {
    super('Local storage is unavailable');
    this.name = 'StorageUnavailableError';
    if (cause !== undefined) {
      this.cause = cause;
    }
  }
}
