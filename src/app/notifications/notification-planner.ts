import type { ThreadKind } from '../core/models/journal';
import type { Person } from '../core/models/person';
import type { UserSettings } from '../core/models/settings';
import { toDay } from '../core/utils/day.util';
import { nextBirthday, suggestPeople, type ReminderContext } from '../today/today-planner';

/** How far ahead catch-up reminders are planned. Opening the app plans further. */
const PLAN_DAYS = 28;
/** iOS keeps only 64 waiting notifications: up to 28 daily reminders, the last one, and these. */
const MAX_DATED = 35;
/** Time to schedule the first one. Any longer could drop one that's already waiting. */
const MIN_LEAD_MS = 1000;

export interface PlannedNotification {
  at: Date;
  text: string;
  /** Where tapping it goes. */
  url: string;
}

/** Something with a date: going on in someone's life, or for me to do or tell them. */
export interface DatedThread {
  kind: ThreadKind;
  /** The person or group. */
  name: string;
  url: string;
  /** `YYYY-MM-DD`. */
  day: string;
  /** The last day I could have heard news about them, or empty. */
  heardOn: string;
}

/**
 * The notifications to have waiting, assuming nothing changes until they're
 * due. Only names are included, because they show on the lock screen.
 */
export function planNotifications(
  contexts: readonly ReminderContext[],
  people: readonly Person[],
  threads: readonly DatedThread[],
  settings: UserSettings,
  now: Date
): PlannedNotification[] {
  const earliest = new Date(now.getTime() + MIN_LEAD_MS);
  return [
    ...planNudges(contexts, settings.nudges, earliest),
    // Birthdays, news and promises share what's left, soonest first.
    ...[
      ...planBirthdays(people, settings.birthdays, earliest),
      ...planNews(threads, settings.news, earliest),
      ...planPromises(threads, settings.promises, earliest),
    ]
      .sort((a, b) => a.at.getTime() - b.at.getTime())
      .slice(0, MAX_DATED),
  ];
}

function planNudges(
  contexts: readonly ReminderContext[],
  { enabled, weekdays, time, maxPeople }: UserSettings['nudges'],
  earliest: Date
): PlannedNotification[] {
  if (!enabled || contexts.length === 0) {
    return [];
  }
  const planned: PlannedNotification[] = [];
  // One more week always holds the first reminder day past the plan.
  for (let days = 0; days < PLAN_DAYS + 7; days++) {
    const at = atTime(earliest, days, time);
    if (at < earliest || !weekdays.includes(at.getDay())) {
      continue;
    }
    if (days >= PLAN_DAYS) {
      planned.push({ at, text: 'Open Lately to keep reminders going', url: '/tabs/today' });
      break;
    }
    const names = suggestPeople(contexts, toDay(at))
      .slice(0, maxPeople)
      .map(({ target }) => target.name);
    if (names.length > 0) {
      planned.push({ at, text: `Time to catch up with ${listNames(names)}`, url: '/tabs/today' });
    }
  }
  return planned;
}

function planBirthdays(
  people: readonly Person[],
  { enabled, time }: UserSettings['birthdays'],
  earliest: Date
): PlannedNotification[] {
  if (!enabled) {
    return [];
  }
  // Today's birthdays are next year's once the time has passed.
  const from = atTime(earliest, atTime(earliest, 0, time) < earliest ? 1 : 0, time);
  return people.flatMap((person) => {
    const wanted = person.kind === 'context' ? person.remindBirthday : !person.paused;
    if (!person.birthday || !wanted) {
      return [];
    }
    const [year, month, date] = nextBirthday(person.birthday, toDay(from))
      .day.split('-')
      .map(Number);
    return [
      {
        at: atTime(new Date(year, month - 1, date), 0, time),
        text: `It's ${person.name}'s birthday`,
        url: `/tabs/people/${person.id}`,
      },
    ];
  });
}

/** One for each person or group a day, which opens their page. */
function planNews(
  threads: readonly DatedThread[],
  { enabled, time, when }: UserSettings['news'],
  earliest: Date
): PlannedNotification[] {
  if (!enabled) {
    return [];
  }
  return planOncePerDay(
    threads.filter(({ kind, day, heardOn }) => kind === 'theirs' && heardOn < day),
    when === 'dayAfter' ? 1 : 0,
    time,
    earliest,
    (name) =>
      when === 'dayAfter'
        ? `Ask how things went for ${name}`
        : `Something's happening today for ${name}`
  );
}

/** Having caught up doesn't matter: a promise is open until it's resolved. */
function planPromises(
  threads: readonly DatedThread[],
  { enabled, time }: UserSettings['promises'],
  earliest: Date
): PlannedNotification[] {
  if (!enabled) {
    return [];
  }
  return planOncePerDay(
    threads.filter(({ kind }) => kind === 'mine'),
    0,
    time,
    earliest,
    (name) => `Something for you to do today, for ${name}`
  );
}

function planOncePerDay(
  threads: readonly DatedThread[],
  daysAfter: number,
  time: string,
  earliest: Date,
  textFor: (name: string) => string
): PlannedNotification[] {
  const planned = new Map<string, PlannedNotification>();
  for (const { name, url, day } of threads) {
    const [year, month, date] = day.split('-').map(Number);
    const at = atTime(new Date(year, month - 1, date), daysAfter, time);
    if (at >= earliest) {
      planned.set(`${day} ${url}`, { at, text: textFor(name), url });
    }
  }
  return [...planned.values()];
}

/** `HH:mm` local time, `days` after `date`. */
function atTime(date: Date, days: number, time: string): Date {
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, hours, minutes);
}

/** "Nina", "Nina and Theo", "Nina, Theo, and Ray". */
function listNames(names: readonly string[]): string {
  return new Intl.ListFormat('en', { type: 'conjunction' }).format(names);
}
