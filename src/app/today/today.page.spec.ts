import { TestBed } from '@angular/core/testing';
import { ActionSheetController, AlertController } from '@ionic/angular';
import { vi } from 'vitest';
import { STORAGE_ENGINE } from '../core/data/storage-engine';
import { newPersonDetails, type Person } from '../core/models/person';
import { toDay, today } from '../core/utils/day.util';
import { timeThere } from '../core/utils/time-zone.util';
import { GroupsService } from '../groups/groups.service';
import { JournalService } from '../journal/journal.service';
import { PeopleService } from '../people/people.service';
import { TodayPage } from './today.page';

const saved = (): Promise<void> => Promise.resolve();
const storage = {
  putPerson: saved,
  putGroup: saved,
  putRelationship: saved,
  putThread: saved,
  putInteraction: saved,
  runInTransaction: (_scope: unknown, action: () => Promise<unknown>) => action(),
};
const sheets = {
  create: vi.fn((_options: { buttons: { text: string; handler?: () => void }[] }) =>
    Promise.resolve({ present: saved })
  ),
};

function inDays(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toDay(date);
}

describe('TodayPage', () => {
  let page: TodayPage;
  let people: PeopleService;
  let journal: JournalService;
  let nina: Person;

  beforeEach(async () => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: STORAGE_ENGINE, useValue: storage },
        { provide: AlertController, useValue: {} },
        { provide: ActionSheetController, useValue: sheets },
      ],
    });
    TestBed.overrideComponent(TodayPage, { set: { template: '', imports: [] } });
    await TestBed.compileComponents();
    people = TestBed.inject(PeopleService);
    journal = TestBed.inject(JournalService);
    nina = await people.add(newPersonDetails('Nina', 'keepInTouch'));
    page = TestBed.createComponent(TodayPage).componentInstance;
  });

  async function choose(text: string): Promise<void> {
    await page.notNow(page.suggestions()[0]);
    const { buttons } = sheets.create.mock.calls[0][0];
    buttons.find((button) => button.text === text)?.handler?.();
    await new Promise((resolve) => setTimeout(resolve));
  }

  it('shows a few people at a time, and all on request', async () => {
    await people.add(newPersonDetails('Theo', 'keepInTouch'));
    await people.add(newPersonDetails('Ray', 'keepInTouch'));
    expect(page.shown()).toHaveLength(2);
    page.showAll.set(true);
    expect(page.shown()).toHaveLength(3);
  });

  it('says what time it is for people in another time zone', async () => {
    // One of these is always in another zone than this computer.
    const zones = ['Asia/Tokyo', 'America/Lima'];
    const away = zones.find((zone) => timeThere(zone)) ?? '';
    const time = timeThere(away)?.time ?? '';
    const details = { ...newPersonDetails('Theo', 'keepInTouch'), timeZone: away };
    const theo = await people.add(details);
    await people.update(nina.id, { ...nina, timeZone: away });
    const { id } = await TestBed.inject(GroupsService).add({
      name: 'The Riveras',
      memberIds: [nina.id, theo.id],
      rhythmDays: 30,
      catchUpWith: 'anyone',
      paused: false,
    });
    expect(page.suggestions()[0].target.id).toBe(id);
    expect(page.timesFor(page.suggestions()[0])).toEqual([`It's ${time} for Nina and Theo`]);
  });

  it('lists what a group has coming up, and what I said I would do for it', async () => {
    const theo = await people.add(newPersonDetails('Theo', 'keepInTouch'));
    const { id } = await TestBed.inject(GroupsService).add({
      name: 'The Riveras',
      memberIds: [nina.id, theo.id],
      rhythmDays: 30,
      catchUpWith: 'anyone',
      paused: false,
    });
    const thread = { personId: '', groupId: id, day: inDays(3) };
    await journal.addThread({ ...thread, kind: 'theirs', title: 'Moving house' });
    await journal.addThread({ ...thread, kind: 'mine', title: 'Lend them boxes' });
    expect(page.comingUp()).toMatchObject([
      { about: 'The Riveras', title: 'Moving house', link: ['/tabs/people/group', id] },
    ]);
    expect(page.promises()).toMatchObject([
      { name: 'The Riveras', thread: { title: 'Lend them boxes' } },
    ]);
  });

  it('shows a group once instead of its members, and snoozes it', async () => {
    const theo = await people.add(newPersonDetails('Theo', 'keepInTouch'));
    const groups = TestBed.inject(GroupsService);
    const { id } = await groups.add({
      name: 'The Riveras',
      memberIds: [nina.id, theo.id],
      rhythmDays: 30,
      catchUpWith: 'anyone',
      paused: false,
    });
    expect(page.suggestions().map(({ target }) => target.name)).toEqual(['The Riveras']);
    expect(page.linkTo(page.suggestions()[0])).toEqual(['/tabs/people/group', id]);
    expect(page.logParams(page.suggestions()[0])).toEqual({ group: id });
    await choose('Remind me tomorrow');
    expect(groups.find(id)?.snoozedUntil).toBe(inDays(1));
    expect(page.suggestions()).toEqual([]);
  });

  it('drops someone once you catch up', async () => {
    expect(page.suggestions()).toHaveLength(1);
    await journal.saveInteraction(
      { personIds: [nina.id], method: 'call', day: today(), catchUp: true, note: '' },
      []
    );
    expect(page.suggestions()).toEqual([]);
  });

  it('snoozes for the chosen time', async () => {
    await choose('Remind me in 3 days');
    expect(people.find(nina.id)?.snoozedUntil).toBe(inDays(3));
    expect(page.suggestions()).toEqual([]);
  });

  it('skips this time', async () => {
    await choose('Skip this time');
    expect(people.find(nina.id)?.skippedOn).toBe(today());
    expect(page.suggestions()).toEqual([]);
  });

  it('lists birthdays and dated news coming up, including context people', async () => {
    const leo = await people.addConnected(
      { ...newPersonDetails('Leo', 'context'), birthday: `--${inDays(9).slice(5)}` },
      { toId: nina.id, type: 'child', label: '', reverseLabel: '' }
    );
    const thread = { personId: leo.id, kind: 'theirs' as const };
    await journal.addThread({ ...thread, title: 'Starting school', day: inDays(3) });
    await journal.addThread({ ...thread, title: 'Too far', day: inDays(15) });
    await journal.addThread({ ...thread, title: 'Past', day: inDays(-1) });
    expect(page.comingUp()).toMatchObject([
      { title: 'Starting school', about: "Leo, Nina's child", link: ['/tabs/people', leo.id] },
      { title: 'Birthday' },
    ]);
  });

  it('lists promises until they are done', async () => {
    const promise = await journal.addThread({
      personId: nina.id,
      kind: 'mine',
      title: 'Send photos',
      day: null,
    });
    expect(page.promises()).toMatchObject([{ name: 'Nina', thread: { title: 'Send photos' } }]);
    expect(page.comingUp()).toEqual([]);
    await page.finish(promise);
    expect(page.promises()).toEqual([]);
  });
});
