export interface NoteFieldSchema11 {
  name: string;
  ord: number;
  sticky: boolean;
  rtl: boolean;
  font: string;
  size: number;
  description: string;
  plainText: boolean;
  collapsed: boolean;
  excludeFromSearch: boolean;
  preventDeletion: boolean;
}

export interface CardTemplateSchema11 {
  name: string;
  ord: number;
  qfmt: string;
  afmt: string;
  bqfmt: string;
  bafmt: string;
  did: number | null;
  bfont: string;
  bsize: number;
}

/** Legacy (schema 11) note type, the only shape a `.apkg` can carry. */
export interface NotetypeSchema11 {
  id: number;
  name: string;
  type: 0 | 1;
  mod: number;
  usn: number;
  sortf: number;
  did: number | null;
  tmpls: CardTemplateSchema11[];
  flds: NoteFieldSchema11[];
  css: string;
  latexPre: string;
  latexPost: string;
  latexsvg: boolean;
  /** `[cardOrd, 'any' | 'all' | 'none', fieldOrds]` — empty means "no card generated". */
  req: Array<[number, string, number[]]>;
}
