import { createHash } from 'node:crypto';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { createGunzip, gzipSync } from 'node:zlib';
import {
  MANIFEST_SCHEMA,
  parsePackManifest,
  type PackManifest,
  type PackManifestEntry,
} from '../src/core/lexicon/manifest';
import {
  PACK_ATTRIBUTION,
  PACK_LICENSE,
  addSourceEntry,
  createPackBuilder,
  finalizePack,
  serializePack,
  type PackSource,
  type SourceEntry,
} from '../src/core/lexicon/pack';

const LANGUAGE_NAMES: Record<string, string> = {
  es: 'Spanish',
  en: 'English',
  fr: 'French',
  de: 'German',
  it: 'Italian',
  pt: 'Portuguese',
  ru: 'Russian',
  ja: 'Japanese',
  zh: 'Chinese',
  ko: 'Korean',
  ar: 'Arabic',
};

interface Options {
  input: string;
  out: string;
  meta: string;
  notice: string;
  manifest: string;
  pair: string;
  built: string;
  sourceName: string;
  sourceUrl: string;
  retrieved: string;
  sourceLang: string;
  targetLang: string;
  limit?: number;
  raw: boolean;
}

function readArg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return undefined;
  const value = process.argv[index + 1];
  return value && !value.startsWith('--') ? value : undefined;
}

function readFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

function fail(message: string): never {
  console.error(`build-lexicon: ${message}`);
  process.exit(2);
}

function parseOptions(): Options {
  const input = readArg('input');
  if (!input) fail('--input <kaikki.jsonl[.gz]> is required');
  if (!existsSync(input)) fail(`input not found: ${input}`);

  const pair = readArg('pair') ?? 'es-en';
  const [sourceLang, targetLang] = pair.split('-');
  if (!sourceLang || !targetLang) fail(`--pair must look like es-en, got ${pair}`);

  const out = readArg('out') ?? join('packs', `${pair}.json.gz`);
  const meta = readArg('meta') ?? join(dirname(out), `${pair}.meta.json`);
  const notice = readArg('notice') ?? join(dirname(out), 'NOTICE');
  const manifest = readArg('manifest') ?? join(dirname(out), 'manifest.json');
  const today = new Date().toISOString().slice(0, 10);
  const limitRaw = readArg('limit');
  const limit = limitRaw === undefined ? undefined : Number(limitRaw);
  if (limit !== undefined && (!Number.isInteger(limit) || limit <= 0)) {
    fail(`--limit must be a positive integer, got ${limitRaw}`);
  }

  return {
    input,
    out,
    meta,
    notice,
    manifest,
    pair,
    built: readArg('built') ?? today,
    sourceName:
      readArg('source-name') ??
      `Kaikki ${LANGUAGE_NAMES[sourceLang] ?? sourceLang.toUpperCase()} extract (Wiktionary, Wiktextract)`,
    sourceUrl:
      readArg('source-url') ??
      `https://kaikki.org/dictionary/downloads/${sourceLang}/${sourceLang}-extract.jsonl.gz`,
    retrieved: readArg('retrieved') ?? statSync(input).mtime.toISOString().slice(0, 10),
    sourceLang,
    targetLang,
    limit,
    raw: readFlag('raw'),
  };
}

async function sha256File(path: string): Promise<string> {
  const hash = createHash('sha256');
  await new Promise<void>((resolve, reject) => {
    createReadStream(path)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve())
      .on('error', reject);
  });
  return hash.digest('hex');
}

function noticeFor(
  pack: ReturnType<typeof finalizePack>,
  packSha256: string,
  file: string,
  rawBytes: number,
  gzBytes: number,
): string {
  const source = pack.sources[0];
  return `Wordhord offline dictionary pack: ${pack.pair}

File: ${file}
Version: ${pack.built}
Schema: ${pack.schema}
License: ${pack.license}

Source: ${source?.name ?? pack.source}
URL: ${source?.url ?? '(not recorded)'}
Retrieved: ${source?.retrieved ?? '(not recorded)'}
Source bytes: ${source?.bytes ?? '(not recorded)'}
Source SHA-256: ${source?.sha256 ?? '(not recorded)'}

Pack contents: ${pack.counts.headwords} headwords, ${pack.counts.lemmas} lemmas,
${pack.counts.senses} senses, ${pack.counts.glosses} glosses
Pack bytes: ${gzBytes} (gzip), ${rawBytes} (JSON)
Pack SHA-256: ${packSha256}

${pack.attribution}

Wiktionary text is also available under the GFDL; see
https://dumps.wikimedia.org/legal.html and
https://creativecommons.org/licenses/by-sa/4.0/.

This pack is a data file distributed under ${pack.license}, independent of
Wordhord's source code, which is licensed AGPL-3.0-only.
`;
}

