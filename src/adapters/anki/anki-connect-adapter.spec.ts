import { describe, expect, it, vi } from 'vitest';
import { AnkiConnectAdapter } from './anki-connect-adapter';
import type { NewAnkiNote } from '../../core/domain/AnkiNote';

const ENDPOINT = 'http://127.0.0.1:8765';

function envelope(result: unknown, error: string | null = null): Response {
  return new Response(JSON.stringify({ result, error }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function captureFetch(handler: (body: { action: string; params: unknown }) => Response) {
  return vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as { action: string; params: unknown };
    return handler(body);
  });
}

const NOTE: NewAnkiNote = {
  deck: 'LanguageImmersion::es',
  front: 'bank (noun)',
  back: 'banco',
  contextSentence: 'El banco está cerrado.',
  sourceUrl: 'https://example.com',
  pos: 'noun',
};

describe('AnkiConnectAdapter', () => {
  it('reports ok when version succeeds and sends the documented envelope', async () => {
    const fetchMock = captureFetch(() => envelope(6));
    const adapter = new AnkiConnectAdapter(ENDPOINT, fetchMock as unknown as typeof fetch);

    expect(await adapter.ping()).toBe('ok');

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      action: 'version',
      version: 6,
      params: {},
    });
  });

  it('reports down when the connection is refused and the opaque probe also fails', async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const adapter = new AnkiConnectAdapter(ENDPOINT, fetchMock as unknown as typeof fetch);

    expect(await adapter.ping()).toBe('down');
  });

  it('reports cors when the network fails but an opaque probe succeeds', async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      if (init.mode === 'no-cors') {
        // Opaque responses have no readable status; any object works for this probe.
        return { type: 'opaque', ok: false } as unknown as Response;
      }
      throw new TypeError('Failed to fetch');
    });
    const adapter = new AnkiConnectAdapter(ENDPOINT, fetchMock as unknown as typeof fetch);

    expect(await adapter.ping()).toBe('cors');
  });

  it('reports cors on HTTP 403', async () => {
    const fetchMock = vi.fn(async () => new Response('forbidden', { status: 403 }));
    const adapter = new AnkiConnectAdapter(ENDPOINT, fetchMock as unknown as typeof fetch);

    expect(await adapter.ping()).toBe('cors');
  });

  it('builds an exact Front query for findNotes', async () => {
    const fetchMock = captureFetch(() => envelope([42]));
    const adapter = new AnkiConnectAdapter(ENDPOINT, fetchMock as unknown as typeof fetch);

    expect(await adapter.findNotes('LanguageImmersion::es', 'bank (noun)')).toEqual([42]);

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as { action: string; params: { query: string } };
    expect(body.action).toBe('findNotes');
    expect(body.params.query).toBe('deck:"LanguageImmersion::es" Front:"bank (noun)"');
  });

  it('escapes quotes in the deck and front query', async () => {
    const fetchMock = captureFetch(() => envelope([]));
    const adapter = new AnkiConnectAdapter(ENDPOINT, fetchMock as unknown as typeof fetch);

    await adapter.findNotes('deck "quoted"', 'bank');
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as { params: { query: string } };
    expect(body.params.query).toContain('deck:"deck \\"quoted\\""');
  });

  it('adds notes and maps null results, never throwing on per-note failure', async () => {
    const fetchMock = captureFetch(() => envelope([1001, null]));
    const adapter = new AnkiConnectAdapter(ENDPOINT, fetchMock as unknown as typeof fetch);

    const ids = await adapter.addNotes([NOTE, { ...NOTE, front: 'bank (verb)' }]);
    expect(ids).toEqual([1001, null]);
  });

  it('returns nulls when AnkiConnect reports an API error for addNotes', async () => {
    const fetchMock = captureFetch(() => envelope(null, 'cannot create note because it is a duplicate'));
    const adapter = new AnkiConnectAdapter(ENDPOINT, fetchMock as unknown as typeof fetch);

    expect(await adapter.addNotes([NOTE])).toEqual([null]);
  });

  it('returns falses when canAddNotes errors', async () => {
    const fetchMock = captureFetch(() => envelope(null, 'model was not found'));
    const adapter = new AnkiConnectAdapter(ENDPOINT, fetchMock as unknown as typeof fetch);

    expect(await adapter.canAddNotes('deck', ['bank (noun)'])).toEqual([false]);
  });

  it('sends the WordhordBasic field list when creating the note model', async () => {
    const fetchMock = captureFetch(() => envelope(null));
    const adapter = new AnkiConnectAdapter(ENDPOINT, fetchMock as unknown as typeof fetch);

    await adapter.createNoteModel();

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as {
      action: string;
      params: { modelName: string; inOrderFields: string[] };
    };
    expect(body.action).toBe('createModel');
    expect(body.params.modelName).toBe('WordhordBasic');
    expect(body.params.inOrderFields).toEqual([
      'Front',
      'Back',
      'ContextSentence',
      'SourceURL',
      'PartOfSpeech',
    ]);
  });

  it('detects an existing note model', async () => {
    const present = new AnkiConnectAdapter(
      ENDPOINT,
      captureFetch(() => envelope(['Basic', 'WordhordBasic'])) as unknown as typeof fetch,
    );
    const absent = new AnkiConnectAdapter(
      ENDPOINT,
      captureFetch(() => envelope(['Basic'])) as unknown as typeof fetch,
    );

    expect(await present.hasNoteModel()).toBe(true);
    expect(await absent.hasNoteModel()).toBe(false);
  });

  it('maps notesInfo fields', async () => {
    const fetchMock = captureFetch(() =>
      envelope([
        {
          noteId: 7,
          fields: {
            Front: { value: 'bank (noun)' },
            Back: { value: 'banco' },
            ContextSentence: { value: 'El banco.' },
            SourceURL: { value: 'https://example.com' },
            PartOfSpeech: { value: 'noun' },
          },
        },
      ]),
    );
    const adapter = new AnkiConnectAdapter(ENDPOINT, fetchMock as unknown as typeof fetch);

    expect(await adapter.notesInfo([7])).toEqual([
      {
        noteId: 7,
        front: 'bank (noun)',
        back: 'banco',
        contextSentence: 'El banco.',
        sourceUrl: 'https://example.com',
        partOfSpeech: 'noun',
      },
    ]);
  });
});
