import { describe, expect, it } from 'vitest';
import { AhoCorasick } from '../matching/aho-corasick';
import { ScanPageService, MAX_SCAN_CHARS } from './scan-page-service';
import { InMemoryProfileRepository, InMemoryVocabRepository } from '../../test/doubles';
import { makeCard, makeProfile, TEST_NOW } from '../../test/factories';

function setup(cards = [makeCard()]) {
  const repository = new InMemoryVocabRepository();
  const profiles = new InMemoryProfileRepository();
  void profiles.putProfile(makeProfile());
  for (const card of cards) {
    void repository.putCard(card);
  }

  const patterns = cards.flatMap((card) => [card.lemma, ...card.surfaceForms]);
  const service = new ScanPageService({
    matcher: new AhoCorasick(patterns),
    cards: repository,
    profiles,
    now: () => TEST_NOW,
  });

  return { service, repository, profiles };
}

describe('ScanPageService', () => {
  it('annotates matches with the card id and review state', async () => {
    const { service } = setup([makeCard({ state: 'Known' })]);

    const result = await service.scan({ text: 'Voy al bank ahora', frameUrl: 'https://x.test' });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.profileActive).toBe(true);
    expect(result.value.profileTargetLang).toBe('es');
    expect(result.value.matches).toEqual([
      { start: 7, end: 11, cardId: 'card-bank-noun', state: 'Known', due: true },
    ]);
  });

  it('returns no matches when there is no active profile', async () => {
    const repository = new InMemoryVocabRepository();
    const profiles = new InMemoryProfileRepository();
    const service = new ScanPageService({
      matcher: new AhoCorasick(['bank']),
      cards: repository,
      profiles,
      now: () => TEST_NOW,
    });

    const result = await service.scan({ text: 'bank', frameUrl: 'https://x.test' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({ profileActive: false, matches: [] });
  });

  it('skips pages above the safety valve and says why', async () => {
    const { service } = setup();
    const tooLarge = 'a'.repeat(MAX_SCAN_CHARS + 1);

    const result = await service.scan({ text: tooLarge, frameUrl: 'https://x.test' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.skipped).toBe(true);
    expect(result.value.skipReason).toBe('page-too-large');
    expect(result.value.matches).toEqual([]);
  });

  it('does not skip a page exactly at the limit', async () => {
    const { service } = setup();
    const atLimit = `${'a'.repeat(MAX_SCAN_CHARS - 5)} bank`;

    const result = await service.scan({ text: atLimit, frameUrl: 'https://x.test' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.skipped).toBe(false);
    expect(result.value.matches).toHaveLength(1);
  });

  it('prefers the due card when two cards share a surface form', async () => {
    const due = makeCard({
      id: 'bank-verb-due',
      pos: 'verb',
      state: 'Learning',
      fsrs: { ...makeCard().fsrs, due: '2026-01-01T00:00:00.000Z' },
    });
    const later = makeCard({
      id: 'bank-noun-later',
      pos: 'noun',
      fsrs: { ...makeCard().fsrs, due: '2026-09-01T00:00:00.000Z' },
    });

    const { service } = setup([due, later]);
    const result = await service.scan({ text: 'bank', frameUrl: 'https://x.test' });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.matches[0]?.cardId).toBe('bank-verb-due');
  });

  it('returns empty matches when the automaton is not ready', async () => {
    const repository = new InMemoryVocabRepository();
    const profiles = new InMemoryProfileRepository();
    await profiles.putProfile(makeProfile());
    await repository.putCard(makeCard());

    const service = new ScanPageService({
      matcher: new AhoCorasick([]),
      cards: repository,
      profiles,
      now: () => TEST_NOW,
    });

    const result = await service.scan({ text: 'bank', frameUrl: 'https://x.test' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.matches).toEqual([]);
  });
});
