<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Last Session

Write a clear handoff for the next agent.

## Summary

Stage 1 was committed as `bf868a7` on `phase-4-builtin-honesty`, then work moved to
`phase-4-lexicon-pipeline` and Stage 2 shipped the lexicon pack format, build pipeline and
the full `es→en` pack.

### Stage 1 (committed)

- AGPL-3.0-only: `LICENSE`, `package.json`, README and the full audit in `docs/LICENSES.md`.
- Solution C in Settings: availability states, consent, real download progress/cancel, an
  offline-dictionary anchor, and a typed refusal so a page lookup never silently downloads.
- Groq "Could not reach Groq" was a transient drop: the live key then listed five models.
  `listProviderModels` retries once after 500 ms inside the same 15 s deadline (BUG-010).
- Verified before committing: 285 specs, both builds, `.cache/e2e.mjs` 44/44.

### Stage 2 — pack pipeline (this branch)

- `src/core/lexicon/pack.ts` (+ `pack.spec.ts`): schema 1, NFC-lowercased keys, POS/sense
  groups, deduped English glosses in source order, Spanish examples only where the source
  attaches them to a translated sense, deterministic finalize/serialize.
- `scripts/build-lexicon.ts` (+ `bun run build:lexicon`): streams Kaikki JSONL (`.gz` or
  plain), filters `lang_code` equal to the first half of `--pair`, emits gzip -9, a
  `.meta.json` manifest, `NOTICE`, source/pack SHA-256s and counts. Flags: `--input`,
  `--pair`, `--out`, `--meta`, `--notice`, `--built`, `--retrieved`, `--source-name`,
  `--source-url`, `--limit`, `--raw`.
- `packs/es-en.json.gz`: 647,090 B gzip (4,251,477 B JSON), 22,813 headwords / 22,692
  lowercased lemmas / 27,651 senses / 33,825 glosses / 4,667 examples; pack sha256
  `f2e2d950e19c65e8d0c5b1ece1af10139de0f1b29e441e6580475cb2bde70e8b`; source sha256
  `0a7a02456ecf34dd3419e0d5adf4f18da5531487dde31829d126afe86eade861`.
- `packs/es-en.meta.json`, `packs/NOTICE`, `packs/README.md`, and a "Shipped packs" section
  in `docs/LICENSES.md`.

## Verified

- `bun run typecheck` clean.
- `bun run lint` clean.
- `bun run test`: 32 files / **292 specs** (7 new for the pack builder).
- `bun run build:chrome` and `bun run build:firefox`: both green, 1.61 MB total.
- Pack round-trip: gzip loads, counts recomputed from `lemmas`, keys sorted and lowercase,
  `gato`/`banco`/`tener`/multi-word samples inspected, no empty gloss groups.
- Cross-check against the 2.02 MB research sample: the shipped pack is the stricter Spanish
  set. The memo's 22,818 included five non-Spanish (`gl`, `arn`, `mul`) headwords and one
  mojibake key; the pack filters `lang_code === 'es'`.

## Notes / gotchas

- The build is reproducible for a fixed input and `--built`; rebuilding changes the gzip
  hash, so update `docs/LICENSES.md` and the release manifest together.
- `packs/` is committed; the raw 4.25 MB JSON is not (use `--raw` locally). `.cache/lexicon/`
  holds the 103 MB source extract and is gitignored.
- Deinflection is the Stage 4 runtime tier, not Stage 2; the Yomitan tables still need
  adapting then.
- Chrome 158 disabled the unpacked dev extension when developer mode was off after an HMR
  rebuild. Re-open `chrome://extensions`, enable Developer mode, and the card re-enables.
- `.cache/e2e.mjs` is gitignored; it was 44/44 before the Stage 2 script/pack changes, which
  do not touch the extension runtime.

## Next Steps

1. Commit Stage 2, branch `phase-4-offline-packs`, and implement Stage 3: GitHub Releases
   manifest, IndexedDB blob + pointer, SHA-256 verification, quota/corruption/offline-install
   handling, and the Settings "Discovery data" card.
2. Human acceptance items in `tasks.md` (visual Chrome/Firefox, real Anki, live Anki) are
   still open; live Groq was verified.
3. Stage 4 adds the offline lookup tier, Yomitan-adapted deinflection and the preference
   switch. Do not start Bergamot (Option A) without the §6.4 trigger.
