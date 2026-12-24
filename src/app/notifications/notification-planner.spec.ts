import { newPersonDetails, type Person } from '../core/models/person';
import { DEFAULT_SETTINGS, type UserSettings } from '../core/models/settings';
import { lastCaughtUp } from '../journal/last-caught-up';
import {
  planNotifications,
  type DatedThread,
  type PlannedNotification,
} from './notification-planner';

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
    askAbout: [],
    news: [],
  }));
  return planNotifications(contexts, people, [], wanted, NOW);
}

function settings(
  nudges: Partial<UserSettings['nudges']>,
  birthdays: Partial<UserSettings['birthdays']> = {}
): UserSettings {
  return {
    nudges: { ...DEFAULT_SETTINGS.nudges, ...nudges },
    birthdays: { ...DEFAULT_SETTINGS.birthdays, ...birthdays },
    news: DEFAULT_SETTINGS.news,
    promises: DEFAULT_SETTINGS.promises,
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
      person('Leo', { birthday: '2020-03-06', kind: 'context' }),
      // Paused before becoming context only, where that can't be seen.
      person('Alex', {
        birthday: '2001-03-07',
        kind: 'context',
        paused: true,
        remindBirthday: true,
      }),
    ];
    expect(plan(people, birthdays)).toEqual([
      { at: new Date(2027, 2, 2, 9, 0), text: "It's Theo's birthday", url: '/tabs/people/theo' },
      { at: new Date(2027, 2, 7, 9, 0), text: "It's Alex's birthday", url: '/tabs/people/alex' },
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

describe('planNotifications for dated news', () => {
  const news = (name: string, day: string, heardOn = ''): DatedThread => ({
    kind: 'theirs',
    name,
    day,
    heardOn,
    url: `/${name}`,
  });
  const planNews = (
    items: DatedThread[],
    change: Partial<UserSettings['news']> = {}
  ): PlannedNotification[] =>
    planNotifications(
      [],
      [],
      items,
      { ...DEFAULT_SETTINGS, news: { enabled: true, time: '09:00', when: 'dayOf', ...change } },
      NOW
    );

  it('reminds on the day, once for each person', () => {
    const items = [
      news('Theo', '2027-03-05'),
      news('Nina', '2027-03-04'),
      news('Ray', '2027-03-05'),
    ];
    expect(planNews([...items, news('Ray', '2027-03-05')])).toEqual([
      { at: new Date(2027, 2, 4, 9), text: "Something's happening today for Nina", url: '/Nina' },
      { at: new Date(2027, 2, 5, 9), text: "Something's happening today for Theo", url: '/Theo' },
      { at: new Date(2027, 2, 5, 9), text: "Something's happening today for Ray", url: '/Ray' },
    ]);
    expect(planNews(items, { enabled: false })).toEqual([]);
  });

  it('can remind the day after, also of what is on today', () => {
    // It's past nine on March 1.
    const today = [news('Nina', '2027-03-01')];
    expect(planNews(today)).toEqual([]);
    expect(planNews(today, { when: 'dayAfter' })).toMatchObject([
      { at: new Date(2027, 2, 2, 9), text: 'Ask how things went for Nina' },
    ]);
  });

  it('leaves out what I have heard about since, not before', () => {
    const items = [
      news('Nina', '2027-03-01', '2027-03-01'),
      news('Ray', '2027-03-01', '2027-02-28'),
    ];
    expect(planNews(items, { when: 'dayAfter' }).map(({ url }) => url)).toEqual(['/Ray']);
  });

  it('reminds of promises that day, even after catching up', () => {
    const promise: DatedThread = { ...news('Nina', '2027-03-04', '2027-03-04'), kind: 'mine' };
    const items = [promise, promise, news('Ray', '2027-03-04')];
    const planPromises = (enabled: boolean): PlannedNotification[] =>
      planNotifications(
        [],
        [],
        items,
        { ...DEFAULT_SETTINGS, promises: { enabled, time: '08:00' } },
        NOW
      );
    expect(planPromises(true)).toEqual([
      {
        at: new Date(2027, 2, 4, 8),
        text: 'Something for you to do today, for Nina',
        url: '/Nina',
      },
    ]);
    expect(planPromises(false)).toEqual([]);
    expect(planNews(items).map(({ url }) => url)).toEqual(['/Ray']);
  });

  it('stays within what iOS keeps, together with the rest', () => {
    const many = Array.from({ length: 28 }, (_, index) => index + 1);
    const days = many.map((date) => `2027-04-${String(date).padStart(2, '0')}`);
    const people = days.map((day, index) => person(`P${String(index)}`, { birthday: day }));
    const contexts = people.map((target) => ({
      kind: 'person' as const,
      target,
      last: lastCaughtUp(target, undefined),
      waitingFor: '',
      askAbout: [],
      news: [],
    }));
    const planned = planNotifications(
      contexts,
      people,
      days.map((day) => news('Nina', day)),
      {
        nudges: { ...DEFAULT_SETTINGS.nudges, enabled: true, weekdays: [0, 1, 2, 3, 4, 5, 6] },
        birthdays: { enabled: true, time: '09:00' },
        news: { enabled: true, time: '09:00', when: 'dayOf' },
        promises: { enabled: true, time: '09:00' },
      },
      NOW
    );
    expect(planned.length).toBeGreaterThan(60);
    expect(planned.length).toBeLessThanOrEqual(64);
  });
});

describe('planNotifications at times I chose', () => {
  const thread = (change: Partial<DatedThread>): DatedThread => ({
    kind: 'mine',
    name: 'Nina',
    url: '/nina',
    day: '2027-03-04',
    heardOn: '',
    reminder: { day: '2027-03-04', time: '16:00' },
    ...change,
  });
  const allOn: UserSettings = {
    ...DEFAULT_SETTINGS,
    news: { enabled: true, time: '09:00', when: 'dayOf' },
    promises: { enabled: true, time: '09:00' },
  };

  it('uses the chosen time instead of the settings, on or off', () => {
    const expected = [
      {
        at: new Date(2027, 2, 4, 16),
        text: 'Something for you to do today, for Nina',
        url: '/nina',
      },
    ];
    expect(planNotifications([], [], [thread({})], DEFAULT_SETTINGS, NOW)).toEqual(expected);
    expect(planNotifications([], [], [thread({})], allOn, NOW)).toEqual(expected);
  });

  it('sends each time separately, but the same one once', () => {
    const items = [
      thread({}),
      thread({}),
      thread({ reminder: { day: '2027-03-04', time: '18:00' } }),
      thread({ reminder: null }),
    ];
    const hours = planNotifications([], [], items, allOn, NOW).map(({ at }) => at.getHours());
    expect(hours).toEqual([9, 16, 18]);
  });

  it('fits the words to the day, even after catching up', () => {
    const texts = (kind: DatedThread['kind']): string[] =>
      ['2027-03-03', '2027-03-04', '2027-03-05'].map((day) => {
        const item = thread({ kind, heardOn: '2027-03-04', reminder: { day, time: '19:00' } });
        return planNotifications([], [], [item], DEFAULT_SETTINGS, NOW)[0].text;
      });
    expect(texts('theirs')).toEqual([
      "Something's coming up for Nina",
      "Something's happening today for Nina",
      'Ask how things went for Nina',
    ]);
    expect(texts('mine')).toEqual([
      'Something for you to do, for Nina',
      'Something for you to do today, for Nina',
      'Something for you to do, for Nina',
    ]);
  });

  it('leaves out a time that has passed', () => {
    const item = thread({ day: '2027-03-01', reminder: { day: '2027-03-01', time: '11:59' } });
    expect(planNotifications([], [], [item], DEFAULT_SETTINGS, NOW)).toEqual([]);
  });

  describe('for a snooze', () => {
    const snoozed: Partial<Person> = {
      snoozedUntil: '2027-03-07',
      snoozeReminder: { time: '15:00', setOn: '2027-03-01' },
    };

    it('reminds then with reminders off, unless paused or caught up since', () => {
      expect(plan([person('Theo', snoozed)], DEFAULT_SETTINGS)).toEqual([
        {
          at: new Date(2027, 2, 7, 15),
          text: 'Time to catch up with Theo',
          url: '/tabs/people/theo',
        },
      ]);
      const quiet = [
        { ...snoozed, paused: true },
        { ...snoozed, estimatedCatchUp: '2027-03-01' },
        { ...snoozed, snoozeReminder: null },
        { ...snoozed, snoozedUntil: '2027-02-28' },
      ];
      for (const change of quiet) {
        expect(plan([person('Theo', change)], DEFAULT_SETTINGS)).toEqual([]);
      }
    });

    it('opens the group for a group', () => {
      const context = {
        kind: 'group' as const,
        target: person('Riveras', snoozed),
        last: null,
        waitingFor: '',
        askAbout: [],
        news: [],
      };
      expect(planNotifications([context], [], [], DEFAULT_SETTINGS, NOW)[0].url).toBe(
        '/tabs/people/group/riveras'
      );
    });

    it('keeps them out of regular reminders until that time', () => {
      const nudgesAt = (time: string): PlannedNotification[] =>
        plan([person('Theo', snoozed)], settings({ enabled: true, weekdays: [0], time }));
      expect(nudgesAt('14:00')[0].at).toEqual(new Date(2027, 2, 14, 14));
      expect(nudgesAt('18:00')[0].at).toEqual(new Date(2027, 2, 7, 18));
    });
  });
});
