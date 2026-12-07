import type { NoteFieldSchema11, NotetypeSchema11 } from './apkg-schema-types';

/**
 * Builds the `models` entry for a note type in Anki's legacy schema-11 shape, the only
 * shape `.apkg` files can carry. Field names must match exactly what AnkiConnect's
 * `notesInfo` returns, otherwise a note exported here would not line up with one pushed
 * over the API.
 */
export function buildNotetype(input: {
  id: number;
  name: string;
  fieldNames: readonly string[];
  frontTemplate: string;
  backTemplate: string;
  css: string;
  modifiedSeconds: number;
}): NotetypeSchema11 {
  const fields: NoteFieldSchema11[] = input.fieldNames.map((name, ord) => ({
    name,
    ord,
    sticky: false,
    rtl: false,
    font: 'Arial',
    size: 20,
    description: '',
    plainText: false,
    collapsed: false,
    excludeFromSearch: false,
    preventDeletion: false,
  }));

  return {
    id: input.id,
    name: input.name,
    type: 0,
    mod: input.modifiedSeconds,
    usn: -1,
    sortf: 0,
    did: null,
    tmpls: [
      {
        name: 'Card 1',
        ord: 0,
        qfmt: input.frontTemplate,
        afmt: input.backTemplate,
        bqfmt: '',
        bafmt: '',
        did: null,
        bfont: '',
        bsize: 0,
      },
    ],
    flds: fields,
    css: input.css,
    latexPre: DEFAULT_LATEX_PRE,
    latexPost: DEFAULT_LATEX_POST,
    latexsvg: true,
    // Card 0 renders while `Front` is non-empty. An empty `req` would make Anki treat
    // this template as never generating a card and import nothing at all.
    req: [[0, 'all', [0]]],
  };
}

/** The LaTeX preamble Anki ships with every new note type. */
export const DEFAULT_LATEX_PRE = [
  '\\documentclass[12pt]{article}',
  '\\special{papersize=3in,5in}',
  '\\usepackage[utf8]{inputenc}',
  '\\usepackage{amssymb,amsmath}',
  '\\pagestyle{empty}',
  '\\setlength{\\parindent}{0in}',
  '\\begin{document}',
].join('\n');

export const DEFAULT_LATEX_POST = '\\end{document}';
