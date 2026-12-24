import type { Thread } from '../core/models/journal';
import { describeLastCaughtUp, type LastCaughtUp } from '../journal/last-caught-up';
import type { Person } from '../core/models/person';
import { daysBetween, relativeDay, toDay } from '../core/utils/day.util';

/** How far ahead "Coming up" looks. */
export const COMING_UP_DAYS = 14;
/** How long after something happens it's still worth asking about. */
const ASK_ABOUT_DAYS = 14;
/** How many people a suggestion says to ask about, besides those with recent news. */
const MAX_ASK_ABOUT = 2;

/** Something going on with someone, or with a person connected to them. */
export interface NewsItem {
  thread: Thread;
  /** Whose news it is, such as "Leo (child)"; empty for the person's own. */
  about: string;
  /** The last catch-up where it could have come up, or empty. */
  talkedOn: string;
}

/** Someone context only to ask about, news or not. */
export interface AskAbout {
  personId: string;
  /** Such as "Leo (child)". */
  who: string;
}

/** What a person and a group have in common for reminders. */
export type ReminderTarget = Pick<
  Person,
  'id' | 'name' | 'rhythmDays' | 'paused' | 'snoozedUntil' | 'snoozeReminder' | 'skippedOn'
>;

export interface ReminderContext {
  kind: 'person' | 'group';
  target: ReminderTarget;
  last: LastCaughtUp | null;
  /** The member a group is waiting for, or empty. */
  waitingFor: string;
  news: readonly NewsItem[];
  /** Everyone to ask about, those whose turn it is first. */
  askAbout: readonly AskAbout[];
}

export interface Suggestion {
  kind: ReminderContext['kind'];
  target: ReminderTarget;
  reasons: string[];
}

/**
 * Who to reach out to on `day` at `time` (`HH:mm`), most pressing first: those something just
 * happened to, then those most overdue for their rhythm, then those with no
 * known catch-up. Skipping someone restarts their rhythm.
 */
export function suggestPeople(
  contexts: readonly ReminderContext[],
  day: string,
  time = '23:59'
): Suggestion[] {
  return contexts
    .flatMap((context) => {
      const ranked = rank(context, day, time);
      return ranked ? [ranked] : [];
    })
    .sort((a, b) => b.rank - a.rank || a.target.name.localeCompare(b.target.name))
    .map(({ kind, target, reasons }) => ({ kind, target, reasons }));
}

function rank(
  { kind, target, last, waitingFor, news, askAbout }: ReminderContext,
  day: string,
  time: string
): (Suggestion & { rank: number }) | null {
  if (target.paused || isSnoozed(target, day, time)) {
    return null;
  }

  const since = [last?.day ?? '', target.skippedOn ?? ''].sort().at(-1) ?? '';
  const happened = news.filter(
    ({ thread, talkedOn }) =>
      thread.day &&
      thread.day > talkedOn &&
      thread.day > (target.skippedOn ?? '') &&
      thread.day < day &&
      daysBetween(thread.day, day) <= ASK_ABOUT_DAYS
  );
  const overdue = since ? daysBetween(since, day) / target.rhythmDays : 0;
  if (happened.length === 0 && since && overdue < 1) {
    return null;
  }

  const reasons = happened.map(
    ({ thread, about }) =>
      `${about ? `${about}: ` : ''}${thread.title} was ${relativeDay(thread.day ?? day, day)}`
  );
  const alreadyNamed = new Set(happened.map(({ thread }) => thread.personId));
  reasons.push(
    ...describeAskAbout(
      askAbout.filter(({ personId }) => !alreadyNamed.has(personId)).slice(0, MAX_ASK_ABOUT),
      news,
      day
    ),
    describeLastCaughtUp(last, day, waitingFor)
  );
  return { kind, target, reasons, rank: (happened.length > 0 ? 1_000_000 : 0) + overdue };
}

/** What's going on with each of them now or, for those with nothing, just their names together. */
function describeAskAbout(
  people: readonly AskAbout[],
  news: readonly NewsItem[],
  day: string
): string[] {
  const names: string[] = [];
  const withNews: string[] = [];
  for (const { personId, who } of people) {
    const thread = news.find(
      (item) => item.thread.personId === personId && (!item.thread.day || item.thread.day >= day)
    )?.thread;
    if (thread) {
      const when = thread.day ? `, ${relativeDay(thread.day, day)}` : '';
      withNews.push(`Ask about ${who}: ${thread.title}${when}`);
    } else {
      names.push(who);
    }
  }
  return [...withNews, ...(names.length > 0 ? [askAboutLine(names)] : [])];
}

/** "Ask about Leo (child) and Sam (spouse)". */
export function askAboutLine(names: readonly string[]): string {
  return `Ask about ${new Intl.ListFormat('en').format(names)}`;
}

function isSnoozed(
  { snoozedUntil, snoozeReminder }: ReminderTarget,
  day: string,
  time: string
): boolean {
  return (
    snoozedUntil !== null &&
    (snoozedUntil > day || (snoozedUntil === day && (snoozeReminder?.time ?? '') > time))
  );
}

/** The next time a birthday (`YYYY-MM-DD` or `--MM-DD`) comes around, on or after `day`. */
export function nextBirthday(birthday: string, day: string): { day: string; age: number | null } {
  const [month, date] = birthday.slice(-5).split('-').map(Number);
  const bornIn = birthday.startsWith('--') ? null : Number(birthday.slice(0, 4));
  const thisYear = Number(day.slice(0, 4));
  const inYear = (year: number): string => {
    // February 29 is celebrated on the 28th in other years.
    const lastDate = new Date(year, month, 0).getDate();
    return toDay(new Date(year, month - 1, Math.min(date, lastDate)));
  };
  const upcoming = inYear(thisYear) >= day ? thisYear : thisYear + 1;
  // A due date is a birthday from that year on.
  const year = Math.max(upcoming, bornIn ?? 0);
  return { day: inYear(year), age: bornIn === null ? null : year - bornIn };
}
