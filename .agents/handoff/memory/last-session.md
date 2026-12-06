<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Last Session

Write a clear handoff for the next agent.

## Summary

Phase 1 was verified in a real browser, three defects were fixed, and Phase 2 (dashboard)
was implemented on branch `phase-2-dashboard`.

- Browser acceptance for Phase 1: 35/35 CDP checks (loads the production build, fakes
  AnkiConnect, drives the real popover/options/popup).
- Defects found and fixed before Phase 2: `composedPath()` `Window` crash, missing repaint
  after a matcher rebuild, unbounded built-in translator.
- Phase 2: dashboard shell + glass design system, keyboard FSRS review, virtualised
  collection with inline edit, TTS (built-in + BYOK OpenAI-compatible), statistics, and
  JSON/CSV import-export with key redaction. 207 specs; 25/25 dashboard browser checks.

## Changed

- `src/entrypoints/dashboard/**` (new): `App.svelte`, `review/`, `collection/`, `stats/`,
  `data/`, plus pure logic modules and specs.
- `src/ui/components/**` (new design system), `src/ui/sveltebits/GradientWaves.svelte`
  (Svelte Bits registry artifact, moved out of jsrepo's `$lib/`), `src/ui/speak.ts`.
- `src/adapters/tts/**` (new: speechSynthesis + BYOK `/audio/speech`), `core/ports/TtsPort`,
  `core/application/tts-service.ts`, `core/application/library-service.ts`.
- Protocol gains `ListCards`, `UpdateCard`, `DeleteCards`, `ListReviewLogs`, `EraseAllData`,
  `Speak`, `TtsStatus`; `ImportData` gains `mode` and an `ImportSummary` response.
- Settings gain `builtinTtsEnabled` and `ttsVoiceUri`; `SettingsPort.reset()` for the
  danger zone.
- Content popover gains a speak button; popup gains a Dashboard link; options gain a Speech
  section. `docs/VERSIONS.md` records the GradientWaves artifact.

## Verified

- `bun run test` 22 files / 207 specs, `bun run typecheck`, `bun run lint`,
  `bun run build` (514.74 kB) all pass.
- Dashboard browser run: shell + lazy canvas (31 ms to interactive), collection search
  debounce, row preview, inline edit, keyboard review (Space/1-3/s/Esc), session summary,
  heatmap (182 cells), retention tile, data view, options speech section, zero uncaught
  exceptions.
- Phase 1 harness still 35/35 after the protocol/settings changes.

## Tried But Did Not Finish

- `bunx jsrepo add https://sveltebits.xyz/r/gradient-waves.json` reports "not found in
  registry"; the extension-less URL works and writes to a root `$lib/`, so the file was
  moved to `src/ui/sveltebits/`. No npm dependency was added.
- Visual judgement (popover placement, wave animation at 60 fps), a real Anki install, a
  real BYOK TTS/translation key, and speech with installed voices remain human checks.

## Next Steps

1. Phase 3 (Firefox + two-way Anki sync + `.apkg`) is out of scope until Phase 2 is accepted.
2. Re-run `.cache/e2e.mjs` and `.cache/e2e-dashboard.mjs` after any UI/protocol change.
