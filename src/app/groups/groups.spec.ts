import 'fake-indexeddb/auto';
import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavController } from '@ionic/angular';
import { vi } from 'vitest';
import { AppDb } from '../core/data/app-db';
import { DexieStorageEngine } from '../core/data/dexie-storage-engine';
import { STORAGE_ENGINE } from '../core/data/storage-engine';
import type { GroupDetails } from '../core/models/group';
import { newPersonDetails, type Person } from '../core/models/person';
import { toDay, today } from '../core/utils/day.util';
import { JournalService } from '../journal/journal.service';
import { LogDraftService } from '../journal/log-draft.service';
import { LogPage } from '../journal/log/log.page';
import { PeopleDialogsService } from '../people/people-dialogs.service';
import { PeopleService } from '../people/people.service';
import { suggestPeople } from '../today/today-planner';
import { GroupFormPage } from './group-form/group-form.page';
import { GroupPage } from './group/group.page';
import { GroupsService } from './groups.service';

vi.mock(
  '../core/data/storage-transaction-context',
  () => import('../core/data/storage-transaction-context.node')
);

const nav = { navigateBack: vi.fn(), navigateRoot: vi.fn() };
const dialogs = {
  confirm: () => Promise.resolve(true),
  attempt: async (action: () => Promise<unknown>) => {
    await action();
    return true;
  },
};

