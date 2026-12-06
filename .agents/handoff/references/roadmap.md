<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Roadmap

Describe the near-future direction without turning this into a backlog dump.

## Planned

- **Phase 1 acceptance** (current gate): human runs the manual script with the unpacked
  extension in Chrome stable.
- **Phase 2 — dashboard**: dedicated FSRS review, collection manager, statistics, JSON/CSV
  import-export, full glass design + GradientWaves, BYOK TTS.

## Later

- **Phase 3**: two-way Anki sync with the documented conflict rules, `.apkg` export,
  Firefox MV3 parity (event pages, no service worker).
- **Phase 4**: offline translation, gated behind an approved research memo.

## Explicitly Postponed

- Rust/Wasm matcher or scheduler (the `MatcherEnginePort` seam exists if benchmarks ever
  demand it).
- `.apkg` before Phase 3: Anki's schema is version-sensitive and silent corruption is the
  failure mode.
- Any server component, account system, telemetry or multi-device sync.
