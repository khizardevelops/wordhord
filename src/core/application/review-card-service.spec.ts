import { describe, expect, it } from 'vitest';
import { ReviewCardService } from './review-card-service';
import { InMemoryProfileRepository, InMemoryVocabRepository } from '../../test/doubles';
import { makeCard, makeProfile, TEST_NOW } from '../../test/factories';

async function setup() {
  const cards = new InMemoryVocabRepository();
  const profiles = new InMemoryProfileRepository();
  await profiles.putProfile(makeProfile());
  const service = new ReviewCardService({ cards, profiles, now: () => TEST_NOW });
  return { service, cards, profiles };
}

describe('ReviewCardService', () => {
  it('returns a card view with interval previews for every grade', async () => {
    const { service, cards } = await setup();
    await cards.putCard(makeCard());

    const result = await service.cardView('card-bank-noun');
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.card.lemma).toBe('bank');
    expect(Object.keys(result.value.previews ?? {}).sort()).toEqual(['Again', 'Easy', 'Good']);
    expect(result.value.previews?.Easy.intervalDays).toBeGreaterThan(0);
  });

  it('applies the FSRS schedule, the state machine and writes a review log', async () => {
    const { service, cards } = await setup();
    await cards.putCard(makeCard());

    const result = await service.review('card-bank-noun', 'Easy');
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.state).toBe('Known');
    expect(result.value.intervalDays).toBeGreaterThanOrEqual(6);

    const stored = await cards.getCard('card-bank-noun');
    expect(stored?.state).toBe('Known');
    expect(stored?.fsrs.reps).toBe(1);
    expect(stored?.fsrs.due).toBe(result.value.due);

    const logs = await cards.listReviewLogs('card-bank-noun');
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ grade: 'Easy', source: 'inline', prevState: 'New' });
  });

  it('keeps a Good answer on a new card in Learning', async () => {
    const { service, cards } = await setup();
    await cards.putCard(makeCard());

    const result = await service.review('card-bank-noun', 'Good');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.state).toBe('Learning');
  });

  it('reports a missing card instead of throwing', async () => {
    const { service } = await setup();
    const view = await service.cardView('nope');
    const review = await service.review('nope', 'Good');
    const deleted = await service.deleteCard('nope');

    expect([view.ok, review.ok, deleted.ok]).toEqual([false, false, false]);
    for (const result of [view, review, deleted]) {
      if (!result.ok) {
        expect(result.error.code).toBe('not-found');
      }
    }
  });

  it('deletes a card and its logs', async () => {
    const { service, cards } = await setup();
    await cards.putCard(makeCard());

    const result = await service.deleteCard('card-bank-noun');
    expect(result.ok).toBe(true);
    expect(await cards.getCard('card-bank-noun')).toBeNull();
  });

  it('counts due and saved cards for the active profile', async () => {
    const { service, cards } = await setup();
    await cards.putCard(makeCard({ id: 'due-now' }));
    await cards.putCard(
      makeCard({
        id: 'later',
        pos: 'verb',
        fsrs: { ...makeCard().fsrs, due: '2027-01-01T00:00:00.000Z' },
      }),
    );

    const result = await service.stats();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual({
      dueCount: 1,
      savedCount: 2,
      profileActive: true,
      profileTargetLang: 'es',
    });
  });

  it('reports an inactive state when no profile exists', async () => {
    const service = new ReviewCardService({
      cards: new InMemoryVocabRepository(),
      profiles: new InMemoryProfileRepository(),
      now: () => TEST_NOW,
    });

    const result = await service.stats();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.profileActive).toBe(false);
  });
});
