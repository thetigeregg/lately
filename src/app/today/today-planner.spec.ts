import type { Interaction, Thread } from '../core/models/journal';
import { lastCaughtUp } from '../journal/last-caught-up';
import { newPersonDetails, type Person } from '../core/models/person';
import { nextBirthday, suggestPeople, type NewsItem, type ReminderContext } from './today-planner';

const DAY = '2027-06-15';

function context(
  name: string,
  lastDay: string | null,
  overrides: Partial<Person> = {},
  news: NewsItem[] = []
): ReminderContext {
  const person: Person = {
    ...newPersonDetails(name, 'keepInTouch'),
    id: name,
    snoozedUntil: null,
    skippedOn: null,
    createdAt: '',
    updatedAt: '',
    ...overrides,
  };
  const logged = lastDay ? ({ day: lastDay } as Interaction) : undefined;
  return {
    kind: 'person',
    target: person,
    last: lastCaughtUp(person, logged),
    waitingFor: '',
    news: news.map((item) => ({ ...item, talkedOn: item.talkedOn || (lastDay ?? '') })),
    askAbout: [],
  };
}

function news(title: string, day: string | null, about = ''): NewsItem {
  return { thread: { title, day } as Thread, about, talkedOn: '' };
}

function names(...contexts: ReminderContext[]): string[] {
  return suggestPeople(contexts, DAY).map(({ target }) => target.name);
}

describe('suggestPeople', () => {
  it('suggests someone once their rhythm is up, not before', () => {
    expect(names(context('Due', '2027-05-16'), context('Early', '2027-05-17'))).toEqual(['Due']);
    expect(names(context('Weekly', '2027-06-08', { rhythmDays: 7 }))).toEqual(['Weekly']);
  });

  it('goes by a rough answer until a later catch-up is logged', () => {
    const estimatedCatchUp = '2027-06-01';
    expect(names(context('Recent', null, { estimatedCatchUp }))).toEqual([]);
    const [suggestion] = suggestPeople(
      [context('Older', '2026-01-01', { estimatedCatchUp: '2027-04-01' })],
      DAY
    );
    expect(suggestion.reasons).toEqual(['Last caught up about 2 months ago']);
    expect(names(context('Logged', '2027-06-10', { estimatedCatchUp: '2027-01-01' }))).toEqual([]);
  });

  it('puts recent news first, then the most overdue, then people never logged', () => {
    expect(
      names(
        context('Never', null),
        context('Slightly', '2027-05-10'),
        context('Very', '2027-06-01', { rhythmDays: 7 }),
        context('News', '2027-06-01', {}, [news('Interview', '2027-06-14')])
      )
    ).toEqual(['News', 'Very', 'Slightly', 'Never']);
  });

  it('leaves out paused and snoozed people until their day', () => {
    const last = '2027-01-01';
    expect(
      names(
        context('Paused', last, { paused: true }),
        context('Snoozed', last, { snoozedUntil: '2027-06-16' }),
        context('Back', last, { snoozedUntil: DAY })
      )
    ).toEqual(['Back']);
  });

  it('skipping restarts the rhythm and drops earlier news', () => {
    const interview = [news('Interview', '2027-06-10')];
    expect(names(context('A', '2027-01-01', { skippedOn: '2027-06-12' }, interview))).toEqual([]);
    expect(names(context('A', '2027-01-01', { skippedOn: '2027-05-01' }))).toEqual(['A']);
  });

  it('ignores news that is old, still ahead, undated, or already talked about', () => {
    const items = [
      news('Old', '2027-05-31'),
      news('Ahead', '2027-06-16'),
      news('Today', DAY),
      news('Undated', null),
    ];
    expect(names(context('A', '2027-05-30', {}, items))).toEqual([]);
    expect(names(context('A', '2027-06-14', {}, [news('Talked', '2027-06-14')]))).toEqual([]);
  });

  it('gives reasons, naming whose news it is', () => {
    const [suggestion] = suggestPeople(
      [context('A', '2027-06-01', {}, [news('Starting school', '2027-06-14', 'Leo (child)')])],
      DAY
    );
    expect(suggestion.reasons).toEqual([
      'Leo (child): Starting school was yesterday',
      'Last caught up 2 weeks ago',
    ]);
    expect(suggestPeople([context('B', null)], DAY)[0].reasons).toEqual([
      'No catch-ups logged yet',
    ]);
    const waiting = { ...context('Parents', '2027-01-15'), waitingFor: 'Dad' };
    expect(suggestPeople([waiting], DAY)[0].reasons).toEqual([
      expect.stringMatching(/^Last caught up with Dad .* ago$/),
    ]);
  });

  it('names up to two people to ask about, with what is going on now', () => {
    const askAbout = ['Leo', 'Sam', 'Zoe'].map((name) => ({ personId: name, who: `${name} (x)` }));
    const about = (personId: string, title: string, day: string | null): NewsItem => {
      const item = news(title, day, `${personId} (x)`);
      return { ...item, thread: { ...item.thread, personId } };
    };
    const reasons = (...items: NewsItem[]): string[] =>
      suggestPeople([{ ...context('A', '2027-05-01', {}, items), askAbout }], DAY)[0].reasons;
    expect(reasons()[0]).toBe('Ask about Leo (x) and Sam (x)');
    expect(reasons(about('Leo', 'School', null)).slice(0, 2)).toEqual([
      'Ask about Leo (x): School',
      'Ask about Sam (x)',
    ]);
    expect(reasons(about('Leo', 'Exam', '2027-06-16'))[0]).toBe(
      'Ask about Leo (x): Exam, tomorrow'
    );
    // Recent news names Leo already, so the next two get a turn.
    expect(reasons(about('Leo', 'Exam', '2027-06-14')).slice(0, 2)).toEqual([
      'Leo (x): Exam was yesterday',
      'Ask about Sam (x) and Zoe (x)',
    ]);
  });

  it('is not due sooner because there is someone to ask about', () => {
    const askAbout = [{ personId: 'Leo', who: 'Leo' }];
    expect(names({ ...context('A', '2027-06-10'), askAbout })).toEqual([]);
  });
});

describe('nextBirthday', () => {
  it.each([
    ['1990-06-15', '2027-06-15', '2027-06-15', 37],
    ['1990-06-14', '2027-06-15', '2028-06-14', 38],
    ['--01-02', '2026-12-22', '2027-01-02', null],
    ['2000-02-29', '2027-01-01', '2027-02-28', 27],
    ['2000-02-29', '2028-01-01', '2028-02-29', 28],
    ['2027-12-30', '2026-12-22', '2027-12-30', 0],
    ['2028-01-02', '2026-12-22', '2028-01-02', 0],
  ])('%s from %s', (birthday, from, day, age) => {
    expect(nextBirthday(birthday, from)).toEqual({ day, age });
  });
});
