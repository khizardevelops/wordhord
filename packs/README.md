# Offline dictionary packs

These are data artifacts, not extension source. They are built from Wiktionary
via Kaikki/Wiktextract and distributed under **CC BY-SA 4.0**; Wordhord's code
stays **AGPL-3.0-only**. Each pack ships with `NOTICE` and a `.meta.json`
release manifest. Packs are published on GitHub Releases and downloaded by the
options page; they are not embedded in the extension zip.

## Files

- `es-en.json.gz` — gzip JSON, schema 1.
- `es-en.meta.json` — header, counts, source pin and the gzip SHA-256.
- `manifest.json` — release catalogue read by the options page: pair, version,
  file, bytes, SHA-256, schema and licenses.
- `NOTICE` — attribution, license and change statement for the current build.

## Format

```json
{
  "schema": 1,
  "pair": "es-en",
  "built": "2026-12-08",
  "source": "Kaikki Spanish extract (Wiktionary, Wiktextract)",
  "license": "CC BY-SA 4.0",
  "attribution": "Dictionary data derived from Wiktionary, ...",
  "sources": [
    {
      "name": "Kaikki Spanish extract (Wiktionary, Wiktextract)",
      "url": "https://kaikki.org/dictionary/downloads/es/es-extract.jsonl.gz",
      "bytes": 103226090,
      "sha256": "0a7a...e861",
      "retrieved": "2026-12-07"
    }
  ],
  "counts": { "headwords": 22813, "lemmas": 22692, "senses": 27651, "glosses": 33825 },
  "lemmas": {
    "banco": [
      { "pos": "noun", "glosses": ["bank"], "examples": [{ "es": "¿Hay un banco cerca?" }] },
      { "pos": "noun", "glosses": ["bench"] }
    ]
  }
}
```

- Keys are NFC-lowercased lemmas; multi-word headwords are preserved.
- Each value is an array of sense groups for that lemma; `pos` is the
  Wiktionary part-of-speech code.
- `glosses` are English translations in source order, deduplicated.
- `examples` hold the Spanish sentence and an English translation only when the
  source has one; never invent one.

## Rebuild

```sh
bun run build:lexicon \
  --input .cache/lexicon/es-extract.jsonl.gz \
  --built 2026-12-08 \
  --retrieved 2026-12-07
```

The input is the Kaikki Spanish extract:
<https://kaikki.org/dictionary/downloads/es/es-extract.jsonl.gz> (103,226,090 B).
The script writes the pack, its `.meta.json`, `NOTICE`, and upserts
`manifest.json`, and prints the counts plus both hashes. It is deterministic
for a fixed input and `--built` date. `--pair fr-en --source-url ...` builds
another pair from the same schema; the source is filtered on `lang_code` equal
to the first half of `--pair`.

## Release

Upload `manifest.json`, the `.json.gz`, `.meta.json`, and `NOTICE` to a
`packs-v1` release. The options page reads the manifest from
`https://github.com/khizardevelops/wordhord/releases/download/packs-v1/manifest.json`,
downloads the gzip, verifies the SHA-256, and stores it in IndexedDB. A rebuild
that changes the content must bump `--built` and the manifest hash together.
