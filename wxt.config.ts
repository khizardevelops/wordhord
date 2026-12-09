import { join } from 'node:path';
import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';
import { createDevChromeRunner, findBundledChrome } from './wxt.dev-runner';

// Dev mode needs a browser that can load an unpacked build: branded Chrome 137+ ignores
// `--load-extension`, so `bun run dev` drives the Chrome for Testing build installed by
// `bun run dev:browser` when it is present.
const chromeBinary = findBundledChrome();

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-svelte'],
  // Chrome MV3 and Firefox MV3 (event page, not a service worker) are both first-class
  // targets from Phase 3 Part C on; `bun run build:chrome` / `build:firefox` build either,
  // and `bun run zip:firefox` produces the AMO-uploadable archive.
  manifestVersion: 3,
  manifest: {
    name: 'Wordhord',
    description:
      'Local-first language immersion: highlight saved vocabulary, translate selections, and review with FSRS.',
    // `alarms` drives Phase 3's adaptive Anki polling. `offscreen` stays absent:
    // speechSynthesis runs in the requesting page, not the service worker.
    permissions: ['storage', 'activeTab', 'alarms'],
    // Chrome's default extension CSP omits 'wasm-unsafe-eval', so sql.js (used by the
    // on-demand .apkg export on the dashboard) cannot instantiate its wasm module.
    // 'wasm-unsafe-eval' permits WebAssembly without allowing string-to-JS eval.
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
    },
    // AnkiConnect is the only fixed localhost permission. GitHub hosts serve the
    // separately versioned offline dictionary packs; BYOK providers are still requested
    // per-origin via optional host permissions.
    host_permissions: [
      'http://127.0.0.1:8765/*',
      'https://github.com/*',
      'https://objects.githubusercontent.com/*',
      'https://release-assets.githubusercontent.com/*',
    ],
    optional_host_permissions: ['https://*/*'],
  },
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  hooks: {
    'config:resolved': (wxt) => {
      if (!chromeBinary) {
        return;
      }
      wxt.runner = createDevChromeRunner({
        binary: chromeBinary,
        outDir: wxt.config.outDir,
        profileDir: join(process.cwd(), '.cache', 'dev-profile'),
      });
    },
    // WXT always emits `open_in_tab: false` for the generated options entrypoint;
    // settings are a full page, so patch it after manifest generation.
    'build:manifestGenerated': (_wxt, manifest) => {
      if (manifest.options_ui) {
        manifest.options_ui.open_in_tab = true;
      }
    },
  },
});
