import type { ThreadKind } from '../core/models/journal';
import { toDay } from '../core/utils/day.util';

const DAYS_AHEAD = 14;

/** Something Claude found in a note, still with placeholders for names. */
export interface FoundItem {
  person: string;
  title: string;
  kind: ThreadKind;
  /** `YYYY-MM-DD`, when the note names an exact day. */
  day: string | null;
}

export interface MentionedPerson {
  name: string;
  relatedTo: string | null;
  relation: string | null;
}

export interface NoteReading {
  items: FoundItem[];
  people: MentionedPerson[];
}

/** My promises are their own list, because models are worse at flagging each entry. */
export const INSTRUCTIONS = `You read a private note someone wrote after talking with a friend or relative, and list what they may want to follow up on. List only what the note says. Never guess.

Reply with one JSON object with three lists:
- "news": things going on in people's lives that are worth asking about next time. One entry per event. "person" is whose news it is.
- "myPromises": only things the writer said they would do ("I promised", "I said I'd"). "person" is who it's for.
- "people": every other person named in the note, not the person the writer talked to. "relation" is what they are to "relatedTo", such as "son".

"what" is a short title of at most 8 words, without the person's name at the start. "day" is the exact day as YYYY-MM-DD if the note gives one, using the calendar for words like "next Thursday", or null. If the time isn't an exact day ("in June", "next month"), use null and put the time in "what". Leave out small talk, feelings about something already listed, and things that are over and done. Use [] for an empty list.

Names may be replaced by placeholders such as Person1. Use them exactly as written.

Example
Written on Monday 2027-04-26.
I talked to: Person1
Note:
Person1's son Felix has a piano recital on May 2. They're moving in the fall. I said I'd lend Person1 my ladder. Nice weather.
Reply:
{"news":[{"person":"Felix","what":"Piano recital","day":"2027-05-02"},{"person":"Person1","what":"Moving in the fall","day":null}],"myPromises":[{"person":"Person1","what":"Lend my ladder","day":null}],"people":[{"name":"Felix","relatedTo":"Person1","relation":"son"}]}`;

export function noteText(talkedTo: readonly string[], note: string): string {
  return `I talked to: ${talkedTo.join(' and ')}\nNote:\n${note}`;
}

/** The message for one note. Weekdays are listed, since models miscount them. */
export function noteMessage(noteText: string, day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  const dayAt = (offset: number): string => {
    const at = new Date(year, month - 1, date + offset);
    return `${at.toLocaleDateString('en-US', { weekday: 'long' })} ${toDay(at)}`;
  };
  const calendar = Array.from({ length: DAYS_AHEAD }, (_, index) => dayAt(index + 1));
  return [`Written on ${dayAt(0)}.`, `Calendar: ${calendar.join(', ')}.`, noteText].join('\n');
}

const text = { type: 'string' } as const;
const textOrNull = { anyOf: [{ type: 'string' }, { type: 'null' }] } as const;
const entries = {
  type: 'array',
  items: {
    type: 'object',
    properties: { person: text, what: text, day: textOrNull },
    required: ['person', 'what', 'day'],
    additionalProperties: false,
  },
} as const;

/** What the reply has to look like. */
export const REPLY_SCHEMA = {
  type: 'object',
  properties: {
    news: entries,
    myPromises: entries,
    people: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: text, relatedTo: textOrNull, relation: textOrNull },
        required: ['name', 'relatedTo', 'relation'],
        additionalProperties: false,
      },
    },
  },
  required: ['news', 'myPromises', 'people'],
  additionalProperties: false,
} as const;

interface Reply {
  news: { person: string; what: string; day: string | null }[];
  myPromises: Reply['news'];
  people: MentionedPerson[];
}

/** Reads a complete reply; its shape is guaranteed by the schema, but not that days exist. */
export function readReply(reply: string): NoteReading {
  const { news, myPromises, people } = JSON.parse(reply) as Reply;
  const itemsOf = (list: Reply['news'], kind: ThreadKind): FoundItem[] =>
    list
      .filter(({ what }) => what.trim())
      .map(({ person, what, day }) => ({
        person: person.trim(),
        title: what.trim(),
        kind,
        day: day && isRealDay(day) ? day : null,
      }));
  return { items: [...itemsOf(news, 'theirs'), ...itemsOf(myPromises, 'mine')], people };
}

function isRealDay(day: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  return (
    match !== null &&
    toDay(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) === day
  );
}
