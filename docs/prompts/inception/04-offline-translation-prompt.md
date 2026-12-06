# Phase 4 — Offline / On-Device Translation (v4)

> **Agent instructions:** Read `00-context.md` first (authoritative). Phases 1–3 are
> merged. This phase exists because the builtin Chrome `Translator` API covers Chrome
> users well, but Firefox users (post-Phase 3) and Chromium builds with the API
> disabled currently only have BYOK or the external-link fallback. The goal is a
> working offline path **for those users** — or an honest, well-reasoned decision NOT
> to build one. This prompt is deliberately structured as **research first, gated
> implementation second**: the deliverable includes a decision memo, and the human
> signs off before Part B code lands.

---

## 1. Objective

Provide dictionary-quality translation of single words and short phrases with **zero
network access**, for browsers/environments where the builtin `Translator` API is
unavailable — without bloating the extension or violating licensing.

## 2. Non-goals

Full-sentence offline machine translation of paragraphs; downloading models at runtime
without explicit user consent; any telemetry about model usage; supporting every
language (see scope gate below).

---

## Part A — Research & decision memo (STOP GATE)

**Deliverable:** `docs/OFFLINE_TRANSLATION_DECISION.md` + a verbal summary to the
human. **Do not write Part B code until the human approves the memo.**

Research questions (answer with cited sources; use web search, cite URLs):

1. **User landscape.** Which user segments actually need this? (Firefox users;
   Chromium with `Translator` unavailability for a given language pair; users who
   want zero egress even to Google's on-device downloader.) Estimate effort vs.
   how many users each fix serves — recommend whether to build at all.
2. **Option 1 — Bundled dictionary (recommended baseline).** A compact
   lemma→translations lexicon per language pair, shipped as a compressed JSON/FST
   blob (target: < 15 MB per language pair). Candidate sources:
   - Wiktionary extracts ("Wiktionary translations" dumps / Wiktextract). **Licensing:
     CC BY-SA 4.0** — document attribution requirements precisely (what must appear
     in the extension's About section and in the exported `.apkg`/JSON, if anything).
   - Kaikki/Wiktextract per-language JSONLs — verify size for the top 10 target
     languages (es, fr, de, it, pt, ja, zh, ko, ru, ar) and record MB numbers.
   - Any MIT/Apache-licensed dictionaries (e.g. dict-cc dumps have licensing
     restrictions — verify; many StarDict dictionaries are **non-redistributable**:
     do not bundle any without a license file check, and record the audit in the memo).
3. **Option 2 — On-device neural MT (Bergamot / Firefox Translations models, or
   Transformers.js + ONNX).** Record: model size per pair (~20–100 MB), load time,
   memory footprint in a content-script-adjacent context, whether it can run in a
   worker in an extension page, CSP/Wasm implications (we already have
   `wasm-unsafe-eval` only if Phase 3 added it — an MT engine would need it
   permanently, which is a real attack-surface trade to write down), and per-pair
   model availability for the top 10 languages.
4. **Option 3 — Improve the builtin path.** For Chromium: investigate
   `Translator.availability()` per language pair, model-download UX, and whether we
   can pre-trigger downloads from the options page with a clear "downloads ~X MB
   from Google" consent step. This is usually the highest value / lowest risk line
   in the memo — quantify it.
5. **Recommendation.** A ranked recommendation with effort estimates (engineer-days),
   risks, and a proposed v4 scope. Include a explicit "do nothing" option with its
   cost (BYOK + external link remain the fallback).

**Definition of done for Part A:** the memo exists, every factual claim has a URL,
sizes are real measurements (download and measure at least one Wiktextract extract),
and the human has approved a direction.

---

## Part B — Implementation (only the approved option)

Default expectation (adjust to whatever the human approves): **Option 1, bundled
lexicon**, implemented as follows.

### B1. Lexicon build pipeline

**Files:** `tools/build-lexicon.ts` (node script, run at release time, NOT in the
browser), `src/adapters/translation/offline-lexicon-translator.ts`,
`src/core/ports/LexiconPort.ts`, `docs/LICENSES.md`.

1. Script downloads/derives the per-pair lexicon (e.g. `lex-es-en.json.br`), normalizes
   entries to our `Sense[]` shape (`pos`, `glosses[]`), dedupes by lemma, and emits a
   compact keyed binary or JSON (choose after measuring decode time target < 20 ms
   for a lookup) plus a small metadata header (source, license, commit, date).
2. Lexicons are **optional downloads or bundled-by-request**: ship the extension
   small by default; the options page offers per-pair "Download offline dictionary
   (X MB)" (stores in IndexedDB blob, NOT in the zip) unless the memo concluded
   bundling is fine. Consent text states the source and license.
3. `OfflineLexiconTranslator implements TranslatorPort`: pure lookup + light
   lemmatization (suffix-stripping rules per language from Phase 1's matching
   normalize step; no heavy NLP). Multi-surface handling: match surface → lemma via
   the same normalization map used by the matcher.
4. Pipeline integration: ordering becomes BYOK → builtin → **offline lexicon** →
   external link. `providerName` shows "offline dictionary".
5. `docs/LICENSES.md`: for every bundled/downloadable asset — source URL, upstream
   commit, license, what attribution text we display (About box + dashboard Data
   page). This file is a release blocker.

### B2. Tests & acceptance

**Tests:** `offline-lexicon-translator.spec.ts` (lookup hit/miss, lemma fallback for
inflected forms, empty-pair availability), `build-lexicon.spec.ts` (node-side: dedupe,
normalization, header, size budget assertion), `pipeline-order.spec.ts` updated for
the new ordering.

**Acceptance script (manual):**

1. Fresh Firefox profile (no builtin Translator): install, download the ES lexicon
   (~size), disconnect network entirely (DevTools offline / system wifi off) → select
   a saved-word-eligible Spanish word → translation card populates from the lexicon,
   footer "offline dictionary", no network request in the log.
2. Inflected form (e.g. plural/feminine) resolves to the lemma entry.
3. About section shows correct attribution; `docs/LICENSES.md` matches shipped assets.
4. BYOK still outranks offline when configured; ordering verified in popover footer
   for all four tiers.
5. All suites, both browser builds, and the global DoD pass.

---

## 3. Failure modes (this phase)

| Failure | Behavior |
|---|---|
| Lexicon missing for pair | `isAvailable()` false → pipeline skips tier, footer reflects it |
| Lexicon corrupt / version mismatch on load | Typed error, auto-fall to next tier, options page offers re-download |
| IndexedDB quota exceeded on download | Clear message with size, nothing partially stored |
| Wiktionary extract fails to build at release time | Build script fails loudly; no placeholder blob ships |
| User on metered connection | Download prompt says size and asks consent (browser's own net-error handling not relied upon) |

## 4. Final DoD

Global DoD (context § 10) + Part A memo approved by the human + Part B acceptance
script. If the human approved "do nothing", Part A alone completes this phase — write
the memo so well that stopping is a legitimate outcome, not a failure.
