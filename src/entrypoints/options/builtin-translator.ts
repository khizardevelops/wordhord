/**
 * Settings-side wrapper around Chrome's on-device `Translator` API (Solution C).
 *
 * The API is Chromium-only and still rolling out, so every entry point feature-detects it.
 * Reading availability is side-effect free. `create()` is only ever called from the explicit
 * download action, which is the user's consent to fetch a model from Google.
 */

export type BuiltinTranslatorState =
  | 'unsupported'
  | 'unavailable'
  | 'downloadable'
  | 'downloading'
  | 'available';

export interface BuiltinAvailability {
  state: BuiltinTranslatorState;
  /** Human-readable explanation for `unsupported` / `unavailable`. */
  reason?: string;
}

export interface BuiltinDownloadProgress {
  /** Bytes downloaded so far. */
  loaded: number;
  /** Total bytes, or 0 when the browser does not report a size. */
  total: number;
  /** 0..1, or `null` when the total is unknown. */
  fraction: number | null;
}

export interface BuiltinDownload {
  /** Resolves once the model is installed; the caller may destroy the instance. */
  result: Promise<ChromeTranslatorInstance>;
  /** Abort the download. Throwing from the monitor callback is Chrome's abort mechanism. */
  cancel: () => void;
}

interface TranslatorProgressEvent extends Event {
  readonly loaded: number;
  readonly total: number;
}

/** The global `Translator` object, if this browser and context expose it. */
export function builtinTranslatorApi(): ChromeTranslatorStatic | undefined {
  return (globalThis as { Translator?: ChromeTranslatorStatic }).Translator;
}

export function isBuiltinTranslatorSupported(): boolean {
  return builtinTranslatorApi() !== undefined;
}

/** Map the browser's raw availability answer to the four settings states. */
export async function readBuiltinAvailability(
  sourceLang: string,
  targetLang: string,
  api: ChromeTranslatorStatic | undefined = builtinTranslatorApi(),
): Promise<BuiltinAvailability> {
  if (!api) {
    return {
      state: 'unsupported',
      reason: 'This browser does not expose the built-in Translator API.',
    };
  }
  if (sourceLang.trim().length === 0 || targetLang.trim().length === 0) {
    return { state: 'unavailable', reason: 'Add a language profile to check this pair.' };
  }

  let raw: Awaited<ReturnType<ChromeTranslatorStatic['availability']>>;
  try {
    raw = await api.availability({
      sourceLanguage: sourceLang,
      targetLanguage: targetLang,
    });
  } catch (cause) {
    return {
      state: 'unavailable',
      reason: cause instanceof Error ? cause.message : 'The browser could not report availability.',
    };
  }

  if (raw === 'unavailable') {
    return {
      state: 'unavailable',
      reason: `Chrome has no built-in model for ${sourceLang} → ${targetLang}.`,
    };
  }
  return { state: raw };
}

/**
 * Create a translator with a download monitor. `onProgress` is called for each
 * `downloadprogress` event; if it throws (for example because `cancel()` was pressed),
 * Chrome aborts the download.
 */
export function prepareBuiltinTranslator(
  sourceLang: string,
  targetLang: string,
  onProgress: (progress: BuiltinDownloadProgress) => void,
  api: ChromeTranslatorStatic | undefined = builtinTranslatorApi(),
): BuiltinDownload {
  if (!api) {
    return {
      result: Promise.reject(
        new BuiltinTranslatorError('unsupported', 'The built-in translator is not available here'),
      ),
      cancel: () => {},
    };
  }

  let cancelled = false;
  let instance: ChromeTranslatorInstance | null = null;

  const result = api
    .create({
      sourceLanguage: sourceLang,
      targetLanguage: targetLang,
      monitor: (monitor) => {
        monitor.addEventListener('downloadprogress', (event) => {
          if (cancelled) {
            throw new BuiltinTranslatorError('cancelled', 'Download cancelled');
          }
          const { loaded, total } = event as TranslatorProgressEvent;
          onProgress({
            loaded,
            total,
            fraction: total > 0 ? Math.min(1, loaded / total) : null,
          });
        });
      },
    })
    .then((created) => {
      if (cancelled) {
        created.destroy();
        throw new BuiltinTranslatorError('cancelled', 'Download cancelled');
      }
      instance = created;
      return created;
    });

  return {
    result,
    cancel: () => {
      cancelled = true;
      try {
        instance?.destroy();
      } catch {
        // Already destroyed or never created.
      }
    },
  };
}

export type BuiltinTranslatorErrorCode = 'unsupported' | 'cancelled' | 'failed';

export class BuiltinTranslatorError extends Error {
  readonly code: BuiltinTranslatorErrorCode;

  constructor(code: BuiltinTranslatorErrorCode, message: string) {
    super(message);
    this.name = 'BuiltinTranslatorError';
    this.code = code;
  }
}

/** `1.4 MB` style label used by the progress bar. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 MB';
  }
  const megabytes = bytes / (1024 * 1024);
  if (megabytes >= 10) {
    return `${Math.round(megabytes)} MB`;
  }
  return `${megabytes.toFixed(1)} MB`;
}
