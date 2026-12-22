import { newPersonDetails, type Person } from '../core/models/person';
import { DEFAULT_SETTINGS, type UserSettings } from '../core/models/settings';
import type { PersonContext } from '../today/today-planner';
import { planNotifications } from './notification-planner';

// A Monday, at noon.
const NOW = new Date(2027, 2, 1, 12, 0);

function context(name: string, change: Partial<Person> = {}): PersonContext {
  const person: Person = {
    ...newPersonDetails(name, 'keepInTouch'),
    id: name.toLowerCase(),
    snoozedUntil: null,
    skippedOn: null,
    createdAt: '',
    updatedAt: '',
    ...change,
  };
  return { person, lastCatchUp: undefined, news: [] };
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
    const nina = context('Nina', { birthday: '1990-03-20' });
    expect(planNotifications([nina], DEFAULT_SETTINGS, NOW)).toEqual([]);
  });

  it('reminds on the chosen days for four weeks, then asks to open the app', () => {
    const planned = planNotifications([context('Nina')], settings({ enabled: true }), NOW);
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
    const theo = context('Theo', { estimatedCatchUp: '2027-02-10' });
    const planned = planNotifications([theo], settings({ enabled: true }), NOW);
    expect(planned[0].at).toEqual(new Date(2027, 2, 14, 18, 0));
  });

  it('names no more people than the limit', () => {
    const people = ['Nina', 'Ray', 'Theo', 'Uma'].map((name) => context(name));
    const texts = (maxPeople: number): string =>
      planNotifications(people, settings({ enabled: true, maxPeople }), NOW)[0].text;
    expect(texts(2)).toBe('Time to catch up with Nina and Ray');
    expect(texts(3)).toBe('Time to catch up with Nina, Ray, and Theo');
  });

  it('skips a time that has passed or is about to', () => {
    const first = (time: string): Date =>
      planNotifications([context('Nina')], settings({ enabled: true, weekdays: [1], time }), NOW)[0]
        .at;
    expect(first('12:02')).toEqual(new Date(2027, 2, 1, 12, 2));
    expect(first('12:00')).toEqual(new Date(2027, 2, 8, 12, 0));
  });

  it('reminds of birthdays, next year once the time has passed', () => {
    const birthdays = settings({}, { enabled: true });
    const people = [
      context('Nina', { birthday: '1990-03-01' }),
      context('Theo', { birthday: '--03-02' }),
      context('Ray', { birthday: '1960-03-05', paused: true }),
    ];
    expect(planNotifications(people, birthdays, NOW)).toEqual([
      { at: new Date(2027, 2, 2, 9, 0), text: "It's Theo's birthday", url: '/tabs/people/theo' },
      { at: new Date(2028, 2, 1, 9, 0), text: "It's Nina's birthday", url: '/tabs/people/nina' },
    ]);
  });

  it('stays within the 64 notifications iOS keeps', () => {
    const people = Array.from({ length: 50 }, (_, index) =>
      context(`Person ${String(index)}`, { birthday: '1990-06-01' })
    );
    const daily = settings({ enabled: true, weekdays: [0, 1, 2, 3, 4, 5, 6] }, { enabled: true });
    expect(planNotifications(people, daily, NOW).length).toBeLessThanOrEqual(64);
  });
});
