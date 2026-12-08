// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  blockFor,
  joinedSelectionText,
  modifierHeld,
  normalizeSelection,
  phraseCandidates,
  rangeFromOffsets,
  textOffsetIn,
  wordAtTextOffset,
} from './selection';

function fakeSelection(parts: string[]): Selection {
  return {
    rangeCount: parts.length,
    getRangeAt: (index: number) => ({ toString: () => parts[index] ?? '' }),
  } as unknown as Selection;
}

const modifierEvent = (flags: Partial<Record<'altKey' | 'shiftKey' | 'ctrlKey' | 'metaKey', boolean>>) =>
  ({ altKey: false, shiftKey: false, ctrlKey: false, metaKey: false, ...flags }) as MouseEvent;

describe('modifierHeld', () => {
  it('maps every configured modifier to its event flag', () => {
    expect(modifierHeld(modifierEvent({ altKey: true }), 'Alt')).toBe(true);
    expect(modifierHeld(modifierEvent({ shiftKey: true }), 'Shift')).toBe(true);
    expect(modifierHeld(modifierEvent({ ctrlKey: true }), 'Control')).toBe(true);
    expect(modifierHeld(modifierEvent({ metaKey: true }), 'Meta')).toBe(true);
  });

  it('does not treat other modifier keys as the configured one', () => {
    expect(modifierHeld(modifierEvent({ ctrlKey: true }), 'Alt')).toBe(false);
    expect(modifierHeld(modifierEvent({ shiftKey: true }), 'Control')).toBe(false);
  });
});

describe('selection text', () => {
  it('joins Firefox multi-range selections and collapses whitespace', () => {
    expect(joinedSelectionText(fakeSelection(['en ', 'otro', 'lugar']))).toBe(
      'en otro lugar',
    );
  });

  it('normalizes unicode and internal whitespace without lowercasing', () => {
    expect(normalizeSelection('  El\u00a0Perro \n Blanco  ')).toBe('El Perro Blanco');
  });
});

describe('wordAtTextOffset', () => {
  const text = 'Un perro blanco.';

  it('finds the word containing the caret', () => {
    expect(wordAtTextOffset(text, 4)).toEqual({ text: 'perro', start: 3, end: 8 });
    expect(wordAtTextOffset(text, 5)).toEqual({ text: 'perro', start: 3, end: 8 });
  });

  it('returns null on whitespace and punctuation', () => {
    expect(wordAtTextOffset(text, 2)).toBeNull();
    expect(wordAtTextOffset(text, 8)).toBeNull();
    expect(wordAtTextOffset(text, text.length)).toBeNull();
  });

  it('includes a final word when the caret sits at the end of the text', () => {
    expect(wordAtTextOffset('Un perro', 8)).toEqual({ text: 'perro', start: 3, end: 8 });
  });
});

describe('phraseCandidates', () => {
  const text = 'El perro blanco corre por el parque.';

  it('builds 2-4 word n-grams containing the target, longest first', () => {
    const start = text.indexOf('blanco');
    const context = phraseCandidates(text, start, start + 'blanco'.length);

    expect(context.word?.text).toBe('blanco');
    expect(context.candidates[0]?.words).toBe(4);
    expect(context.candidates.every((candidate) => candidate.text.includes('blanco'))).toBe(
      true,
    );
    expect(context.candidates.map((candidate) => candidate.words)).toEqual([
      4, 4, 4, 3, 3, 3, 2, 2,
    ]);
    expect(context.candidates.find((candidate) => candidate.words === 2)?.text).toBe(
      'perro blanco',
    );
  });

  it('keeps phrase windows inside sentence punctuation', () => {
    const value = 'Uno. blanco dos tres.';
    const start = value.indexOf('blanco');
    const context = phraseCandidates(value, start, start + 'blanco'.length);

    expect(context.candidates.map((candidate) => candidate.text)).toEqual([
      'blanco dos tres',
      'blanco dos',
    ]);
  });

  it('returns no candidates for an empty span', () => {
    expect(phraseCandidates('', 0, 0)).toEqual({ candidates: [], word: null });
  });
});

describe('DOM offsets', () => {
  function paragraph(): HTMLElement {
    document.body.innerHTML = '<p>hola <em>mundo</em> cruel</p>';
    return document.querySelector('p') as HTMLElement;
  }

  it('finds the enclosing block through inline elements', () => {
    const p = paragraph();
    const em = p.querySelector('em');
    expect(blockFor(em)).toBe(p);
  });

  it('maps DOM points to text offsets and back across inline elements', () => {
    const p = paragraph();
    const emText = p.querySelector('em')?.firstChild as Text;
    const start = textOffsetIn(p, emText, 0);
    const end = textOffsetIn(p, emText, 5);

    expect(start).toBe(5);
    expect(end).toBe(10);

    const range = rangeFromOffsets(p, 0, 10);
    expect(range?.toString()).toBe('hola mundo');
  });

  it('returns null when the offsets cannot form a range', () => {
    const p = paragraph();
    expect(rangeFromOffsets(p, 4, 4)).toBeNull();
    expect(rangeFromOffsets(p, 0, 999)).toBeNull();
  });
});
