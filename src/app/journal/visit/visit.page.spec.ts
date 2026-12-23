import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavController } from '@ionic/angular';
import { vi } from 'vitest';
import { STORAGE_ENGINE, type MetaEntry } from '../../core/data/storage-engine';
import type { Group } from '../../core/models/group';
import { newPersonDetails, type Person } from '../../core/models/person';
import { GroupsService } from '../../groups/groups.service';
import { PeopleService } from '../../people/people.service';
import { JournalService } from '../journal.service';
import { LogPage } from '../log/log.page';
import { VisitPage } from './visit.page';

const nav = { navigateBack: vi.fn() };
const meta = new Map<string, MetaEntry>();
const saved = (): Promise<void> => Promise.resolve();
const storage = {
  getMeta: (key: string) => Promise.resolve(meta.get(key)),
  putMeta: (entry: MetaEntry) => {
    meta.set(entry.key, entry);
    return Promise.resolve();
  },
  putPerson: saved,
  putGroup: saved,
  putRelationship: saved,
  putThread: saved,
  putInteraction: saved,
  runInTransaction: (_scope: unknown, action: () => Promise<unknown>) => action(),
};

describe('VisitPage', () => {
  let people: PeopleService;
  let journal: JournalService;
  let nina: Person;
  let theo: Person;
  let ray: Person;
  let leo: Person;
  let riveras: Group;

  async function open<T>(page: Type<T>, inputs: Record<string, string> = {}): Promise<T> {
    const fixture = TestBed.createComponent(page);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    return fixture.componentInstance;
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    meta.clear();
    TestBed.configureTestingModule({
      providers: [
        { provide: STORAGE_ENGINE, useValue: storage },
        { provide: NavController, useValue: nav },
      ],
    });
    for (const page of [LogPage, VisitPage]) {
      TestBed.overrideComponent(page as Type<unknown>, { set: { template: '', imports: [] } });
    }
    await TestBed.compileComponents();
    people = TestBed.inject(PeopleService);
    journal = TestBed.inject(JournalService);
    nina = await people.add(newPersonDetails('Nina', 'keepInTouch'));
    theo = await people.add(newPersonDetails('Theo', 'keepInTouch'));
    ray = await people.add(newPersonDetails('Ray', 'keepInTouch'));
    leo = await people.add(newPersonDetails('Leo', 'context'));
    await people.connect({
      fromId: nina.id,
      toId: leo.id,
      type: 'parent',
      label: '',
      reverseLabel: '',
    });
    await people.connect({
      fromId: theo.id,
      toId: leo.id,
      type: 'parent',
      label: '',
      reverseLabel: '',
    });
    riveras = await TestBed.inject(GroupsService).add({
      name: 'The Riveras',
      memberIds: [nina.id, theo.id],
      rhythmDays: 30,
      catchUpWith: 'anyone',
      paused: false,
    });
    const theirs = { kind: 'theirs', day: null } as const;
    await journal.addThread({ ...theirs, personId: '', groupId: riveras.id, title: 'Moving' });
    await journal.addThread({ ...theirs, personId: leo.id, title: 'School' });
    await journal.addThread({ personId: ray.id, kind: 'mine', title: 'Send photos', day: null });
  });

  const recapsOf = (page: VisitPage): unknown[] =>
    page
      .recaps()
      .map(({ person, threads }) => [
        person.name,
        ...threads.map(({ thread, about }) => `${thread.title}/${about}`),
      ]);

  it('covers people in and out of a group, with what they share once', async () => {
    const page = await open(VisitPage);
    expect(page.recaps()).toEqual([]);
    page.toggleGroup(riveras);
    page.personIds.update((ids) => [...ids, ray.id]);
    expect(page.shared().map(({ thread, about }) => [thread.title, about])).toEqual([
      ['Moving', 'The Riveras'],
    ]);
    expect(recapsOf(page)).toEqual([
      ['Nina', 'School/Leo (child)'],
      ['Ray', 'Send photos/'],
      ['Theo'],
    ]);
  });

  it("lists a group's news under its only member there, and news under whose it is", async () => {
    const page = await open(VisitPage);
    page.personIds.set([theo.id, leo.id]);
    expect(page.shared()).toEqual([]);
    expect(recapsOf(page)).toEqual([
      ['Theo', 'Moving/The Riveras'],
      ['Leo', 'School/'],
    ]);
  });

  it('adds and takes out a whole group', async () => {
    const page = await open(VisitPage);
    page.personIds.set([nina.id, ray.id]);
    expect(page.hasEveryoneFrom(riveras)).toBe(false);
    page.toggleGroup(riveras);
    expect(page.chosen()).toHaveLength(3);
    page.toggleGroup(riveras);
    expect(page.personIds()).toEqual([ray.id]);
  });

  it('starts the log as a visit with everyone, with a draft of its own', async () => {
    const visit = await open(VisitPage);
    visit.personIds.set([theo.id, ray.id]);
    const page = await open(LogPage, visit.logParams());
    expect(page.method()).toBe('visit');
    expect([...page.personIds()].sort()).toEqual([theo.id, ray.id].sort());
    page.note.set('Dinner');
    page.ionViewWillLeave();
    expect((await open(LogPage, { person: ray.id })).note()).toBe('');
    const again = await open(LogPage, visit.logParams());
    expect(again.note()).toBe('Dinner');
    await again.save();
    expect(journal.history(ray.id)).toMatchObject([{ method: 'visit', note: 'Dinner' }]);
    expect(nav.navigateBack).toHaveBeenCalledWith('/tabs/people');
  });
});
