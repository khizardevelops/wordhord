# Wordhord — Agent Build Prompt Pack

Four scoped, acceptance-tested prompts that turn the original single mega-spec into a
build plan an AI coding agent can actually execute, incorporating the review decisions:
Chrome-only MVP, pure-JS matcher (Rust/Wasm dropped), `ts-fsrs` for scheduling,
lemma+pos card identity (homographs stay separate), core glass tokens in v1, and a
BYOK layer (OpenAI-compatible endpoints: OpenRouter, DeepSeek, OpenAI, self-hosted)
for translation and TTS.

## The files, in order

| File | What it produces |
|---|---|
| [00-context.md](00-context.md) | Shared context the agent loads with every phase: data model, ports, BYOK rules, security, perf budgets, glass tokens, global Definition of Done |
| [01-mvp-prompt.md](01-mvp-prompt.md) | Phase 1 — Chrome MV3 MVP: domain + FSRS, JS Aho-Corasick, zero-mutation highlights, Shadow DOM popover, inline review, one-way AnkiConnect push, BYOK translation, popup + options |
| [02-dashboard-prompt.md](02-dashboard-prompt.md) | Phase 2 — Dashboard: dedicated FSRS review, collection manager, statistics, JSON/CSV import-export, full glass design + GradientWaves, BYOK TTS |
| [03-anki-sync-firefox-prompt.md](03-anki-sync-firefox-prompt.md) | Phase 3 — Two-way Anki sync (conflict rules specified), `.apkg` export, Firefox MV3 parity |
| [04-offline-translation-prompt.md](04-offline-translation-prompt.md) | Phase 4 — Offline translation: research memo with a stop-gate, then (only if approved) bundled licensed lexicon |

## How to drive the agent

1. Give the agent **one phase at a time**, always attaching `00-context.md` together
   with the phase file. Example kickoff message:
   > "Read `00-context.md` and `01-mvp-prompt.md`. Build Phase 1. Follow the
   > milestones in order, commit per milestone, and finish with the acceptance script
   > results in your report."
2. Do not let it skip ahead: each phase ends with "do not proceed until the human
   accepts".
3. Watch the two hard gates: Phase 4's Part A (decision memo) requires your approval
   before any implementation, and every phase's acceptance script requires real
   manual runs by you — the agent reports results, you confirm them.
4. If the agent proposes changing the data model or message protocol, require a
   written diff against `00-context.md` § 4–6 before saying yes. Those sections are
   the contract; everything else is negotiable.
5. Keep `docs/VERSIONS.md`, `docs/BROWSER_DIFFERENCES.md` (Phase 3) and
   `docs/LICENSES.md` (Phase 4) as living release blockers, not afterthoughts.

## Decision record (why the spec differs from the original)

- **Rust/Wasm matcher and FSRS dropped.** `ts-fsrs` covers scheduling; matching is
  pure TS behind `MatcherEnginePort` so a Rust adapter can slot in later if
  benchmarks ever demand it.
- **`offscreen` and `alarms` removed from v1 permissions.** `offscreen` was never
  justified (no Wasm, no DOM needs in the background in v1); polling arrives with
  Phase 3 sync, where alarms are actually needed.
- **Card identity is (profile, lemma, pos)** so "bank (noun)" and "bank (verb)" never
  collide in matching, dedup, or the Anki `Front` field.
- **Chrome-only until Phase 3**, because Firefox MV3's event pages (no service
  worker, no `chrome.offscreen`) are a lifecycle port, not a build-target flag.
- **`.apkg` deferred to Phase 3** with a validated-schema + stable-GUID requirement,
  because Anki's schema is version-sensitive and silent corruption is the failure mode.
- **Two-way sync gets explicit conflict rules** (latest review timestamp wins; Anki
  wins ties) instead of "periodically query cardsInfo" — that naive loop silently
  fights in-browser reviews.
- **BYOK first-class**: keys in `chrome.storage.local` only, per-origin optional host
  permissions, background-only egress, typed error states, OpenAI-compatible
  endpoints (OpenRouter / DeepSeek / OpenAI / custom) for translation (Phase 1) and
  TTS (Phase 2).
