import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Cross-browser guard (Phase 3 Part C): Firefox MV3 runs the background as an event page,
 * so anything that only exists in a Chromium service worker is a silent Firefox breakage.
 * Modules reach the extension API through `shared/browser.ts` instead of poking globals, and
 * the one CSP wasm allowance stays scoped to the pages that need it.
 */

const SRC_DIR = import.meta.dirname;

/** APIs that Chrome has and Firefox does not (or that need a Chromium-only worker). */
const CHROMIUM_ONLY_APIS = [
  /chrome\.offscreen/, // no offscreen documents on Firefox
  /chrome\.runtime\.getBackgroundPage/, // MV3 replacement is messaging
  /\bchrome\.serviceWorker\b/, // event pages have no worker object
  /\bchrome\.runtime\.getContexts\b/, // Chromium-only helper
  /\bchrome\.scripting\./, // unused; content scripts are declared statically
];

/** The extension API must be resolved through the shim, not re-implemented per module. */
const RAW_API_ACCESS = /(?<!type )\bchrome\.(runtime|storage|alarms|tabs|permissions|action)\b/;

const SHIM_BOUNDARIES = new Set([
  join(SRC_DIR, 'shared', 'browser.ts'),
  join(SRC_DIR, 'adapters', 'persistence', 'db.ts'),
]);

function collectSources(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...collectSources(full));
    } else if (
      (entry.endsWith('.ts') || entry.endsWith('.svelte')) &&
      !entry.endsWith('.spec.ts')
    ) {
      files.push(full);
    }
  }
  return files;
}

describe('cross-browser compatibility', () => {
  const files = collectSources(SRC_DIR);

  it('finds source files to scan', () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it('never uses Chromium-only extension APIs', () => {
    const violations: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      for (const pattern of CHROMIUM_ONLY_APIS) {
        if (pattern.test(source)) violations.push(`${file.replace(SRC_DIR, 'src')} -> ${pattern}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('reaches the extension API only through the shared shim', () => {
    const violations: string[] = [];
    for (const file of files) {
      if (SHIM_BOUNDARIES.has(file)) continue;
      const source = readFileSync(file, 'utf8');
      // Called methods, the shim itself, and type-only uses such as `chrome.runtime.MessageSender`.
      for (const line of source.split('\n')) {
        const trimmed = line.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) continue;
        if (!RAW_API_ACCESS.test(line)) continue;
        if (line.includes('extensionApi()')) continue;
        if (/MessageSender|\btypeof chrome\b|:\s*typeof chrome/.test(line)) continue;
        violations.push(`${file.replace(SRC_DIR, 'src')}: ${line.trim()}`);
      }
    }
    expect(violations).toEqual([]);
  });
});
