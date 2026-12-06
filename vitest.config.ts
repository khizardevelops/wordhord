import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  // Lets specs mount real Svelte components (the content-script popover).
  plugins: [svelte()],
  resolve: {
    // Svelte must resolve to its browser build so component tests can mount.
    conditions: ['browser', 'development'],
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    include: ['src/**/*.spec.ts'],
    // Node is the default; DOM-dependent specs opt in with a
    // `@vitest-environment jsdom` docblock at the top of the file.
    environment: 'node',
    restoreMocks: true,
    // Process CSS so `?inline` imports (the shadow-root theme) return real text.
    css: true,
    coverage: {
      provider: 'v8',
      reporter: ['text'],
      include: ['src/**/*.{ts,svelte}'],
      exclude: ['src/**/*.spec.ts', 'src/**/*.d.ts'],
    },
  },
});
