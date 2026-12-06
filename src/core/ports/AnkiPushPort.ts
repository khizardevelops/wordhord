import type { VocabCard } from '../domain/VocabCard';
import type { AnkiPushResult } from '../../shared/protocol';

/** Narrow collaborator interface so save logic does not depend on the whole sync service. */
export interface AnkiPushPort {
  pushCard(card: VocabCard): Promise<AnkiPushResult>;
}
