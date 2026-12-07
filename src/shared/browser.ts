/**
 * The extension API object, resolved once.
 *
 * Firefox exposes `browser.*` and also aliases every method onto `chrome.*`, while Chrome
 * only provides `chrome.*`. Reading `chrome.runtime.sendMessage` therefore works in both
 * browsers, but each property access on Firefox's `chrome` alias is a wrapper lookup and
 * the alias is not guaranteed forever, so modules resolve the object once through this
 * function instead of reaching for a global at call time.
 *
 * Prefer this over `webextension-polyfill`: the polyfill re-implements promise handling we
 * do not need (both engines already return promises for `storage`, `alarms`, `tabs`,
 * `permissions` and `runtime`) and adds a dependency for no behavioural gain.
 */
type ExtensionApi = typeof chrome;

export function extensionApi(): ExtensionApi {
  const api = (globalThis as { chrome?: ExtensionApi }).chrome;
  if (!api?.runtime?.id) {
    // Pages outside the extension (or a broken install) get a clear error, not a TypeError.
    throw new Error('The extension API is unavailable in this context');
  }
  return api;
}

/**
 * Origin AnkiConnect must allow-list for this install (`chrome-extension://<id>` on Chrome,
 * `moz-extension://<uuid>` on Firefox). Firefox's UUID is regenerated per profile when
 * unsigned, so the snippet must always be derived at runtime, never hardcoded.
 */
export function extensionOrigin(): string {
  return extensionApi().runtime.getURL('').replace(/\/$/, '');
}
