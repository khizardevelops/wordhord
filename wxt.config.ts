import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

// Phase 1: Chrome MV3 only. Firefox support arrives in Phase 3 as a lifecycle port.
export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-svelte'],
  manifest: {
    name: 'Wordhord',
    description:
      'Local-first language immersion: highlight saved vocabulary, translate selections, and review with FSRS.',
    // `offscreen` and `alarms` are deliberately absent: v1 needs neither DOM-dependent
    // background APIs nor polling.
    permissions: ['storage', 'activeTab'],
    // AnkiConnect is the only fixed-price host permission. Everything else (BYOK
    // providers) is requested per-origin via optional host permissions.
    host_permissions: ['http://127.0.0.1:8765/*'],
    optional_host_permissions: ['https://*/*'],
  },
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  hooks: {
    // WXT always emits `open_in_tab: false` for the generated options entrypoint;
    // settings are a full page, so patch it after manifest generation.
    'build:manifestGenerated': (_wxt, manifest) => {
      if (manifest.options_ui) {
        manifest.options_ui.open_in_tab = true;
      }
    },
  },
});
