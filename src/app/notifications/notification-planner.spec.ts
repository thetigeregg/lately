import { newPersonDetails, type Person } from '../core/models/person';
import { DEFAULT_SETTINGS, type UserSettings } from '../core/models/settings';
import { lastCaughtUp } from '../journal/last-caught-up';
import { planNotifications, type PlannedNotification } from './notification-planner';

// A Monday, at noon.
const NOW = new Date(2027, 2, 1, 12, 0);

function person(name: string, change: Partial<Person> = {}): Person {
  return {
    ...newPersonDetails(name, 'keepInTouch'),
    id: name.toLowerCase(),
    snoozedUntil: null,
    skippedOn: null,
    createdAt: '',
    updatedAt: '',
    ...change,
  };
}

/** With nobody in a group. */
function plan(people: Person[], wanted: UserSettings): PlannedNotification[] {
  const contexts = people.map((target) => ({
    kind: 'person' as const,
    target,
    last: lastCaughtUp(target, undefined),
    waitingFor: '',
    news: [],
  }));
  return planNotifications(contexts, people, wanted, NOW);
}

function settings(
  nudges: Partial<UserSettings['nudges']>,
  birthdays: Partial<UserSettings['birthdays']> = {}
): UserSettings {
  return {
    nudges: { ...DEFAULT_SETTINGS.nudges, ...nudges },
    birthdays: { ...DEFAULT_SETTINGS.birthdays, ...birthdays },
  };
}

describe('planNotifications', () => {
  it('plans nothing while reminders are off', () => {
    const nina = person('Nina', { birthday: '1990-03-20' });
    expect(plan([nina], DEFAULT_SETTINGS)).toEqual([]);
  });

  it('reminds on the chosen days for four weeks, then asks to open the app', () => {
    const planned = plan([person('Nina')], settings({ enabled: true }));
    expect(planned).toHaveLength(9);
    expect(planned[0]).toEqual({
      at: new Date(2027, 2, 3, 18, 0),
      text: 'Time to catch up with Nina',
      url: '/tabs/today',
    });
    expect(planned[1].at).toEqual(new Date(2027, 2, 7, 18, 0));
    expect(planned[8]).toMatchObject({
      at: new Date(2027, 2, 31, 18, 0),
      text: 'Open Lately to keep reminders going',
    });
  });

  it('only names people who will be due that day', () => {
    // Due 30 days later, on March 12.
    const theo = person('Theo', { estimatedCatchUp: '2027-02-10' });
    const planned = plan([theo], settings({ enabled: true }));
    expect(planned[0].at).toEqual(new Date(2027, 2, 14, 18, 0));
  });

  it('names no more people than the limit', () => {
    const people = ['Nina', 'Ray', 'Theo', 'Uma'].map((name) => person(name));
    const texts = (maxPeople: number): string =>
      plan(people, settings({ enabled: true, maxPeople }))[0].text;
    expect(texts(2)).toBe('Time to catch up with Nina and Ray');
    expect(texts(3)).toBe('Time to catch up with Nina, Ray, and Theo');
  });

  it('skips a time that has passed or is about to', () => {
    const first = (time: string): Date =>
      plan([person('Nina')], settings({ enabled: true, weekdays: [1], time }))[0].at;
    expect(first('12:01')).toEqual(new Date(2027, 2, 1, 12, 1));
    expect(first('12:00')).toEqual(new Date(2027, 2, 8, 12, 0));
  });

  it('reminds of birthdays, next year once the time has passed', () => {
    const birthdays = settings({}, { enabled: true });
    const people = [
      person('Nina', { birthday: '1990-03-01' }),
      person('Theo', { birthday: '--03-02' }),
      person('Ray', { birthday: '1960-03-05', paused: true }),
    ];
    expect(plan(people, birthdays)).toEqual([
      { at: new Date(2027, 2, 2, 9, 0), text: "It's Theo's birthday", url: '/tabs/people/theo' },
      { at: new Date(2028, 2, 1, 9, 0), text: "It's Nina's birthday", url: '/tabs/people/nina' },
    ]);
  });

  it('stays within the 64 notifications iOS keeps', () => {
    const people = Array.from({ length: 50 }, (_, index) =>
      person(`Person ${String(index)}`, { birthday: '1990-06-01' })
    );
    const daily = settings({ enabled: true, weekdays: [0, 1, 2, 3, 4, 5, 6] }, { enabled: true });
    expect(plan(people, daily).length).toBeLessThanOrEqual(64);
  });
});
