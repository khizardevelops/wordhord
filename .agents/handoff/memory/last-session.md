<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Last Session

Write a clear handoff for the next agent.

## Summary

Phase 3 Part A (two-way Anki sync) was implemented on branch
`phase-3-anki-firefox`; then the user asked for a Groq translation preset and a friendlier
settings page, both delivered in the same session. 244 specs, typecheck, lint and the
Chrome build pass; the Phase 1 (35) and dashboard (25) browser harnesses were re-run and
pass. Phase 3 Parts B (`.apkg`) and C (Firefox) remain.

The session was cut off mid-edit of `TtsSettings.svelte`: the script state
(`revealKey`, `TTS_MODELS`, `modelSuggestions`) landed but the markup did not. A later
session finished that markup, then removed every hardcoded model id after the user reported
the Groq list was still wrong: model suggestions now come only from the provider's
`/models` answer, refreshed automatically where a saved permission allows it. The Groq list
was then verified against the user's real key (`/home/khizar/.keys/groq_api.txt` must never
be committed): four chat models, and a real translation through `allam-2-7b` parsed. That
work was committed and Phase 3 Part B (`.apkg`) moved to a new branch.

## Changed

- `src/core/domain/anki-sync.ts` (new): Front identity serialize/parse with escaping, Anki
  queue/interval → Wordhord state mapping, `ankiCardToFsrs`, conflict resolution,
  `parseAnkiBack`, `mergeSurfaceForms`.
- `src/adapters/anki/sync-engine.ts` (new): pull → conflict merge → orphan cleanup → push
  new notes → content field push → opt-in `adoptSchedule` → tag pulled notes.
- `AnkiConnectAdapter`: `findNotesInDeck`, `cardsInfo`, `updateNoteFields`, `addNoteTags`,
  `setSpecificValueOfCard`; `notesInfo` now carries cards/tags.
- `AnkiSyncService.syncProfile`, protocol `SyncAnki` + `PutProfileRequest.sync`, background
  sync route and adaptive `chrome.alarms` polling (5 min active / 30 min idle).
- `VocabCard` gains required `origin` (`web|anki|import`) and optional `ankiSyncStatus`;
  legacy imports normalize to `origin: 'import'`. `LanguageProfile` gains `sync` config and
  `lastSyncedAt`.
- Options: two-way sync toggles, last-sync time, Sync now; sticky section nav; section
  descriptions; provider summary; show/hide key while editing; inline delete confirmation;
  clearer empty states.
- Groq preset (`https://api.groq.com/openai/v1`, `llama-3.3-70b-versatile`) in translation
  presets; speech uses a filtered `BYOK_TTS_PRESETS` that omits Groq.
- Collection: Sync column/badge (synced, pending push, pull pending, conflict).
- Tests/doubles: `FakeAnkiGateway` rewrite; new `sync-identity`, `sync-conflict`,
  `anki-state-mapping`, `sync-engine` specs; adapter spec covers the new AnkiConnect calls.

## Verified

- `bun run test` 26 files / 237 specs, `bun run typecheck`, `bun run lint`,
  `bun run build` (544.39 kB) all pass.
- `.cache/e2e.mjs` 35/35 and `.cache/e2e-dashboard.mjs` 25/25 pass after the Phase 3
  changes; both assert the options page loads with no uncaught exceptions.
- The settings UX itself (Load models, deck suggestions, narrow/wide layout, key reveal)
  has no browser-level check and no real-provider round-trip yet.

## Tried But Did Not Finish

- No real Anki/AnkiConnect round-trip; `mod` is used as the review timestamp and review
  `due` is approximated as `mod + interval` (AnkiConnect does not expose a timestamped due).
- `.apkg` export and Firefox target untouched.

## Next Steps

1. Run `.cache/e2e.mjs` and `.cache/e2e-dashboard.mjs`; add a Phase 3 sync browser check
   (fake AnkiConnect pull/push/orphan/conflict, options sync toggles, collection badge).
2. Human-verify the options page layout, Groq key round-trip and Anki sync against a real
   Anki install.
3. Continue Phase 3 Part B (`.apkg` export) per `docs/prompts/inception/03-anki-sync-firefox-prompt.md`.
