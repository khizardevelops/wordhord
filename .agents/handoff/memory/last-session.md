<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Last Session

Write a clear handoff for the next agent.

## Summary

Phase 3 Part B (`.apkg` export) was committed on `phase-3-apkg` (`3f3b379`), then Phase 3
Part C (Firefox MV3 parity) was implemented on `phase-3-firefox`. Both builds are green:
`.output/chrome-mv3` and `.output/firefox-mv3` (event page), plus the AMO archive from
`bun run zip:firefox`. 29 files / 256 specs, typecheck, lint, `.cache/e2e.mjs` 35/35 and
`.cache/e2e-dashboard.mjs` 31/31 pass.

The one structural change of Part C: every module now reaches the extension API through
`extensionApi()` (`src/shared/browser.ts`) instead of touching `chrome.*` directly, and
`src/cross-browser.spec.ts` fails the suite if a module pokes a global directly or uses a
Chromium-only API (`chrome.offscreen`, `getBackgroundPage`, `serviceWorker`, `scripting`).
That spec is the regression net for the port; keep it green.

## Changed

- `wxt.config.ts`: `manifestVersion: 3` explicit; both targets build from one config.
- `package.json`: `build:chrome` (alias `build`), `build:firefox`, `zip`, `zip:firefox`.
- `src/shared/browser.ts` (new): `extensionApi()` and `extensionOrigin()`.
- `src/shared/download.ts` (new): one download helper that attaches the anchor (Firefox
  ignores `download` on detached anchors); Data, Collection and Options all use it.
- `src/cross-browser.spec.ts` (new): three guard checks.
- Options: the AnkiConnect CORS snippet now derives `moz-extension://<uuid>` at runtime
  instead of reading a Chromium-shaped global.
- `docs/BROWSER_DIFFERENCES.md` (new): 12 handled differences with file references, the
  non-goals (AnkiDroid backend), and the manual checks still owed.

## Verified

- `bun run test` 29 files / 256 specs, `bun run typecheck`, `bun run lint`.
- `bun run build:chrome`, `bun run build:firefox` (manifest has `background.scripts`, i.e.
  an event page), `bun run zip:firefox` (562 kB extension + 867 kB sources zip).
- `.cache/e2e.mjs` 35/35 and `.cache/e2e-dashboard.mjs` 31/31 on the Chrome build, run
  twice each; the dashboard harness's `.apkg` check was made deterministic by waiting for
  the captured bytes and remounting the Data tab before clicking.

## Tried But Did Not Finish

- Never loaded `.output/firefox-mv3` in a real Firefox (`about:debugging`).
- No real Anki import of the exported package; no browser coverage of Part A's sync flows.

## Next Steps

1. Human acceptance: Firefox load + Phase 1 acceptance script, `moz-extension://` CORS
   snippet against real Anki, AMO zip install; `.apkg` import into real Anki.
2. Commit Part C on `phase-3-firefox` once those are recorded, then Phase 4 (offline
   translation) per `docs/prompts/inception/04-offline-translation-prompt.md`.
3. Optional: browser checks for the sync engine (pull/push/orphan/conflict) against the
   fake AnkiConnect server in `.cache/e2e.mjs`.
