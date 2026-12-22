import type { Interaction, Thread } from '../core/models/journal';
import { describeLastCaughtUp, lastCaughtUp } from '../journal/last-caught-up';
import type { Person } from '../core/models/person';
import { daysBetween, relativeDay, toDay } from '../core/utils/day.util';

/** How far ahead "Coming up" looks. */
export const COMING_UP_DAYS = 14;
/** How long after something happens it's still worth asking about. */
const ASK_ABOUT_DAYS = 14;

/** Something going on with someone, or with a person connected to them. */
export interface NewsItem {
  thread: Thread;
  /** Whose news it is, such as "Leo (child)"; empty for the person's own. */
  about: string;
}

export interface PersonContext {
  person: Person;
  lastCatchUp: Interaction | undefined;
  news: readonly NewsItem[];
}

export interface Suggestion {
  person: Person;
  reasons: string[];
}

/**
 * Who to reach out to on `day`, most pressing first: people something just
 * happened to, then those most overdue for their rhythm, then those with no
 * known catch-up. Skipping someone restarts their rhythm.
 */
export function suggestPeople(contexts: readonly PersonContext[], day: string): Suggestion[] {
  return contexts
    .flatMap((context) => {
      const ranked = rank(context, day);
      return ranked ? [ranked] : [];
    })
    .sort((a, b) => b.rank - a.rank || a.person.name.localeCompare(b.person.name))
    .map(({ person, reasons }) => ({ person, reasons }));
}

function rank(
  { person, lastCatchUp, news }: PersonContext,
  day: string
): (Suggestion & { rank: number }) | null {
  if (
    person.kind !== 'keepInTouch' ||
    person.paused ||
    (person.snoozedUntil && person.snoozedUntil > day)
  ) {
    return null;
  }

  const last = lastCaughtUp(person, lastCatchUp);
  const since = [last?.day ?? '', person.skippedOn ?? ''].sort().at(-1) ?? '';
  const happened = news.filter(
    ({ thread }) =>
      thread.day &&
      thread.day > since &&
      thread.day < day &&
      daysBetween(thread.day, day) <= ASK_ABOUT_DAYS
  );
  const overdue = since ? daysBetween(since, day) / person.rhythmDays : 0;
  if (happened.length === 0 && since && overdue < 1) {
    return null;
  }

  const reasons = happened.map(
    ({ thread, about }) =>
      `${about ? `${about}: ` : ''}${thread.title} was ${relativeDay(thread.day ?? day, day)}`
  );
  reasons.push(describeLastCaughtUp(last, day));
  return { person, reasons, rank: (happened.length > 0 ? 1_000_000 : 0) + overdue };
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
  const year = inYear(thisYear) >= day ? thisYear : thisYear + 1;
  return { day: inYear(year), age: bornIn === null ? null : year - bornIn };
}
