/** What the on-device model is asked to find in a note. */
export interface ExtractedThread {
  person: string;
  summary: string;
  /** The note's own words for the time ("next Thursday"). Code works out the date. */
  when: string | null;
  /** `me` when it's something the note's author promised or wants to do. */
  owner: 'them' | 'me';
}

export interface ExtractedPerson {
  name: string;
  relatedTo: string | null;
  relation: string | null;
}

export interface Extraction {
  threads: ExtractedThread[];
  people: ExtractedPerson[];
}

export type ParseResult =
  { status: 'valid' | 'repaired'; extraction: Extraction } | { status: 'invalid'; reason: string };

/**
 * Asks for my promises as their own list rather than a flag on each thread:
 * with a flag, the model marked every thread as mine.
 */
export const EXTRACTION_INSTRUCTIONS = `You read a private note someone wrote after talking with a friend or relative. List only what the note says. Never guess.

Reply with one JSON object with three lists:
- "news": things going on in people's lives that are worth asking about later. One entry per event. "person" is whose news it is.
- "myPromises": only things the writer said they would do ("I promised", "I said I'd").
- "people": every other person named in the note, not the person the writer talked to. "relation" is how they are connected to "relatedTo".

"summary" is at most 10 words. "when" is the time words copied from the note, or null if there are none. Leave out small talk. Use [] for an empty list.

Example
I talked to: Olga
Note:
Olga's son Felix has a piano recital on May 2. She got a new car. I said I'd lend her my ladder. Nice weather.
Reply:
{"news":[{"person":"Felix","summary":"piano recital","when":"May 2"},{"person":"Olga","summary":"got a new car","when":null}],"myPromises":[{"person":"Olga","summary":"lend her my ladder","when":null}],"people":[{"name":"Felix","relatedTo":"Olga","relation":"son"}]}`;

export function buildExtractionPrompt(talkedTo: string, note: string): string {
  return `I talked to: ${talkedTo}\nNote:\n${note}`;
}

/**
 * Reads the model's reply. `repaired` means the JSON was right but wrapped in
 * a code fence or extra text.
 */
export function parseExtraction(reply: string): ParseResult {
  const trimmed = reply.trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start < 0 || end < start) {
    return { status: 'invalid', reason: 'no JSON object in the reply' };
  }

  let value: unknown;
  try {
    value = JSON.parse(trimmed.slice(start, end + 1));
  } catch {
    return { status: 'invalid', reason: 'the JSON is malformed' };
  }

  if (!isRecord(value)) {
    return { status: 'invalid', reason: 'the reply is not an object' };
  }
  const { news, myPromises, people } = value;
  if (!Array.isArray(news) || !Array.isArray(myPromises) || !Array.isArray(people)) {
    return { status: 'invalid', reason: 'news, myPromises, or people is not a list' };
  }
  if (!news.every(isEntry) || !myPromises.every(isEntry)) {
    return { status: 'invalid', reason: 'a thread has a missing or wrong field' };
  }
  if (!people.every(isPerson)) {
    return { status: 'invalid', reason: 'a person has a missing or wrong field' };
  }

  const clean = start === 0 && end === trimmed.length - 1;
  return {
    status: clean ? 'valid' : 'repaired',
    extraction: {
      threads: [
        ...news.map((entry) => ({ ...entry, owner: 'them' as const })),
        ...myPromises.map((entry) => ({ ...entry, owner: 'me' as const })),
      ],
      people,
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTextOrNull(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isEntry(value: unknown): value is Omit<ExtractedThread, 'owner'> {
  return (
    isRecord(value) &&
    typeof value['person'] === 'string' &&
    typeof value['summary'] === 'string' &&
    isTextOrNull(value['when'])
  );
}

function isPerson(value: unknown): value is ExtractedPerson {
  return (
    isRecord(value) &&
    typeof value['name'] === 'string' &&
    isTextOrNull(value['relatedTo']) &&
    isTextOrNull(value['relation'])
  );
}