describe('groups', () => {
  let groups: GroupsService;
  let people: PeopleService;
  let journal: JournalService;
  let mom: Person;
  let dad: Person;

  beforeEach(async () => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        AppDb,
        DexieStorageEngine,
        { provide: STORAGE_ENGINE, useExisting: DexieStorageEngine },
        { provide: NavController, useValue: nav },
        { provide: PeopleDialogsService, useValue: dialogs },
      ],
    });
    for (const page of [GroupPage, GroupFormPage, LogPage]) {
      TestBed.overrideComponent(page as Type<unknown>, { set: { template: '', imports: [] } });
    }
    await TestBed.compileComponents();
    groups = TestBed.inject(GroupsService);
    people = TestBed.inject(PeopleService);
    journal = TestBed.inject(JournalService);
    mom = await people.add(newPersonDetails('Mom', 'keepInTouch'));
    dad = await people.add(newPersonDetails('Dad', 'keepInTouch'));
  });

  afterEach(async () => {
    await TestBed.inject(AppDb).delete();
  });

  function parents(change: Partial<GroupDetails> = {}): GroupDetails {
    return {
      name: 'Parents',
      memberIds: [mom.id, dad.id],
      rhythmDays: 14,
      catchUpWith: 'anyone',
      paused: false,
      ...change,
    };
  }

  function open<T>(page: Type<T>, inputs: Record<string, string> = {}): T {
    const fixture = TestBed.createComponent(page);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  async function log(personIds: string[], day = today()): Promise<void> {
    await journal.saveInteraction({ personIds, method: 'call', day, catchUp: true, note: '' }, []);
  }

  function targets(): string[] {
    return people.reminderContexts().map(({ target }) => target.name);
  }

  it('stand in for their members, unless someone also wants their own reminders', async () => {
    expect(targets()).toEqual(['Dad', 'Mom']);
    const group = await groups.add(parents());
    expect(targets()).toEqual(['Parents']);
    await people.update(dad.id, { ...dad, remindSeparately: true });
    expect(targets()).toEqual(['Parents', 'Dad']);
    await groups.remove(group.id);
    expect(targets()).toEqual(['Dad', 'Mom']);
  });

  it('go by the latest catch-up with anyone, or wait for everyone', async () => {
    const anyone = await groups.add(parents());
    await log([dad.id], '2026-01-05');
    await log([mom.id], '2026-02-05');
    expect(people.lastCaughtUpWithGroup(anyone)).toMatchObject({
      last: { day: '2026-02-05' },
      waitingFor: '',
    });

    const everyone = { ...anyone, catchUpWith: 'everyone' as const };
    expect(people.lastCaughtUpWithGroup(everyone)).toMatchObject({
      last: { day: '2026-01-05' },
      waitingFor: 'Dad',
    });
    await log([mom.id, dad.id], '2026-03-05');
    expect(people.lastCaughtUpWithGroup(everyone)).toMatchObject({
      last: { day: '2026-03-05' },
      waitingFor: '',
    });
  });

  it("don't wait for someone who is paused, or never reached", async () => {
    const group = await groups.add(parents({ catchUpWith: 'everyone' }));
    await log([mom.id], '2026-02-05');
    expect(people.lastCaughtUpWithGroup(group)).toEqual({ last: null, waitingFor: 'Dad' });
    await people.update(dad.id, { ...dad, paused: true });
    expect(people.lastCaughtUpWithGroup(group)).toMatchObject({ last: { day: '2026-02-05' } });
  });

  it('gather news once, naming whose it is', async () => {
    const group = await groups.add(parents());
    await people.connect({
      fromId: mom.id,
      toId: dad.id,
      type: 'spouse',
      label: '',
      reverseLabel: '',
    });
    await journal.addThread({ personId: dad.id, kind: 'theirs', title: 'Knee', day: null });
    expect(people.newsAroundGroup(group)).toMatchObject([
      { about: 'Dad', thread: { title: 'Knee' } },
    ]);
  });

  it('stop asking about news once it could have come up', async () => {
    const day = (daysAgo: number): string => {
      const date = new Date();
      date.setDate(date.getDate() - daysAgo);
      return toDay(date);
    };
    const group = await groups.add(parents({ catchUpWith: 'everyone' }));
    await log([mom.id, dad.id], day(5));
    await journal.addThread({ personId: mom.id, kind: 'theirs', title: 'Knee', day: day(3) });
    const suggested = (): string[] =>
      suggestPeople(people.reminderContexts(), today()).map(({ target }) => target.name);
    expect(suggested()).toEqual(['Parents']);

    // Reaching Dad doesn't cover Mom's news while it takes everyone.
    await log([dad.id], day(1));
    expect(suggested()).toEqual(['Parents']);
    await groups.update(group.id, parents());
    expect(suggested()).toEqual([]);
    await groups.update(group.id, parents({ catchUpWith: 'everyone' }));
    await log([mom.id], day(1));
    expect(suggested()).toEqual([]);
  });

  it('lose people who are deleted or made context only, and go when empty', async () => {
    const { id } = await groups.add(parents());
    await people.update(dad.id, { ...dad, kind: 'context' });
    expect(groups.find(id)?.memberIds).toEqual([mom.id]);
    await groups.load();
    expect(groups.find(id)?.memberIds).toEqual([mom.id]);
    await people.remove(mom.id);
    expect(groups.groups()).toEqual([]);
    await groups.load();
    expect(groups.groups()).toEqual([]);
    expect(people.find(dad.id)?.kind).toBe('context');
  });

  it('can still be changed with one person left', async () => {
    const { id } = await groups.add(parents());
    await people.remove(dad.id);
    const page = open(GroupFormPage, { groupId: id });
    page.name.set('Mom');
    expect(page.canSave()).toBe(true);
    await page.save();
    expect(groups.find(id)).toMatchObject({ name: 'Mom', memberIds: [mom.id] });
  });

  it('leave out news of paused members, even through someone else', async () => {
    const group = await groups.add(parents());
    await people.connect({
      fromId: mom.id,
      toId: dad.id,
      type: 'spouse',
      label: '',
      reverseLabel: '',
    });
    await journal.addThread({ personId: dad.id, kind: 'theirs', title: 'Knee', day: null });
    await people.update(dad.id, { ...dad, paused: true });
    expect(people.newsAroundGroup(group)).toEqual([]);
  });

  it('need a name and two people who are not in another group', async () => {
    await expect(groups.add(parents({ name: ' ' }))).rejects.toThrow('needs a name');
    await expect(groups.add(parents({ memberIds: [mom.id] }))).rejects.toThrow('two people');
    const group = await groups.add(parents());
    await expect(groups.add(parents({ name: 'Again' }))).rejects.toThrow('another group');
    await groups.update(group.id, parents({ name: 'Mom and Dad' }));
    expect(groups.groupOf(mom.id)?.name).toBe('Mom and Dad');
  });

  it('form adds, edits, and deletes a group, keeping its people', async () => {
    const page = open(GroupFormPage);
    page.name.set('Parents');
    page.setMember(mom.id, true);
    expect(page.canSave()).toBe(false);
    page.setMember(dad.id, true);
    await page.save();
    const [group] = groups.groups();
    expect(nav.navigateBack).toHaveBeenCalledWith(['/tabs/people/group', group.id]);
    expect(open(GroupFormPage).candidates()[0]).toMatchObject({ elsewhere: 'Parents' });

    const edit = open(GroupFormPage, { groupId: group.id });
    expect(edit.candidates()[0].elsewhere).toBe('');
    edit.catchUpWith.set('everyone');
    edit.rhythmDays.set(7);
    await edit.save();
    expect(open(GroupPage, { groupId: group.id }).summary()).toEqual({
      last: 'No catch-ups logged yet',
      rhythm: 'Weekly, with everyone in it',
    });
    await edit.remove();
    expect(groups.groups()).toEqual([]);
    expect(people.people()).toHaveLength(2);
  });

  it("logging from a group brings back the group's own unfinished note only", async () => {
    const group = await groups.add(parents());
    const write = async (inputs: Record<string, string>, note: string): Promise<LogPage> => {
      const page = open(LogPage, inputs);
      await vi.waitFor(() => {
        expect(page.personIds()).not.toEqual([]);
        expect(page.canSave()).toBe(true);
      });
      if (note) {
        page.note.set(note);
        page.ionViewWillLeave();
        await vi.waitFor(async () => {
          expect((await TestBed.inject(LogDraftService).find(null))?.details.note).toBe(note);
        });
      }
      return page;
    };
    await write({ person: mom.id }, 'About Mom');
    const forGroup = await write({ group: group.id }, '');
    expect([forGroup.note(), forGroup.personIds()]).toEqual(['', [mom.id, dad.id]]);
    await write({ group: group.id }, 'About both');
    expect((await write({ group: group.id }, '')).note()).toBe('About both');
    expect((await write({ person: mom.id }, '')).note()).toBe('About Mom');

    // Deleting someone deletes what was only about them.
    await people.remove(mom.id);
    const drafts = TestBed.inject(LogDraftService);
    expect(await drafts.find({ kind: 'person', id: mom.id })).toBeNull();
    expect((await drafts.find(null))?.details).toMatchObject({
      note: 'About both',
      personIds: [dad.id],
    });
  });

  it('logging from a group starts with everyone and returns to it', async () => {
    const group = await groups.add(parents());
    const page = open(LogPage, { group: group.id });
    await vi.waitFor(() => {
      expect(page.personIds()).toEqual([mom.id, dad.id]);
      expect(page.canSave()).toBe(true);
    });
    page.personIds.set([dad.id]);
    await page.save();
    expect(journal.history(mom.id)).toEqual([]);
    expect(nav.navigateBack).toHaveBeenCalledWith(['/tabs/people/group', group.id]);
  });
});
