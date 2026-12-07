<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Last Session

Write a clear handoff for the next agent.

## Summary

Phase 3 Part B (`.apkg` export) is implemented on branch `phase-3-apkg` and ready to
commit: the Data page builds a schema-11 Anki package in the page with `sql.js` + `jszip`
and downloads it. 253 specs, typecheck, lint and the Chrome build pass; `.cache/e2e.mjs`
is 35/35 and `.cache/e2e-dashboard.mjs` is 31/31, the new checks capturing the download
in-page and reopening it with SQLite (schema 11, one note and card per saved card, no
orphans, `WordhordBasic` note type, deck `Testing::es`).

Part B was unblocked by two environment findings the hard way: Chrome's default
extension CSP has no `'wasm-unsafe-eval'`, so sql.js could not start (fixed in
`wxt.config.ts`), and `node:crypto` is bundled as an empty `{}` for extension pages, so
the field checksum moved to `crypto.subtle`. Both were caught by the browser harness, not
by unit tests.

## Changed

- `adapters/anki/apkg-schema.ts` (schema 11 DDL, `col` row insert), `apkg-schema-types.ts`,
  `apkg-notetype.ts` (`WordhordBasic`: Front, Back, ContextSentence, SourceURL,
  PartOfSpeech), `apkg-format.ts` (`fieldChecksum` via `crypto.subtle`, due timestamp
  codec, `TIMESTAMP_DUE_OFFSET_MS`), `apkg-builder.ts` (`buildApkg` → zip bytes).
- `src/core/domain/anki-front.ts` (new; moved out of adapters so the hexagon spec passes)
  now owns `escapeHeadword`, `unescapeHeadword`, `POS_SUFFIX`, `serializeAnkiFront`,
  `parseAnkiFront`; `anki-sync.ts` imports from it.
- `dashboard/data/Data.svelte`: third button "Export Anki .apkg ($n)" with a packaging
  spinner, a notice naming the deck, and an error prefix for failures.
- `wxt.config.ts`: extension CSP `script-src 'self' 'wasm-unsafe-eval'`.
- Dependencies `sql.js` 1.17.0, `jszip` 3.10.2, dev `@types/sql.js` 1.16.1; recorded in
  `docs/VERSIONS.md` with the wasm/CSP rationale.

## Verified

- `bun run test` 28 files / 253 specs, `bun run typecheck`, `bun run lint`,
  `bun run build` (1.39 MB total, 688 kB wasm emitted as an asset).
- `.cache/e2e.mjs` 35/35; `.cache/e2e-dashboard.mjs` 31/31 including the package round
  trip and the assertion that the wasm is fetched only after the user asks for a package.
- `node .cache/apkg-inspect.mjs .cache/dash-profile` prints the exported package: schema
  11, `crt` 0, deck `Testing::es`, 5 fields, 2 notes / 2 cards, no orphans.

## Tried But Did Not Finish

- Real Anki import of the exported package, and the re-export-is-an-update behaviour.
- A one-off experiment renaming the deck record to a nested `Parent::Child` name broke
  the SQLite reopen with `SQLITE_NOTADB`; the cause was the throwaway script, not the
  package, and the shipped builder writes the profile's full deck name (spec covers it).
- No browser coverage for Part A's sync paths; they are unit-tested only.

## Next Steps

1. Commit Part B on `phase-3-apkg` (`docs/VERSIONS.md` and `.agents/handoff/` are updated
   in the same commit), then branch for Phase 3 Part C (Firefox).
2. Phase 3 Part C: add the `firefox` WXT target, check MV3 background/service-worker
   differences, write `docs/BROWSER_DIFFERENCES.md`, build `bun run build:firefox`.
3. Add browser checks for the Phase 3 Part A sync flows; import the package into a real
   Anki and record the result here.
