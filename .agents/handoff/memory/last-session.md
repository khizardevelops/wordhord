<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Last Session

Write a clear handoff for the next agent.

## Summary

The human signed off on `docs/OFFLINE_TRANSLATION_DECISION.md` (Phase 4 Part A) with binding
changes, and this session started the approved work on a new stacked branch
`phase-4-builtin-honesty` (based on `fix/model-picker-ui` + the memo).

### Licensing (done first, per the sign-off)

- The project moved from MIT to **AGPL-3.0-only**: added the full `LICENSE`, changed
  `package.json` `license`, and rewrote the README license section.
- Added `docs/LICENSES.md`: project license, every runtime/dev dependency license (Dexie
  Apache-2.0, ts-fsrs MIT, sql.js MIT, JSZip MIT-or-GPL-3.0, etc.), plus the data audit —
  Yomitan GPL-3.0 deinflection tables (now allowed; GPLv3 §13 / AGPLv3 §13), Wiktionary /
  Kaikki CC BY-SA 4.0, Tatoeba CC BY 2.0 FR, and deferred Bergamot MPL-2.0.
- Updated the memo's Status to approved and added a "Human sign-off (2026-12-08)" section
  that overrides the old inline "must not copy Yomitan / MIT" text. The seven approved
  direction changes are recorded there.

### Stage 1 — Solution C, built-in translator honesty

- New `src/entrypoints/options/builtin-translator.ts` (+ `builtin-translator.spec.ts`):
  feature-detects `Translator`; maps `availability()` to `unsupported` / `unavailable` /
  `downloadable` / `downloading` / `available`; reads availability without side effects;
  `prepareBuiltinTranslator()` calls `create()` only from the explicit download action,
  forwards `downloadprogress` as `{loaded,total,fraction}`, and supports cancel.
- `Options.svelte` → Translation now has a "Browser translator model" card: state pill,
  consent copy ("Chrome will download the … model from Google…"), "Download model" /
  "Check again", a real progress bar with MB + percent, Cancel, and inline errors. Browsers
  without the API get "See offline dictionary options", which scrolls to a new
  `#offline-dictionary` placeholder card. The "How a word gets translated" row now shows the
  live built-in state.
- `ChromeBuiltinTranslator.translate()` now refuses `downloadable` and `downloading` with a
  typed `translator-unavailable` error pointing at Settings, so a page lookup can never
  silently start a large model download.
- No manifest or permission changes: the card is pure UI plus the typed refusal.

### Groq transient failure

- The human hit "Could not reach Groq" in the running dev extension. The saved key and the
  same endpoint then fetched five models from the live app and from a fresh profile, so the
  failure was a momentary network drop, not a credential or manifest bug.
- `/models` had no retry: one rejected `fetch` became a permanent error until the user
  pressed Fetch models again. `listProviderModels` now retries once after 500 ms inside the
  same 15 s deadline; a timeout still fails immediately.
- Verified live with the saved key (5 models) and with unit tests for retry/success,
  double-failure and no-retry-on-timeout.

## Verified

- `bun run typecheck` clean.
- `bun run lint` clean.
- `bun run test`: 31 files / **285 specs** (13 for the builtin wrapper and refusal, 3 for the
  `/models` retry).
- `bun run build:chrome` and `bun run build:firefox`: both green, 1.61 MB total.
- `.cache/e2e.mjs`: **44/44**, including a new check that the builtin card renders a known
  state (`unavailable` in Chrome for Testing) and the offline-dictionary anchor exists; the
  translation fallback now reports "The built-in es → en model is not downloaded…" instead
  of hanging or downloading.
- Live Groq: the running dev extension and a fresh profile both list five chat models.

## Notes / gotchas

- The options page is where the model is downloaded (`Translator` is a window API). The
  background creates its own instance for translation once the model is installed; the
  Settings instance is destroyed after a successful download.
- `docs/OFFLINE_TRANSLATION_DECISION.md` was staged on the previous branch; it is now part of
  this branch and its content was updated with the sign-off.
- `.cache/e2e.mjs` is gitignored by design; the new check lives there locally. If it should
  be durable, it needs a separate committed home.

## Next Steps

1. Commit this branch, then branch for Stage 2 (`phase-4-lexicon-pipeline`): pipeline, pack
   format, full 22.8k-lemma `es→en` pack, Yomitan-adapted deinflection tables, NOTICE.
2. Human acceptance items in `tasks.md` (visual Chrome/Firefox, real Anki, live Anki) are
   still open; live Groq was verified this session.
3. Do not start Bergamot (Option A) without the §6.4 trigger.
