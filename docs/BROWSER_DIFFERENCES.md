# Browser differences

Wordhord ships the same MV3 feature set to Chrome and Firefox. This table records every
browser difference the port had to handle, where the code handles it, and what is left to
manual checking. Phase 3 Part C (`docs/prompts/inception/03-anki-sync-firefox-prompt.md`).

## Build targets

| Script | Output |
|---|---|
| `bun run build:chrome` (alias `bun run build`) | `.output/chrome-mv3` |
| `bun run build:firefox` | `.output/firefox-mv3` (event page, not a service worker) |
| `bun run zip:firefox` | AMO-uploadable archive from `.output/firefox-mv3` |

## Handled differences

| # | Behaviour | Chrome MV3 | Firefox MV3 | How Wordhord handles it | File |
|---|---|---|---|---|---|
| 1 | Background context | Service worker | Non-persistent event page | Same `defineBackground` entrypoint; all state is rebuilt on wake (the matcher rebuilds from Dexie, the alarm is re-ensured on every start) | `src/entrypoints/background.ts` |
| 2 | Extension API object | `chrome.*` only | `browser.*`, aliased onto `chrome.*` | One accessor, `extensionApi()`, used by every module; the guard spec forbids raw `chrome.*` calls elsewhere | `src/shared/browser.ts`, `src/cross-browser.spec.ts` |
| 3 | Offscreen documents | `chrome.offscreen` exists | Does not exist | Never used: speech runs in the requesting page, so no capability is needed | `src/ui/speak.ts` |
| 4 | `getBackgroundPage` | Removed in MV3 | Removed in MV3 | Never used: content scripts, popup, options and dashboard all message the background | `src/entrypoints/content/messaging.ts` |
| 5 | Extension origin | `chrome-extension://<id>` | `moz-extension://<uuid>`, regenerated per profile when unsigned | The AnkiConnect CORS snippet is derived at runtime from `runtime.getURL('/')` | `src/entrypoints/options/Options.svelte`, `src/shared/browser.ts` |
| 6 | `chrome.alarms` minimums | 30 s (release builds) | 1 min (Firefox clamps silently) | Poll periods are 5 and 30 min, far above both minimums, so neither browser clamps them | `src/entrypoints/background.ts` |
| 7 | `optional_host_permissions` + `permissions.request` | Prompted from a user gesture | Prompted from a user gesture; the request dialog is an in-page popup | Providers request their own origin only when the user saves or presses Load models | `src/entrypoints/options/Options.svelte` |
| 8 | WebAssembly in pages | Blocked by the default CSP | Blocked by the default CSP | `'wasm-unsafe-eval'` is added to `extension_pages` only, for the on-demand `.apkg` export | `wxt.config.ts`, `src/adapters/anki/apkg-builder.ts` |
| 9 | `<a download>` | Works detached | Only honoured on an attached element | The download helper attaches the anchor for the click and revokes the blob a second later | `src/shared/download.ts` |
| 10 | CSS Custom Highlight API | Available | Firefox 140+ | Feature-detected; without it scanning still reports matches, only the paint is skipped | `src/entrypoints/content/highlights.ts` |
| 11 | `caretPositionFromPoint` | Chromium 128+ (Standards mode) | Native | Prefers the Standards API and falls back to `caretRangeFromPoint` | `src/entrypoints/content/click.ts` |
| 12 | `backdrop-filter` | Prefixed plus standard | Standard | Both declarations are emitted; the glass surfaces keep their fallback background | `src/ui/theme.css` |

## Deliberate non-goals

- **AnkiDroid direct API** is out of scope: Android's AnkiConnect-compatible backends
  behave differently from the desktop add-on, and the sync engine targets desktop Anki and
  `anki-desktop` AnkiConnect only.
- **Safari/Edge** are untested; the Chrome target is what Edge loads.
- **Persistent background** is not requested: Firefox would allow an event page only, and
  the design never needed long-lived state.

## Left to manual checking

1. Load `.output/firefox-mv3` via `about:debugging` → Load Temporary Add-on and re-run the
   Phase 1 acceptance script (highlighting, popover at scroll edges, focus return, review).
2. Copy the `moz-extension://` origin from the AnkiConnect snippet into
   `webCorsOriginList` and confirm sync works with a real Anki.
3. Confirm `bun run zip:firefox` output installs on Firefox Developer Edition.
4. Confirm alarms fire while idle on Firefox (the event page wakes, syncs, then sleeps).
