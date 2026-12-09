import { describe, expect, it } from 'vitest';
import {
  findPack,
  manifestUrl,
  packUrl,
  parsePackManifest,
  PackManifestError,
  type PackManifestEntry,
} from './manifest';

const sha256 = 'f2e2d950e19c65e8d0c5b1ece1af10139de0f1b29e441e6580475cb2bde70e8b';

function entry(overrides: Partial<PackManifestEntry> = {}): PackManifestEntry {
  return {
    pair: 'es-en',
    version: '2026-12-08',
    file: 'es-en.json.gz',
    bytes: 647090,
    sha256,
    schema: 1,
    lemmaCount: 22692,
    headwordCount: 22813,
    built: '2026-12-08',
    license: 'CC BY-SA 4.0',
    ...overrides,
  };
}

function manifest(overrides: Record<string, unknown> = {}) {
  return { schema: 1, packs: [entry()], ...overrides };
}

describe('parsePackManifest', () => {
  it('accepts a valid catalogue', () => {
    const parsed = parsePackManifest(manifest());
    expect(parsed.schema).toBe(1);
    expect(parsed.packs).toHaveLength(1);
    expect(parsed.packs[0]?.pair).toBe('es-en');
    expect(parsed.packs[0]?.headwordCount).toBe(22813);
  });

  it('accepts an optional absolute URL and no headword count', () => {
    const parsed = parsePackManifest(
      manifest({
        packs: [
          entry({
            url: 'https://mirror.example/es-en.json.gz',
            headwordCount: undefined,
          }),
        ],
      }),
    );
    expect(parsed.packs[0]?.url).toBe('https://mirror.example/es-en.json.gz');
    expect(parsed.packs[0]?.headwordCount).toBeUndefined();
  });

  it('normalises the checksum to lower case', () => {
    const parsed = parsePackManifest(
      manifest({ packs: [entry({ sha256: sha256.toUpperCase() })] }),
    );
    expect(parsed.packs[0]?.sha256).toBe(sha256);
  });

  it('rejects a newer catalogue schema', () => {
    expect(() => parsePackManifest(manifest({ schema: 2 }))).toThrow(PackManifestError);
    expect(() => parsePackManifest(manifest({ schema: 2 }))).toThrow(/manifest\.schema is 2/);
  });

  it('rejects a newer pack schema', () => {
    expect(() => parsePackManifest(manifest({ packs: [entry({ schema: 2 })] }))).toThrow(/schema/);
  });

  it('rejects duplicate pairs', () => {
    expect(() =>
      parsePackManifest(manifest({ packs: [entry(), entry({ file: 'es-en-copy.json.gz' })] })),
    ).toThrow(/more than once/);
  });

  it('rejects an unsafe file name', () => {
    expect(() =>
      parsePackManifest(manifest({ packs: [entry({ file: '../es-en.json.gz' })] })),
    ).toThrow(/plain file name/);
  });

  it('rejects non-http mirror URLs', () => {
    expect(() =>
      parsePackManifest(manifest({ packs: [entry({ url: 'file:///etc/passwd' })] })),
    ).toThrow(/http\(s\)/);
  });

  it('rejects a bad checksum', () => {
    expect(() => parsePackManifest(manifest({ packs: [entry({ sha256: 'nope' })] }))).toThrow(
      /64 hex/,
    );
  });

  it('rejects a zero byte count', () => {
    expect(() => parsePackManifest(manifest({ packs: [entry({ bytes: 0 })] }))).toThrow(/integer/);
  });

  it('rejects a missing packs array', () => {
    expect(() => parsePackManifest({ schema: 1 })).toThrow(/packs/);
  });

  it('rejects a malformed pair', () => {
    expect(() => parsePackManifest(manifest({ packs: [entry({ pair: 'es-en-extra!' })] }))).toThrow(
      /es-en/,
    );
  });
});

describe('URL helpers', () => {
  const base = 'https://github.com/khizardevelops/wordhord/releases/download/packs-v1';

  it('joins the catalogue URL', () => {
    expect(manifestUrl(base)).toBe(`${base}/manifest.json`);
    expect(manifestUrl(`${base}/`)).toBe(`${base}/manifest.json`);
  });

  it('joins a pack URL', () => {
    expect(packUrl(base, entry())).toBe(`${base}/es-en.json.gz`);
  });

  it('prefers an absolute mirror URL', () => {
    expect(packUrl(base, entry({ url: 'https://mirror.example/es-en.json.gz' }))).toBe(
      'https://mirror.example/es-en.json.gz',
    );
  });

  it('finds a pack by pair', () => {
    const parsed = parsePackManifest(manifest());
    expect(findPack(parsed, 'es-en')?.file).toBe('es-en.json.gz');
    expect(findPack(parsed, 'fr-en')).toBeUndefined();
  });
});
