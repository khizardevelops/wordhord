<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Roadmap

Describe the near-future direction without turning this into a backlog dump.

## Planned

- **Phase 4 — offline translation**: Part A is approved (2026-12-08), Stage 1 shipped and
  Stage 2 shipped the pack pipeline + `es→en` pack. Next is **Stage 3 —
  `phase-4-offline-packs`**: the manifest/download manager, IndexedDB storage and
  integrity/quota handling, then the Settings "Discovery data" card. Stage 4 adds the
  lookup tier, Yomitan-adapted deinflection and the preference switch. Bergamot (NMT)
  stays deferred behind the §6.4 trigger.
- **Human acceptance of Phases 1–3**: real Anki import/sync, live BYOK providers, installed
  voices, Firefox loading, and visual review of the glass UI and phrase selection.

## Done

- **Phase 4 Stage 2 — lexicon pipeline** (`phase-4-lexicon-pipeline`): versioned gzip pack
  format, streaming Kaikki build script, full `es→en` pack (22,813 headwords), source/pack
  hashes, manifest, `NOTICE` and license audit.
- **Phase 4 Stage 1 — built-in translator honesty**: availability states, explicit download
  consent, progress/cancel, offline-dictionary link, and no silent model downloads.
- **Phase 1 — Chrome MV3 MVP** (`phase-1-mvp`): scan/highlight, Shadow DOM popover,
  translate/save, builtin + BYOK translation, FSRS review.
- **Phase 2 — dashboard** (`phase-2-dashboard`): review, collection, statistics, data tools,
  BYOK TTS, glass design system.
- **Phase 3 — Anki and Firefox parity**: two-way sync, `.apkg` export, Firefox MV3 build.
- **Post-Phase-3 UI/product work**: "Glass on Solid" redesign, real model pickers, and
  modifier-driven multi-word selection with saved-phrase expansion.

## Later

- Stage 3/4 of Phase 4 (pack lookup wiring, then NMT) only after the Stage 2 pack exists.

## Explicitly Postponed

- Rust/Wasm matcher or scheduler (the `MatcherEnginePort` seam exists if benchmarks ever
  demand it).
- Any server component, account system, telemetry or multi-device sync.
