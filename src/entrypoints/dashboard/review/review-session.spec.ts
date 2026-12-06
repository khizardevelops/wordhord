import { describe, expect, it } from 'vitest';
import { makeCard } from '../../../test/factories';
import {
  buildQueue,
  counters,
  createSession,
  currentCard,
  flip,
  nextDueIn,
  recordGrade,
  summarize,
} from './review-session';

const NOW = new Date('2026-05-06T12:00:00.000Z');

function dueCard(id: string, due: string) {
  return makeCard({
    id,
    lemma: id,
    fsrs: { ...makeCard().fsrs, due },
  });
}

describe('buildQueue', () => {
  it('lists due cards newest-due first and skips future cards', () => {
    const queue = buildQueue(
      [
        dueCard('older', '2026-05-01T12:00:00.000Z'),
        dueCard('newer', '2026-05-06T09:00:00.000Z'),
        dueCard('future', '2026-05-07T09:00:00.000Z'),
      ],
      { now: NOW },
    );

    expect(queue.map((card) => card.id)).toEqual(['newer', 'older']);
  });

  it('review ahead appends at most 20 not-yet-due cards, soonest first', () => {
    const future = Array.from({ length: 25 }, (_, index) =>
      dueCard(`future-${index}`, new Date(NOW.getTime() + (index + 1) * 3_600_000).toISOString()),
    );
    const queue = buildQueue([...future, dueCard('due', '2026-05-01T12:00:00.000Z')], {
      now: NOW,
      ahead: true,
    });

    expect(queue).toHaveLength(21);
    expect(queue[0]?.id).toBe('due');
    expect(queue[1]?.id).toBe('future-0');
    expect(queue[20]?.id).toBe('future-19');
  });

  it('never lists a due card twice when reviewing ahead', () => {
    const queue = buildQueue([dueCard('due', '2026-05-01T12:00:00.000Z')], {
      now: NOW,
      ahead: true,
    });
    expect(queue.map((card) => card.id)).toEqual(['due']);
  });
});

describe('session flow', () => {
  const queue = [dueCard('a', '2026-05-01T12:00:00.000Z'), dueCard('b', '2026-05-02T12:00:00.000Z')];

  it('tracks flip, counters and grades', () => {
    let session = createSession(queue);
    expect(counters(session)).toEqual({ remaining: 2, done: 0, total: 2 });
    expect(currentCard(session)?.id).toBe('a');

    session = flip(session);
    expect(session.flipped).toBe(true);

    session = recordGrade(session, 'Good', 2);
    expect(session.flipped).toBe(false);
    expect(counters(session)).toEqual({ remaining: 1, done: 1, total: 2 });
    expect(currentCard(session)?.id).toBe('b');
  });

  it('summarizes graded cards, accuracy and the best run', () => {
    let session = createSession(queue);
    session = recordGrade(session, 'Again', 0);
    session = recordGrade(session, 'Good', 2);

    expect(summarize(session)).toEqual({ graded: 2, again: 1, accuracy: 50, streak: 1 });
  });

  it('reports the next due distance when nothing is due', () => {
    expect(nextDueIn([dueCard('later', '2026-05-06T15:00:00.000Z')], NOW)).toBe('3h');
    expect(nextDueIn([dueCard('tomorrow', '2026-05-09T12:00:00.000Z')], NOW)).toBe('3d');
    expect(nextDueIn([dueCard('now', '2026-05-06T11:00:00.000Z')], NOW)).toBeNull();
  });
});
