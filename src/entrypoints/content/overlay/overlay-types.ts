import type { CardView, TranslateSelectionResponse, SaveCardResponse } from '../../../shared/protocol';
import type { ReviewGrade } from '../../../core/domain/ReviewGrade';
import type { Pos } from '../../../core/domain/VocabCard';

export type OverlayMode = 'hidden' | 'pill' | 'translate' | 'card';

export interface OverlayModel {
  mode: OverlayMode;
  /** Viewport coordinates for the popover's top-left corner. */
  x: number;
  y: number;
  placement: 'below' | 'above';
  selectionText: string;
  sentence: string;
  card: CardView | null;
  translation: TranslateSelectionResponse | null;
  /** Pre-selected part of speech, e.g. `phrase` for a modifier selection. */
  defaultPos: Pos | null;
  busy: boolean;
  error: string | null;
  notice: string | null;
  lastSave: SaveCardResponse | null;
}

export interface SaveSelection {
  translations: string[];
  pos: Pos;
  senseNote?: string;
}

export interface OverlayActions {
  translate(): void;
  /** Speaks the current card's word or the selected text. */
  speak(): void;
  save(selection: SaveSelection): void;
  review(grade: ReviewGrade): void;
  remove(): void;
  close(): void;
  openExternal(url: string): void;
}

export function emptyOverlay(): OverlayModel {
  return {
    mode: 'hidden',
    x: 0,
    y: 0,
    placement: 'below',
    selectionText: '',
    sentence: '',
    card: null,
    translation: null,
    defaultPos: null,
    busy: false,
    error: null,
    notice: null,
    lastSave: null,
  };
}
