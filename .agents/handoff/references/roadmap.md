<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Roadmap

Describe the near-future direction without turning this into a backlog dump.

## Planned

- **Phase 4 — offline translation**: Part A (decision memo) exists on
  `phase-4-offline-translation` and awaits human sign-off. Implementation is gated; the memo
  recommends making Chrome's builtin path honest (C), then per-pair dictionary packs (B), and
  deferring on-device NMT (A).
- **Human acceptance of Phases 1–3**: real Anki import/sync, live BYOK providers, installed
  voices, Firefox loading, and visual review of the glass UI and phrase selection.

## Done

- **Phase 1 — Chrome MV3 MVP** (`phase-1-mvp`): scan/highlight, Shadow DOM popover,
  translate/save, builtin + BYOK translation, FSRS review.
- **Phase 2 — dashboard** (`phase-2-dashboard`): review, collection, statistics, data tools,
  BYOK TTS, glass design system.
- **Phase 3 — Anki and Firefox parity**: two-way sync, `.apkg` export, Firefox MV3 build.
- **Post-Phase-3 UI/product work**: "Glass on Solid" redesign, real model pickers, and
  modifier-driven multi-word selection with saved-phrase expansion.

## Later

- Any further Phase 4 tier (dictionary packs, then NMT) only after the memo is approved.

## Explicitly Postponed

- Rust/Wasm matcher or scheduler (the `MatcherEnginePort` seam exists if benchmarks ever
  demand it).
- Any server component, account system, telemetry or multi-device sync.