function upsertManifest(path: string, entry: PackManifestEntry): void {
  let manifest: PackManifest = { schema: MANIFEST_SCHEMA, packs: [] };
  if (existsSync(path)) {
    try {
      manifest = parsePackManifest(JSON.parse(readFileSync(path, 'utf8')));
    } catch (cause) {
      fail(`could not read ${path}: ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }
  manifest.packs = [...manifest.packs.filter((pack) => pack.pair !== entry.pair), entry].sort(
    (a, b) => a.pair.localeCompare(b.pair),
  );
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
}

async function main(): Promise<void> {
  const options = parseOptions();
  const sourceBytes = statSync(options.input).size;
  const sourceSha256 = await sha256File(options.input);
  const head: PackSource = {
    name: options.sourceName,
    url: options.sourceUrl,
    bytes: sourceBytes,
    sha256: sourceSha256,
    retrieved: options.retrieved,
  };

  const builder = createPackBuilder();
  const stream = createReadStream(options.input);
  const input = options.input.endsWith('.gz') ? stream.pipe(createGunzip()) : stream;
  const lines = createInterface({ input, crlfDelay: Infinity });

  let sourceLines = 0;
  let malformed = 0;
  let kept = 0;
  for await (const line of lines) {
    sourceLines += 1;
    let entry: SourceEntry;
    try {
      entry = JSON.parse(line) as SourceEntry;
    } catch {
      malformed += 1;
      continue;
    }
    if (entry.lang_code !== options.sourceLang) continue;
    if (addSourceEntry(builder, entry, options.targetLang)) kept += 1;
    if (options.limit !== undefined && kept >= options.limit) break;
    if (sourceLines % 200_000 === 0) {
      console.error(
        `  ${sourceLines.toLocaleString()} lines · ${kept.toLocaleString()} entries kept`,
      );
    }
  }

  const pack = finalizePack(builder, {
    pair: options.pair,
    built: options.built,
    source: options.sourceName,
    license: PACK_LICENSE,
    attribution: PACK_ATTRIBUTION,
    sources: [head],
  });
  const json = serializePack(pack);
  const compressed = gzipSync(Buffer.from(json, 'utf8'), { level: 9 });
  const packSha256 = createHash('sha256').update(compressed).digest('hex');

  mkdirSync(dirname(options.out), { recursive: true });
  writeFileSync(options.out, compressed);
  writeFileSync(
    options.meta,
    `${JSON.stringify(
      {
        schema: pack.schema,
        pair: pack.pair,
        built: pack.built,
        source: pack.source,
        license: pack.license,
        attribution: pack.attribution,
        sources: pack.sources,
        counts: pack.counts,
        pack: {
          file: basename(options.out),
          schema: pack.schema,
          version: pack.built,
          bytes: compressed.length,
          rawBytes: Buffer.byteLength(json, 'utf8'),
          sha256: packSha256,
        },
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(
    options.notice,
    noticeFor(
      pack,
      packSha256,
      basename(options.out),
      Buffer.byteLength(json, 'utf8'),
      compressed.length,
    ),
  );
  upsertManifest(options.manifest, {
    pair: pack.pair,
    version: pack.built,
    file: basename(options.out),
    bytes: compressed.length,
    sha256: packSha256,
    schema: pack.schema,
    lemmaCount: pack.counts.lemmas,
    headwordCount: pack.counts.headwords,
    built: pack.built,
    license: pack.license,
  });
  if (options.raw) {
    writeFileSync(options.out.replace(/\.gz$/, ''), json);
  }

  process.stdout.write(
    `${JSON.stringify(
      {
        pair: options.pair,
        out: options.out,
        manifest: options.manifest,
        sourceLines,
        malformed,
        kept,
        counts: pack.counts,
        rawBytes: Buffer.byteLength(json, 'utf8'),
        gzBytes: compressed.length,
        sha256: packSha256,
        sourceSha256,
      },
      null,
      2,
    )}\n`,
  );
}

await main();
