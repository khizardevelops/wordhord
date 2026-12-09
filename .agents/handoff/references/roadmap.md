<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Roadmap

Describe the near-future direction without turning this into a backlog dump.

## Planned

- **Phase 4 — offline translation**: Part A is approved (2026-12-08); Stage 1 shipped the
  built-in translator honesty, Stage 2 shipped the pack pipeline + `es→en` pack, and Stage 3
  shipped the `packs-v1` release, manifest/download manager, IndexedDB storage and the
  Settings Discovery data card. Next is **Stage 4**: the offline lookup tier,
  Yomitan-adapted deinflection and the `preferOffline` preference wiring. Bergamot (NMT)
  stays deferred behind the §6.4 trigger.
- **Human acceptance of Phases 1–3**: real Anki import/sync, live BYOK providers, installed
  voices, Firefox loading, visual review of the glass UI and phrase selection, and a real
  browser click-through of pack install/update/cancel/remove.

## Done

- **Phase 4 Stage 3 — pack download manager** (`phase-4-offline-packs`, `ccdcfd2`): public
  `packs-v1` release, schema-1 catalogue, streaming download with length/SHA-256/schema
  checks, dedicated `wordhord-lexicon` IndexedDB with atomic pointer flip, Discovery data
  card, install-from-file, GitHub host permissions and 339 specs. The real release asset
  was fetched and hash-checked.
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

- Stage 4 offline lookup and deinflection after the pack download path; NMT only after the
  §6.4 trigger.

## Explicitly Postponed

- Rust/Wasm matcher or scheduler (the `MatcherEnginePort` seam exists if benchmarks ever
  demand it).
- Any server component, account system, telemetry or multi-device sync.
