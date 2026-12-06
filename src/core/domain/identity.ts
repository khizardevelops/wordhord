import { normalizeTerm } from '../matching/normalize';
import type { Pos, VocabCard } from './VocabCard';

/**
 * Card identity is (languageProfileId, lemma, pos) so "bank (noun)" and "bank (verb)"
 * never collide in matching, dedup, or the Anki `Front` field.
 */
export function identityKey(languageProfileId: string, lemma: string, pos: Pos): string {
  return `${languageProfileId}::${normalizeTerm(lemma)}::${pos}`;
}

export function cardIdentityKey(card: VocabCard): string {
  return identityKey(card.languageProfileId, card.lemma, card.pos);
}

/** Anki dedup key. `other`/unknown positions drop the suffix. */
export function ankiFront(lemma: string, pos: Pos): string {
  const headword = normalizeTerm(lemma);
  return pos === 'other' ? headword : `${headword} (${pos})`;
}

/** The canonical stored lemma for a surface form. */
export function canonicalLemma(surface: string): string {
  return normalizeTerm(surface);
}

/** Adds a surface form without duplicating normalized variants. */
export function withSurfaceForm(existing: string[], surface: string): string[] {
  const candidate = surface.trim();
  if (candidate.length === 0) {
    return existing;
  }
  const normalizedCandidate = normalizeTerm(candidate);
  const alreadyPresent = existing.some((form) => normalizeTerm(form) === normalizedCandidate);
  return alreadyPresent ? existing : [...existing, candidate];
}

/** Every string that should be matched on pages for this card, deduplicated by
 * normalized form so `BANK` and `bank` are not two patterns. */
export function matcherPatternsForCard(card: VocabCard): string[] {
  const patterns = new Map<string, string>();
  for (const form of [card.lemma, ...card.surfaceForms]) {
    const trimmed = form.trim();
    if (trimmed.length === 0) {
      continue;
    }
    const key = normalizeTerm(trimmed);
    if (!patterns.has(key)) {
      patterns.set(key, trimmed);
    }
  }
  return [...patterns.values()];
}
