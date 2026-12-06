// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { HighlightRegistry, MAX_RANGES, detectHighlightSupport } from './highlights';
import { collectPageText, hashText, locateOffset, rangeForMatch, sentenceAround } from './scan';
import { isInteractiveNode } from './click';

function mount(html: string): void {
  document.body.innerHTML = html;
}

function record(range: Range, due = false) {
  return { range, cardId: 'card-1', state: 'New' as const, due };
}

describe('HighlightRegistry', () => {
  it('registers ranges and reports the saved/due split', () => {
    mount('<p>hola banco mundo</p>');
    const text = document.querySelector('p')?.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, 5);
    range.setEnd(text, 10);

    const registry = new HighlightRegistry();
    expect(registry.add(record(range))).toBe(true);
    expect(registry.add(record(range, true))).toBe(true);

    expect(registry.size).toBe(2);
    expect(registry.savedRanges()).toHaveLength(1);
    expect(registry.dueRanges()).toHaveLength(1);
  });

  it('enforces the per-frame cap and counts what it dropped', () => {
    mount('<p>a</p>');
    const text = document.querySelector('p')?.firstChild as Text;
    const registry = new HighlightRegistry(2);

    const makeRange = () => {
      const range = document.createRange();
      range.setStart(text, 0);
      range.setEnd(text, 1);
      return range;
    };

    expect(registry.add(record(makeRange()))).toBe(true);
    expect(registry.add(record(makeRange()))).toBe(true);
    expect(registry.add(record(makeRange()))).toBe(false);
    expect(registry.size).toBe(2);
    expect(registry.droppedCount).toBe(1);
    expect(MAX_RANGES).toBe(5_000);
  });

  it('prunes ranges whose nodes were removed from the document', () => {
    mount('<p id="gone">banco</p><p id="stays">mundo</p>');
    const goneText = document.querySelector('#gone')?.firstChild as Text;
    const staysText = document.querySelector('#stays')?.firstChild as Text;

    const goneRange = document.createRange();
    goneRange.setStart(goneText, 0);
    goneRange.setEnd(goneText, 5);
    const staysRange = document.createRange();
    staysRange.setStart(staysText, 0);
    staysRange.setEnd(staysText, 5);

    const registry = new HighlightRegistry();
    registry.add(record(goneRange));
    registry.add(record(staysRange));

    document.querySelector('#gone')?.remove();

    expect(registry.pruneDisconnected()).toBe(1);
    expect(registry.size).toBe(1);
  });

  it('hit-tests caret positions inside a registered range', () => {
    mount('<p>hola banco mundo</p>');
    const text = document.querySelector('p')?.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, 5);
    range.setEnd(text, 10);

    const registry = new HighlightRegistry();
    const entry = record(range);
    registry.add(entry);

    expect(registry.findAt(text, 6)).toBe(entry);
    expect(registry.findAt(text, 10)).toBe(entry);
    expect(registry.findAt(text, 3)).toBeNull();
  });

  it('reports the CSS Highlight API as unsupported in jsdom', () => {
    expect(detectHighlightSupport()).toBeNull();
  });
});

describe('scan text collection', () => {
  it('collects text nodes with offsets and skips script/style/editable subtrees', () => {
    mount(
      '<p>hola</p><script>var x = 1;</script><style>p{}</style>' +
        '<div contenteditable="true">no</div><p>banco</p>',
    );

    const { text, entries } = collectPageText(document.body);

    expect(text).toBe('hola\nbanco');
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ start: 0, end: 4 });
    expect(entries[1]).toMatchObject({ start: 5, end: 10 });
  });

  it('locates offsets and builds ranges inside a single node', () => {
    mount('<p>hola banco mundo</p>');
    const { entries } = collectPageText(document.body);

    const location = locateOffset(entries, 6);
    expect(location?.node).toBe(document.querySelector('p')?.firstChild);
    expect(location?.offset).toBe(6);

    const range = rangeForMatch(entries, 5, 10);
    expect(range?.toString()).toBe('banco');

    expect(rangeForMatch(entries, 10, 10)).toBeNull();
    expect(rangeForMatch(entries, 900, 905)).toBeNull();
  });

  it('hashes text so identical content produces identical hashes', () => {
    expect(hashText('hola banco')).toBe(hashText('hola banco'));
    expect(hashText('hola banco')).not.toBe(hashText('hola mundo'));
  });

  it('extracts the sentence around a selection', () => {
    const text = 'Me gusta correr. Odio el banco. Fin';
    expect(sentenceAround(text, 26, 31)).toBe('Odio el banco.');
  });
});

describe('interactive-element guard', () => {
  it('treats links, buttons and editable regions as host-owned', () => {
    mount('<a href="/x"><span>link</span></a><button>b</button><p>plain</p>');

    const linkText = document.querySelector('a span')?.firstChild as Text;
    const button = document.querySelector('button') as Element;
    const plain = document.querySelector('p')?.firstChild as Text;

    expect(isInteractiveNode(linkText)).toBe(true);
    expect(isInteractiveNode(button)).toBe(true);
    expect(isInteractiveNode(plain)).toBe(false);
    expect(isInteractiveNode(null)).toBe(false);
  });
});
