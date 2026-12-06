import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Architecture guard (context § 3): `src/core/**` is the hexagon centre and must not
 * know about the browser, WXT, Dexie, Svelte, or anything under adapters/entrypoints.
 */

const CORE_DIR = join(import.meta.dirname, '..', 'core');

const FORBIDDEN_IMPORTS = [
  /^chrome$/,
  /^chrome\//,
  /^wxt/,
  /^dexie/,
  /^svelte/,
  /^@wxt-dev\//,
  /adapters\//,
  /entrypoints\//,
  /^\.\.\/\.\.\/adapters/,
  /^\.\.\/\.\.\/entrypoints/,
];

function collectFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...collectFiles(full));
    } else if (entry.endsWith('.ts') && !entry.endsWith('.spec.ts')) {
      files.push(full);
    }
  }
  return files;
}

const IMPORT_PATTERN = /(?:^|\n)\s*(?:import|export)[\s\S]*?from\s+['"]([^'"]+)['"]/g;

function importsOf(source: string): string[] {
  const found: string[] = [];
  for (const match of source.matchAll(IMPORT_PATTERN)) {
    const specifier = match[1];
    if (specifier !== undefined) {
      found.push(specifier);
    }
  }
  return found;
}

describe('core architecture', () => {
  const files = collectFiles(CORE_DIR);

  it('finds core source files to check', () => {
    expect(files.length).toBeGreaterThan(5);
  });

  it('keeps the hexagon centre free of framework and adapter imports', () => {
    const violations: string[] = [];

    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      for (const specifier of importsOf(source)) {
        if (FORBIDDEN_IMPORTS.some((pattern) => pattern.test(specifier))) {
          violations.push(`${file.replace(CORE_DIR, 'src/core')} -> ${specifier}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
