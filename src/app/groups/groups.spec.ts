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
import { ThreadPage } from '../journal/thread/thread.page';
import { PeopleDialogsService } from '../people/people-dialogs.service';
import { PeopleService } from '../people/people.service';
import { PersonPage } from '../people/person/person.page';
import { suggestPeople } from '../today/today-planner';
import { GroupFormPage } from './group-form/group-form.page';
import { GroupPage } from './group/group.page';
import { GroupsService } from './groups.service';

vi.mock(
  '../core/data/storage-transaction-context',
  () => import('../core/data/storage-transaction-context.node')
);

const nav = {
  navigateBack: vi.fn(),
  navigateRoot: vi.fn(),
  pop: vi.fn(() => Promise.resolve(false)),
};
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
    for (const page of [GroupPage, GroupFormPage, LogPage, PersonPage, ThreadPage]) {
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

  it('have things going on of their own, shown to every member and resolved once', async () => {
    const group = await groups.add(parents());
    const page = open(ThreadPage, { groupId: group.id });
    expect(page.ownerName()).toBe('Parents');
    page.title.set('Moving house');
    await page.save();
    expect(nav.navigateBack).toHaveBeenCalledWith(`/tabs/people/group/${group.id}`);

    const onGroup = open(GroupPage, { groupId: group.id });
    const onMembers = [mom, dad].map(({ id }) => open(PersonPage, { id }));
    expect(onGroup.openThreads()).toMatchObject([{ title: 'Moving house', personId: '' }]);
    expect(onGroup.news()).toEqual([]);
    for (const member of onMembers) {
      expect(member.openThreads()).toMatchObject([
        { about: 'Parents', thread: { title: 'Moving house' } },
      ]);
      expect(member.connectedThreads()).toEqual([]);
    }

    // Opened from a member's page, it goes back there.
    nav.pop.mockResolvedValueOnce(true);
    nav.navigateBack.mockClear();
    await open(ThreadPage, { threadId: onGroup.openThreads()[0].id }).save(today());
    expect(nav.navigateBack).not.toHaveBeenCalled();
    expect(onGroup.openThreads()).toEqual([]);
    expect(onGroup.resolvedThreads()).toHaveLength(1);
    expect(onMembers.flatMap((member) => member.openThreads())).toEqual([]);
  });

  it('ask about their own news until it could have come up with anyone', async () => {
    const day = (daysAgo: number): string => {
      const date = new Date();
      date.setDate(date.getDate() - daysAgo);
      return toDay(date);
    };
    const group = await groups.add(parents({ catchUpWith: 'everyone' }));
    await log([mom.id, dad.id], day(5));
    const thread = { personId: '', groupId: group.id, kind: 'theirs', day: day(3) } as const;
    await journal.addThread({ ...thread, title: 'Moving house' });
    const reasons = (): string[][] =>
      suggestPeople(people.reminderContexts(), today()).map((suggestion) => suggestion.reasons);
    const asking = [['Moving house was 3 days ago', expect.any(String)]];
    expect(reasons()).toEqual(asking);
    // Only the group asks, not a member who has their own reminders too.
    await people.update(mom.id, { ...mom, remindSeparately: true });
    expect(reasons()).toEqual(asking);
    // Someone paused counts too: it still came up.
    await people.update(dad.id, { ...dad, paused: true });
    await log([dad.id], day(1));
    expect(reasons()).toEqual([]);
  });

  it('ask about someone once, leaving out paused members', async () => {
    const alex = await people.add({
      ...newPersonDetails('Alex', 'context'),
      askWith: [mom.id, dad.id],
    });
    await people.add({ ...newPersonDetails('Bo', 'context'), askWith: [dad.id] });
    const group = await groups.add(parents());
    const page = open(GroupPage, { groupId: group.id });
    expect(page.askAbout()).toBe('Ask about Alex and Bo');
    // What's going on is listed instead.
    await journal.addThread({ personId: alex.id, kind: 'theirs', title: 'Surgery', day: null });
    expect(page.askAbout()).toBe('Ask about Bo');
    await people.update(dad.id, { ...dad, paused: true });
    expect(page.askAbout()).toBe('');
    expect(people.askAboutWithGroup(group).map(({ who }) => who)).toEqual(['Alex']);
  });

  it('are not needed to ask about a cousin only once, whichever parent it came up with', async () => {
    const day = (daysAgo: number): string => {
      const date = new Date();
      date.setDate(date.getDate() - daysAgo);
      return toDay(date);
    };
    const alex = await people.add({
      ...newPersonDetails('Alex', 'context'),
      askWith: [mom.id, dad.id],
    });
    for (const parent of [mom, dad]) {
      await people.connect({
        fromId: alex.id,
        toId: parent.id,
        type: 'custom',
        label: 'nephew',
        reverseLabel: 'aunt or uncle',
      });
    }
    await log([mom.id, dad.id], day(5));
    await journal.addThread({ personId: alex.id, kind: 'theirs', title: 'Surgery', day: day(3) });
    const asked = (): string[] =>
      suggestPeople(people.reminderContexts(), today()).map(
        ({ target, reasons }) => `${target.name}: ${reasons[0]}`
      );
    const reason = 'Alex (nephew): Surgery was 3 days ago';
    expect(asked()).toEqual([`Dad: ${reason}`, `Mom: ${reason}`]);
    await log([mom.id], day(1));
    expect(asked()).toEqual([]);
    // Reminders know it could have been asked about, too.
    expect(people.datedThreads()).toMatchObject([{ name: 'Alex', day: day(3), heardOn: day(1) }]);
    // Still on both pages, to follow.
    expect(people.newsAround(dad.id)).toHaveLength(1);

    // Only those chosen are asked, connected or not.
    const kim = await people.add(newPersonDetails('Kim', 'keepInTouch'));
    await people.update(alex.id, { ...alex, askWith: [kim.id] });
    expect([people.newsAround(dad.id), people.newsAround(mom.id)]).toEqual([[], []]);
    expect(people.newsAround(kim.id)).toMatchObject([{ about: 'Alex', talkedOn: '' }]);
    await people.remove(kim.id);
    expect(people.askedAboutWith(people.find(alex.id) ?? alex)).toEqual([]);

    // News of their own still waits for them.
    await journal.addThread({ personId: dad.id, kind: 'theirs', title: 'Trip', day: day(2) });
    expect(asked()).toEqual(['Dad: Trip was 2 days ago']);
    // Even if someone else he knows was heard from.
    const carl = await people.add(newPersonDetails('Carl', 'keepInTouch'));
    for (const other of [mom, carl]) {
      await people.connect({
        fromId: dad.id,
        toId: other.id,
        type: 'friend',
        label: '',
        reverseLabel: '',
      });
    }
    await log([carl.id], day(1));
    expect(asked()).toEqual(['Dad: Trip was 2 days ago']);
    // Carl's news can be asked of Dad, until it's heard from Carl himself.
    await journal.addThread({ personId: carl.id, kind: 'theirs', title: 'Move', day: day(1) });
    const carlsNews = (): string | undefined =>
      people.newsAround(dad.id).find(({ thread }) => thread.title === 'Move')?.talkedOn;
    expect(carlsNews()).toBe(day(1));
    await log([carl.id], today());
    expect(carlsNews()).toBe(today());
  });

  it('have reminders for their dated news and their members, unless paused', async () => {
    const group = await groups.add(parents());
    const details = { kind: 'theirs', day: '2027-05-01' } as const;
    await journal.addThread({ ...details, personId: '', groupId: group.id, title: 'Moving' });
    await journal.addThread({ ...details, personId: mom.id, title: 'Knee' });
    await journal.addThread({ ...details, personId: dad.id, kind: 'mine', title: 'Send photos' });
    const urls = (): string[] =>
      people
        .datedThreads()
        .filter(({ kind }) => kind === 'theirs')
        .map(({ url }) => url);
    expect(urls()).toEqual([`/tabs/people/${mom.id}`, `/tabs/people/group/${group.id}`]);
    const promised = (): string[] =>
      people.datedThreads().flatMap(({ kind, name }) => (kind === 'mine' ? name : []));
    expect(promised()).toEqual(['Dad']);
    await groups.update(group.id, parents({ paused: true }));
    expect([urls(), promised()]).toEqual([[], []]);
    // Reminded about on her own as well, until she's paused too.
    await people.update(mom.id, { ...mom, remindSeparately: true });
    expect(urls()).toEqual([`/tabs/people/${mom.id}`]);
    await people.update(mom.id, { ...mom, remindSeparately: true, paused: true });
    expect(urls()).toEqual([]);
    // Someone context only can't be paused, whatever they were before.
    const alex = await people.add({ ...newPersonDetails('Alex', 'context'), paused: true });
    await journal.addThread({ ...details, personId: alex.id, title: 'Surgery' });
    expect(urls()).toEqual([`/tabs/people/${alex.id}`]);
  });

  it('count a catch-up with one member as hearing the news, unless waiting for everyone', async () => {
    const group = await groups.add(parents());
    const details = { kind: 'theirs', day: '2027-05-01' } as const;
    await journal.addThread({ ...details, personId: '', groupId: group.id, title: 'Moving' });
    await journal.addThread({ ...details, personId: mom.id, title: 'Knee' });
    await log([dad.id], today());
    const heard = (): string[] => people.datedThreads().map(({ heardOn }) => heardOn);
    expect(heard()).toEqual([today(), today()]);
    await groups.update(group.id, parents({ catchUpWith: 'everyone' }));
    expect(heard()).toEqual(['', today()]);
  });

  it('take their own threads with them, but not those of their members', async () => {
    const group = await groups.add(parents());
    const details = { kind: 'theirs', day: null } as const;
    await journal.addThread({ ...details, personId: '', groupId: group.id, title: 'Moving' });
    await journal.addThread({ ...details, personId: mom.id, title: 'Knee' });
    await groups.remove(group.id);
    const titles = (): string[] =>
      [group.id, mom.id, dad.id].flatMap((id) => journal.openThreads(id).map((t) => t.title));
    expect(titles()).toEqual(['Knee']);
    await journal.load();
    expect(titles()).toEqual(['Knee']);
  });

  it('leave their threads to the last member made context only, unless deleted', async () => {
    const add = async (memberIds: string[]): Promise<string> => {
      const { id } = await groups.add(parents({ memberIds }));
      const thread = { personId: '', groupId: id, kind: 'theirs', day: null } as const;
      await journal.addThread({ ...thread, title: 'Moving' });
      return id;
    };
    const first = await add([mom.id, dad.id]);
    await people.update(dad.id, { ...dad, kind: 'context' });
    expect(journal.openThreads(first)).toHaveLength(1);
    await people.update(mom.id, { ...mom, kind: 'context' });
    expect(journal.openThreads(mom.id)).toMatchObject([{ title: 'Moving', personId: mom.id }]);
    const before = journal.contents();
    await journal.load();
    expect(journal.contents()).toEqual(before);

    await people.update(mom.id, mom);
    await people.update(dad.id, dad);
    const second = await add([mom.id, dad.id]);
    await people.remove(mom.id);
    await people.remove(dad.id);
    expect(journal.openThreads(second)).toEqual([]);
    await journal.load();
    expect(journal.contents()).toEqual([[], []]);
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
