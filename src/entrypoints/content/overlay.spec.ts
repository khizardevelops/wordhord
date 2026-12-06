// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createOverlay, type ContentOverlay } from './overlay';
import { emptyOverlay, type OverlayActions } from './overlay/overlay-types';
import { makeCard } from '../../test/factories';

function makeActions() {
  return {
    translate: vi.fn(),
    save: vi.fn(),
    review: vi.fn(),
    remove: vi.fn(),
    close: vi.fn(),
    openExternal: vi.fn(),
    speak: vi.fn(),
  } satisfies OverlayActions;
}

async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

let overlay: ContentOverlay | null = null;

afterEach(() => {
  overlay?.destroy();
  overlay = null;
  document.body.innerHTML = '';
  document.documentElement
    .querySelectorAll('#wordhord-overlay-host')
    .forEach((node) => node.remove());
});

function shadowOf(): ShadowRoot {
  const host = document.querySelector('#wordhord-overlay-host');
  expect(host).not.toBeNull();
  const shadow = (host as HTMLElement).shadowRoot;
  expect(shadow).not.toBeNull();
  return shadow as ShadowRoot;
}

describe('content overlay', () => {
  it('mounts into a shadow root with the theme injected', async () => {
    overlay = createOverlay(makeActions());
    const shadow = shadowOf();

    expect(shadow.querySelector('style')?.textContent).toContain('--glass-blur');
    expect(document.querySelectorAll('span[data-wordhord]')).toHaveLength(0);
  });

  it('renders the translate pill, then the sense picker and saves a gloss', async () => {
    const actions = makeActions();
    overlay = createOverlay(actions);

    overlay.apply({
      ...emptyOverlay(),
      mode: 'pill',
      x: 20,
      y: 30,
      selectionText: 'correr',
    });
    await flush();

    const shadow = shadowOf();
    const pill = shadow.querySelector('button');
    expect(shadow.textContent).toContain('Translate');
    expect(shadow.textContent).toContain('correr');
    pill?.click();
    expect(actions.translate).toHaveBeenCalledTimes(1);

    overlay.apply({
      ...emptyOverlay(),
      mode: 'translate',
      x: 20,
      y: 30,
      selectionText: 'correr',
      translation: {
        senses: [
          { pos: 'verb', glosses: ['to run', 'to race'] },
          { pos: 'noun', glosses: ['running'] },
        ],
        providerName: 'DeepSeek',
        externalUrl: 'https://translate.google.com/?text=correr',
      },
    });
    await flush();

    expect(shadow.textContent).toContain('to run');
    expect(shadow.textContent).toContain('DeepSeek');

    const saveButton = [...shadow.querySelectorAll('button')].find((button) =>
      button.textContent?.trim().startsWith('Save'),
    );
    expect(saveButton).toBeDefined();
    saveButton?.click();

    expect(actions.save).toHaveBeenCalledWith(
      expect.objectContaining({ translations: ['to run'], pos: 'verb' }),
    );
  });

  it('shows the card view with review previews and asks before forgetting', async () => {
    const actions = makeActions();
    overlay = createOverlay(actions);

    overlay.apply({
      ...emptyOverlay(),
      mode: 'card',
      x: 10,
      y: 10,
      selectionText: 'bank',
      card: {
        card: makeCard({ state: 'Learning', translations: ['banco'] }),
        previews: {
          Again: { due: new Date(Date.now() + 60_000).toISOString(), intervalDays: 0, state: 'Learning' },
          Good: { due: new Date(Date.now() + 3_600_000).toISOString(), intervalDays: 0, state: 'Learning' },
          Easy: { due: new Date(Date.now() + 8 * 86_400_000).toISOString(), intervalDays: 8, state: 'Known' },
        },
      },
    });
    await flush();

    const shadow = shadowOf();
    expect(shadow.textContent).toContain('banco');
    expect(shadow.textContent).toContain('Learning');

    const good = [...shadow.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Good'),
    );
    good?.click();
    expect(actions.review).toHaveBeenCalledWith('Good');

    const forget = [...shadow.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Forget this word'),
    );
    forget?.click();
    await flush();

    expect(actions.remove).not.toHaveBeenCalled();
    const confirm = [...shadow.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Forget it'),
    );
    confirm?.click();
    expect(actions.remove).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape and returns nothing when hidden', async () => {
    const actions = makeActions();
    overlay = createOverlay(actions);

    overlay.apply({ ...emptyOverlay(), mode: 'pill', x: 1, y: 2, selectionText: 'hola' });
    await flush();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(actions.close).toHaveBeenCalledTimes(1);

    overlay.apply(emptyOverlay());
    await flush();
    // The theme <style> stays, but no popover markup does.
    expect(shadowOf().querySelector('.wh-root')).toBeNull();
  });
});
