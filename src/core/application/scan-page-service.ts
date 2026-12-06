import { matcherPatternsForCard } from '../domain/identity';
import type { VocabCard } from '../domain/VocabCard';
import { normalizeTerm } from '../matching/normalize';
import type { MatcherEnginePort } from '../ports/MatcherEnginePort';
import type { ProfileRepositoryPort } from '../ports/ProfileRepositoryPort';
import type { VocabRepositoryPort } from '../ports/VocabRepositoryPort';
import type { ScanMatch, ScanTextResponse } from '../../shared/protocol';
import { ok, type Result, type AppError } from '../../shared/result';

/** Pages above this size are skipped entirely (context § 8 scan safety valve). */
export const MAX_SCAN_CHARS = 150_000;

export interface ScanPageDeps {
  matcher: MatcherEnginePort;
  cards: VocabRepositoryPort;
  profiles: ProfileRepositoryPort;
  now?: () => Date;
}

interface IndexedCard {
  card: VocabCard;
  due: string;
}

/**
 * Annotates matcher ranges with the card they belong to.
 *
 * A surface form can belong to more than one card ("bank" noun vs "bank" verb). When
 * that happens the due card wins, then the earliest due date, then the lowest id — a
 * deterministic choice that never depends on DB iteration order.
 */
export class ScanPageService {
  private readonly now: () => Date;

  constructor(private readonly deps: ScanPageDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  async scan(request: { text: string; frameUrl: string }): Promise<Result<ScanTextResponse, AppError>> {
    const profile = await this.deps.profiles.getActiveProfile();

    if (!profile) {
      return ok({
        skipped: false,
        skipReason: null,
        profileActive: false,
        profileTargetLang: null,
        matches: [],
      });
    }

    if (request.text.length > MAX_SCAN_CHARS) {
      return ok({
        skipped: true,
        skipReason: 'page-too-large',
        profileActive: true,
        profileTargetLang: profile.targetLang,
        matches: [],
      });
    }

    const cards = await this.deps.cards.listCards(profile.id);
    if (cards.length === 0) {
      return ok({
        skipped: false,
        skipReason: null,
        profileActive: true,
        profileTargetLang: profile.targetLang,
        matches: [],
      });
    }

    const index = buildCardIndex(cards);
    const nowIso = this.now().toISOString();
    const matches: ScanMatch[] = [];

    for (const range of this.deps.matcher.findMatches(request.text)) {
      const matched = request.text.slice(range.start, range.end);
      const candidates = index.get(normalizeTerm(matched));
      if (!candidates || candidates.length === 0) {
        continue;
      }
      const best = pickCard(candidates, nowIso);
      matches.push({
        start: range.start,
        end: range.end,
        cardId: best.card.id,
        state: best.card.state,
        due: best.due <= nowIso,
      });
    }

    return ok({
      skipped: false,
      skipReason: null,
      profileActive: true,
      profileTargetLang: profile.targetLang,
      matches,
    });
  }
}

export function buildCardIndex(cards: VocabCard[]): Map<string, IndexedCard[]> {
  const index = new Map<string, IndexedCard[]>();
  for (const card of cards) {
    const entry: IndexedCard = { card, due: card.fsrs.due };
    for (const pattern of matcherPatternsForCard(card)) {
      const key = normalizeTerm(pattern);
      const existing = index.get(key);
      if (existing) {
        existing.push(entry);
      } else {
        index.set(key, [entry]);
      }
    }
  }
  return index;
}

function pickCard(candidates: IndexedCard[], nowIso: string): IndexedCard {
  const sorted = [...candidates].sort((a, b) => {
    const aDue = a.due <= nowIso;
    const bDue = b.due <= nowIso;
    if (aDue !== bDue) {
      return aDue ? -1 : 1;
    }
    if (a.due !== b.due) {
      return a.due.localeCompare(b.due);
    }
    return a.card.id.localeCompare(b.card.id);
  });
  return sorted[0] as IndexedCard;
}
