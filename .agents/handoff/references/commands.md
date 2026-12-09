<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Project Commands

Document the all essential and relevant commands for working on this project. Keep this file updated as the project evolves.

## Tooling (bun)

bun is the package manager and script runner.

```bash
bunx wxt@latest init . --template svelte   # scaffold (Phase 1, milestone 1)
bun install
bun add dexie ts-fsrs @internationalized/date
bun add -d vitest fake-indexeddb @vitest/coverage-v8 eslint prettier typescript
bunx jsrepo add                           # GradientWaves (Phase 2)
```

Scripts (all exist now):

```bash
bun run dev:browser  # once: downloads Chrome for Testing into .cache/browsers
bun run dev          # dev server + opens a browser with the extension + HMR
bun run build        # chrome-mv3 production build -> .output/chrome-mv3 (alias build:chrome)
bun run build:firefox # firefox-mv3 event-page build -> .output/firefox-mv3
bun run zip:firefox  # AMO archive .output/wordhord-<version>-firefox.zip (+ sources zip)
bun run typecheck    # tsc --noEmit
bun run test         # vitest run (339 specs, 35 files)
bun run lint         # eslint .
bun run format       # prettier --write .
bun run build:lexicon --input .cache/lexicon/es-extract.jsonl.gz --built 2026-12-08 --retrieved 2026-12-07
                     # rebuild packs/es-en.json.gz + .meta.json + NOTICE + manifest.json
```

**Why Chrome for Testing:** branded Chrome 137+ ignores `--load-extension`, and WXT refuses
to auto-open a browser under WSL. `wxt.dev-runner.ts` therefore launches the bundled
Chrome for Testing with `--enable-unsafe-extension-debugging` and loads the unpacked dev
build through CDP `Extensions.loadUnpacked`; WXT's own dev websocket still drives HMR
(content/UI modules hot-reload, background changes reload the extension).

Without `.cache/browsers` present, WXT's default runner is used — fine on native
macOS/Linux, useless under WSL. For a production check, load `.output/chrome-mv3`
manually via `chrome://extensions` → Developer mode → Load unpacked.

Surfaces (extension id from `chrome://extensions`):

- `chrome-extension://<id>/popup.html` — popup (Dashboard and Settings links)
- `chrome-extension://<id>/dashboard.html` — full-tab dashboard
- `chrome-extension://<id>/options.html` — settings

Acceptance scripts (headless Chrome for Testing via CDP; start them after `bun run build`):

```bash
node .cache/e2e.mjs            # Phase 1 flow + phrase selection + builtin honesty, 44 checks (fakes AnkiConnect on 127.0.0.1:8765)
node .cache/e2e-dashboard.mjs  # dashboard/settings UI, 35 checks incl. the .apkg round trip
node .cache/e2e-sync.mjs       # two-way Anki sync, 13 checks (stateful AnkiConnect fake)
node .cache/screens.mjs        # dashboard + settings screenshots in both themes -> .cache/shots
node .cache/apkg-inspect.mjs .cache/dash-profile  # read a package back with SQLite
GROQ_API_KEY=... node .cache/e2e-groq.mjs  # live Groq: /models, themed picker, Test connection, translation
```

`.cache/e2e-groq.mjs` adds a **test-only** `https://api.groq.com/*` host permission to
`.output/chrome-mv3/manifest.json` before launch (rebuild afterwards to restore the shipped
manifest) and deletes its browser profile so the key does not linger on disk.

`.cache/e2e-dashboard.mjs` writes the exported package to `.cache/dash-profile/exported.apkg`
by capturing the download in-page, then reopens it with `sql.js` to assert schema, notes,
cards and orphans. Real-Anki acceptance is still manual.

Offline pack release (after `bun run build:lexicon`):

```bash
gh release create packs-v1 --target phase-4-offline-packs \
  --title "Offline dictionary packs v1" \
  packs/manifest.json packs/es-en.json.gz packs/es-en.meta.json packs/NOTICE
curl -fsSL https://github.com/khizardevelops/wordhord/releases/download/packs-v1/manifest.json
```

Firefox: `about:debugging` → This Firefox → Load Temporary Add-on → `.output/firefox-mv3/manifest.json`.

## Frontend

## Backend

<!--
Feel free to add more and custom headings like:
    ## Database
    ## Testing
    ## Build / Deploy
    ## Linting / Formatting
    ## Utility Scripts
    ## Custom Workflows

etc...
-->
