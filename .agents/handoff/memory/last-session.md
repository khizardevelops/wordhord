<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Last Session

Write a clear handoff for the next agent.

## Summary

Phase 3 was finished and merged: Part B (`.apkg` export) as `888a8e5`, Part C (Firefox MV3
parity) as `e2ec774`, both merged into `main` at `e912554`. Working branch is now
`phase-4-offline-translation`, created from that merge.

Phase 4 Part A (research only, per the phase pack) produced
`docs/OFFLINE_TRANSLATION_DECISION.md`. It is the deliverable and it is **awaiting human
sign-off**; the prompt pack makes Part B a hard stop gate, so no offline code exists yet.

## What the memo decided (and why)

- Three workstreams: **C** make Chrome's builtin `Translator` honest (availability states,
  `downloadprogress`, consent, 1.5–2 d); **B** opt-in per-pair dictionary + example-sentence
  pack (~10 d for es↔en); **A** on-device NMT via Mozilla's Bergamot wasm + MPL-2.0 models
  (~34 MB/direction, 10–14 d, deferred).
- Recommendation: **C then B**. Wordhord translates a word and shows POS-tagged senses plus
  an example; that is a dictionary's output shape, not MT's.
- Firefox's own translation is **unreachable from a WebExtension** (chrome-privileged, no
  API), so "use Mozilla's translation" can only mean shipping Bergamot ourselves.
- Measured, not guessed: es→en glossary = 22,818 lemmas, 0.71 MB gzip, 53.7 % of the top-1k
  Spanish words; en→es on 59 % of the English dump = 47,471 lemmas, 0.70 MB gzip, 82.1 % of
  the top-1k English words; 18,638 Spanish lemmas carry a Wikimedia example sentence;
  Tatoeba's `spa` + `spa-eng` files are 9.55 MB + 1.76 MB bz2 under CC BY 2.0 FR.
- Licenses: Wiktionary CC BY-SA 4.0 + GFDL, Wiktextract MIT, Tatoeba CC BY 2.0 FR, Bergamot
  and the Firefox models MPL-2.0. FreeDict rejected (GPL-2.0-or-later); Yomitan's rule tables
  must not be copied (GPL-3.0) — write our own deinflection data.

## Data on disk (git-ignored, reusable)

`.cache/lexicon/`: `es-extract.jsonl.gz` (103 MB, the Spanish Wiktionary extract),
`en-kaikki.jsonl` (~2.0 GB of the 3.4 GB English dump; the download is resumable from
`https://kaikki.org/dictionary/English/kaikki.org-dictionary-English.jsonl`), `models.json`
(Firefox model registry), `es-en-sample.json` (the built es→en glossary), `es_50k.txt` /
`en_50k.txt` (frequency lists used for the coverage numbers). The probe scripts were throwaway
`node -e` one-liners; §5.2 of the memo specifies the real pipeline.

## Verified

- `bun run test` 29 files / 256 specs, `bun run typecheck`, `bun run lint`.
- `bun run build:chrome`, `bun run build:firefox`, `bun run zip:firefox`.
- `.cache/e2e.mjs` 35/35 and `.cache/e2e-dashboard.mjs` 31/31 on the Chrome build.

## Tried But Did Not Finish

- The full English→Spanish measurement (would replace §3.2's 59 % figures with a full-dump
  number; the recommendation does not change).
- Never loaded `.output/firefox-mv3` in a real Firefox; no real Anki import of an exported
  `.apkg`; no live Groq verification in this session.
