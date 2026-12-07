import { mount, unmount } from 'svelte';
import themeCss from '../../ui/theme.css?inline';
import Overlay from './overlay/Overlay.svelte';
import type { OverlayActions, OverlayModel } from './overlay/overlay-types';

export interface ContentOverlay {
  apply(model: OverlayModel): void;
  focus(): void;
  contains(node: Node | null): boolean;
  destroy(): void;
}

interface OverlayExports {
  apply(model: OverlayModel): void;
  focusPopover(): void;
}

/**
 * The popover lives in its own Shadow DOM so host page CSS cannot leak in and the glass
 * styles cannot leak out. Tailwind is injected as text (`?inline`) rather than relying on
 * the page's stylesheets, which never apply inside a shadow root.
 */
export function createOverlay(actions: OverlayActions): ContentOverlay {
  const host = document.createElement('div');
  host.id = 'wordhord-overlay-host';
  host.setAttribute('aria-live', 'polite');
  document.documentElement.appendChild(host);

  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = themeCss;
  shadow.appendChild(style);

  const container = document.createElement('div');
  // Custom properties defined on `:root`/`html` cannot match inside a shadow tree, so the
  // wrapper carries the palette class and the resolved theme itself.
  container.className = 'wh-theme';
  const darkQuery = window.matchMedia?.('(prefers-color-scheme: dark)') ?? null;
  const syncTheme = (): void => {
    container.dataset.theme = darkQuery?.matches ? 'dark' : 'light';
  };
  syncTheme();
  darkQuery?.addEventListener?.('change', syncTheme);
  shadow.appendChild(container);

  const component = mount(Overlay, {
    target: container,
    props: { actions },
  }) as unknown as OverlayExports;

  return {
    apply: (model) => component.apply(model),
    focus: () => component.focusPopover(),
    // `composedPath()` also yields Window/ShadowRoot, which are not Nodes.
    contains: (node) => node instanceof Node && (node === host || host.contains(node)),
    destroy: () => {
      darkQuery?.removeEventListener?.('change', syncTheme);
      unmount(component as never);
      host.remove();
    },
  };
}
