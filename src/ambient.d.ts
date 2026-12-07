// Vite's `?inline` suffix returns a CSS module's text instead of injecting it.
// Plain `import './x.css'` is a side-effect import handled by the bundler.
declare module '*.css';
// A `?url` import resolves to the asset's public URL (sql.js' wasm lands next to the bundle).
declare module '*?url' {
  const url: string;
  export default url;
}
declare module '*?inline' {
  const css: string;
  export default css;
}

// Ambient declarations for Svelte 5 single-file components imported from TypeScript.
// WXT compiles `.svelte` through @sveltejs/vite-plugin-svelte; `tsc --noEmit` needs to
// know the module shape. Component props are typed at the call site by the editor
// integration; this declaration only keeps the compiler happy.
declare module '*.svelte' {
  import type { Component } from 'svelte';

  const component: Component<Record<string, unknown>, Record<string, unknown>, string>;
  export default component;
}

// Chrome's on-device Translator API is still rolling out and is not in @types/chrome.
// Declare only the surface Wordhord uses, and feature-detect it at runtime.
interface ChromeTranslatorInstance {
  translate(text: string): Promise<string>;
  destroy(): void;
}

interface ChromeTranslatorStatic {
  availability(options: {
    sourceLanguage: string;
    targetLanguage: string;
  }): Promise<'unavailable' | 'downloadable' | 'downloading' | 'available'>;
  create(options: {
    sourceLanguage: string;
    targetLanguage: string;
    monitor?: (monitor: EventTarget) => void;
  }): Promise<ChromeTranslatorInstance>;
}

interface Window {
  Translator?: ChromeTranslatorStatic;
}

interface WorkerNavigator {
  readonly userAgent?: string;
}
