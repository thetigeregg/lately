import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AlertController, NavController } from '@ionic/angular';
import { vi } from 'vitest';
import { STORAGE_ENGINE, type MetaEntry } from '../core/data/storage-engine';
import { newPersonDetails, type Person } from '../core/models/person';
import { today } from '../core/utils/day.util';
import { GroupsService } from '../groups/groups.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PeopleService } from '../people/people.service';
import { JournalService } from './journal.service';
import { ClaudeService } from '../suggestions/claude.service';
import type { Suggestion } from '../suggestions/suggestions.service';
import { LogPage } from './log/log.page';
import { ThreadPage } from './thread/thread.page';

const nav = { navigateBack: vi.fn() };
const claude = { readNote: vi.fn((_message: string) => Promise.resolve('')) };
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
  deleteGroup: saved,
  putRelationship: saved,
  putThread: saved,
  deleteThread: saved,
  putInteraction: vi.fn(saved),
  deleteInteraction: saved,
  runInTransaction: (_scope: unknown, action: () => Promise<unknown>) => action(),
};
let alertResult: unknown;
const alerts = {
  create: () =>
    Promise.resolve({
      present: () => Promise.resolve(),
      onDidDismiss: () => Promise.resolve(alertResult),
    }),
};

/** Creates a page without its template, which needs a real browser. */
async function open<T>(page: Type<T>, inputs: Record<string, string>): Promise<T> {
  const fixture = TestBed.createComponent(page);
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  fixture.detectChanges();
  // The log page looks for a draft before it's ready.
  await new Promise((resolve) => setTimeout(resolve));
  return fixture.componentInstance;
}

describe('journal pages', () => {
  let journal: JournalService;
  let people: PeopleService;
  let sam: Person;

  beforeEach(async () => {
    vi.clearAllMocks();
    meta.clear();
    alertResult = { role: 'destructive' };
    TestBed.configureTestingModule({
      providers: [
        { provide: STORAGE_ENGINE, useValue: storage },
        { provide: NavController, useValue: nav },
        { provide: AlertController, useValue: alerts },
        { provide: ClaudeService, useValue: claude },
      ],
    });
    for (const page of [LogPage, ThreadPage]) {
      TestBed.overrideComponent(page as Type<unknown>, { set: { template: '', imports: [] } });
    }
    await TestBed.compileComponents();
    people = TestBed.inject(PeopleService);
    journal = TestBed.inject(JournalService);
    sam = await people.add(newPersonDetails('Sam', 'keepInTouch'));
  });

  it('logs a contact with a follow-up and returns to the person', async () => {
    const page = await open(LogPage, { person: sam.id });
    expect(page.personIds()).toEqual([sam.id]);
    page.note.set('Good talk');
    page.addThread();
    expect(page.canSave()).toBe(false);
    page.changeThread(0, { title: 'New job' });
    await page.save();
    expect(journal.history(sam.id)).toMatchObject([{ note: 'Good talk', day: today() }]);
    expect(journal.openThreads(sam.id)).toMatchObject([{ title: 'New job' }]);
    expect(nav.navigateBack).toHaveBeenCalledWith(['/tabs/people', sam.id]);
  });

  describe('from a group', () => {
    let groups: GroupsService;
    let kim: Person;
    let groupId: string;

    beforeEach(async () => {
      groups = TestBed.inject(GroupsService);
      kim = await people.add(newPersonDetails('Kim', 'keepInTouch'));
      groupId = (
        await groups.add({
          name: 'Sam and Kim',
          memberIds: [sam.id, kim.id],
          rhythmDays: 14,
          catchUpWith: 'anyone',
          paused: false,
        })
      ).id;
    });

    it('follows up on the group as a whole, or on one of them', async () => {
      const page = await open(LogPage, { group: groupId });
      page.addThread();
      page.changeThread(0, { title: 'Moving house' });
      page.addThread();
      page.changeThread(1, { title: 'Surgery' });
      expect(page.threads().map((thread) => page.aboutId(thread))).toEqual([groupId, groupId]);
      page.setAbout(1, kim.id);
      await page.save();
      expect(journal.openThreads(groupId)).toMatchObject([{ title: 'Moving house', personId: '' }]);
      expect(journal.openThreads(kim.id)).toMatchObject([{ title: 'Surgery' }]);
      expect(journal.openThreads(kim.id)[0]).not.toHaveProperty('groupId');
    });

    it('starts with a person once someone in it is left out', async () => {
      const page = await open(LogPage, { group: groupId });
      page.personIds.set([kim.id]);
      page.addThread();
      expect(page.threads()).toMatchObject([{ personId: kim.id }]);
      expect(page.threads()[0]).not.toHaveProperty('groupId');
      page.setAbout(0, groupId);
      expect(page.threads()).toMatchObject([{ personId: '', groupId }]);
    });

    it('keeps the group in a draft, and asks again if it is gone', async () => {
      const first = await open(LogPage, { person: sam.id });
      first.addThread();
      first.setAbout(0, groupId);
      first.changeThread(0, { title: 'Moving house' });
      first.ionViewWillLeave();
      const second = await open(LogPage, { person: sam.id });
      expect([second.aboutId(second.threads()[0]), second.canSave()]).toEqual([groupId, true]);

      await groups.remove(groupId);
      expect(second.canSave()).toBe(false);
      const third = await open(LogPage, { person: sam.id });
      expect(third.threads()).toMatchObject([{ title: 'Moving house', personId: '' }]);
      expect([third.aboutId(third.threads()[0]), third.canSave()]).toEqual(['', false]);
    });

    it("doesn't suggest what is already followed for the group", async () => {
      claude.readNote.mockResolvedValue(
        '{"news":[{"person":"Person1","what":"Moving house","day":null}],"myPromises":[],"people":[]}'
      );
      const page = await open(LogPage, { group: groupId });
      page.note.set('Sam says they are moving house.');
      await page.suggest();
      expect(page.suggested()?.suggestions).toHaveLength(1);
      page.addThread();
      page.changeThread(0, { title: 'Moving house' });
      await page.suggest();
      expect(page.suggested()?.suggestions).toEqual([]);
    });

    it('still suggests similar news about one of them on the same day', async () => {
      const day = '2027-01-10';
      await journal.addThread({
        personId: '',
        groupId,
        kind: 'theirs',
        title: 'Birthday dinner for Grandma',
        day,
      });
      claude.readNote.mockResolvedValue(
        JSON.stringify({
          news: [{ person: 'Person1', what: 'Birthday scan', day }],
          myPromises: [],
          people: [],
        })
      );
      const page = await open(LogPage, { group: groupId });
      page.note.set('Sam has a birthday scan on January 10.');
      await page.suggest();
      expect(page.suggested()?.suggestions).toMatchObject([{ title: 'Birthday scan' }]);
    });
  });

  it('brings back an unfinished note, until it is saved', async () => {
    const first = await open(LogPage, { person: sam.id });
    first.note.set('Half a thou');
    first.ionViewWillLeave();

    const second = await open(LogPage, {});
    expect([second.note(), second.personIds(), second.draftRestored()]).toEqual([
      'Half a thou',
      [sam.id],
      true,
    ]);
    await second.save();
    expect((await open(LogPage, {})).note()).toBe('');
  });

  it('starts over when the draft is discarded', async () => {
    const first = await open(LogPage, { person: sam.id });
    first.note.set('Old');
    first.ionViewWillLeave();
    const second = await open(LogPage, {});
    await second.discardDraft();
    expect([second.note(), second.draftRestored()]).toEqual(['', false]);
    expect((await open(LogPage, {})).note()).toBe('');
  });

  it("never opens a note about someone else, and keeps each person's own", async () => {
    const mum = await people.add(newPersonDetails('Mum', 'keepInTouch'));
    const aboutSam = await open(LogPage, { person: sam.id });
    aboutSam.note.set('About Sam');
    const theo = await people.add(newPersonDetails('Theo', 'keepInTouch'));
    aboutSam.personIds.set([sam.id, theo.id]);
    aboutSam.ionViewWillLeave();
    const aboutMum = await open(LogPage, { person: mum.id });
    expect([aboutMum.note(), aboutMum.personIds()]).toEqual(['', [mum.id]]);
    aboutMum.note.set('About Mum');
    await aboutMum.save();
    const again = await open(LogPage, { person: sam.id });
    expect(again.note()).toBe('About Sam');

    // Started from Sam's page, but it turned out to be about Theo.
    again.personIds.set([theo.id]);
    again.ionViewWillLeave();
    expect((await open(LogPage, { person: sam.id })).note()).toBe('');
    expect((await open(LogPage, { person: theo.id })).note()).toBe('About Sam');

    const aboutBoth = await open(LogPage, { person: theo.id });
    aboutBoth.personIds.set([theo.id, mum.id]);
    aboutBoth.ionViewWillLeave();
    for (const [person, note] of [
      [sam.id, ''],
      [theo.id, 'About Sam'],
      [mum.id, 'About Sam'],
    ]) {
      expect((await open(LogPage, { person })).note()).toBe(note);
    }
  });

  it('starts again when the page is reused for someone else', async () => {
    const mum = await people.add(newPersonDetails('Mum', 'keepInTouch'));
    const fixture = TestBed.createComponent(LogPage);
    const page = fixture.componentInstance;
    const show = async (person: string): Promise<void> => {
      fixture.componentRef.setInput('person', person);
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    };
    await show(sam.id);
    page.note.set('About Sam');
    page.ionViewWillLeave();
    await show(mum.id);
    expect([page.note(), page.personIds(), page.canSave()]).toEqual(['', [mum.id], true]);
    await show(sam.id);
    expect([page.note(), page.personIds()]).toEqual(['About Sam', [sam.id]]);
  });

  it('forgets a note that was erased', async () => {
    const page = await open(LogPage, { person: sam.id });
    page.note.set('Never mind');
    page.ionViewWillLeave();
    page.note.set('');
    page.ionViewWillLeave();
    expect((await open(LogPage, {})).draftRestored()).toBe(false);
  });

  it('brings back the single draft an earlier version kept', async () => {
    const details = { personIds: [sam.id], method: 'visit', day: today(), catchUp: true };
    const value = JSON.stringify({ details: { ...details, note: 'Old one' }, threads: [] });
    meta.set('logDraft', { key: 'logDraft', value });
    expect((await open(LogPage, {})).note()).toBe('Old one');
  });

  it('is about today when still empty from an earlier day', async () => {
    vi.useFakeTimers({ now: new Date(2027, 5, 15, 22), toFake: ['Date'] });
    const page = await open(LogPage, { person: sam.id });
    vi.setSystemTime(new Date(2027, 5, 16, 8));
    page.ionViewWillEnter();
    expect([page.day(), page.today]).toEqual(['2027-06-16', '2027-06-16']);
    page.note.set('Now there is something');
    vi.setSystemTime(new Date(2027, 5, 17, 8));
    page.ionViewWillEnter();
    expect(page.day()).toBe('2027-06-16');
    vi.useRealTimers();
  });

  it('leaves for the list when nobody is selected after a delete', async () => {
    await journal.saveInteraction(
      { personIds: [sam.id], method: 'call', day: '2026-01-01', catchUp: true, note: '' },
      []
    );
    const page = await open(LogPage, { interactionId: journal.history(sam.id)[0].id });
    page.personIds.set([]);
    await page.remove();
    expect(nav.navigateBack).toHaveBeenCalledWith('/tabs/people');
  });

  it('stays open with the note intact when saving fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    storage.putInteraction.mockRejectedValueOnce(new Error('disk full'));
    const page = await open(LogPage, { person: sam.id });
    page.note.set('Keep me');
    await page.save();
    expect(nav.navigateBack).not.toHaveBeenCalled();
    expect([page.note(), page.canSave()]).toEqual(['Keep me', true]);
  });

  it('adds someone mentioned as context, connected to who you talked to', async () => {
    alertResult = { role: 'add', data: { values: { name: 'Priya', relation: 'sister' } } };
    const page = await open(LogPage, { person: sam.id });
    page.addThread();
    await page.addPersonToThread(0);
    const priya = people.search('Priya')[0];
    expect(priya.kind).toBe('context');
    expect(page.threads()[0].personId).toBe(priya.id);
    expect(people.connectionsOf(sam.id)).toMatchObject([{ name: 'Priya', role: 'sister' }]);
  });

  it('edits and deletes an entry without touching the draft', async () => {
    const draft = await open(LogPage, { person: sam.id });
    draft.note.set('Draft');
    draft.ionViewWillLeave();
    await journal.saveInteraction(
      { personIds: [sam.id], method: 'visit', day: '2026-01-01', catchUp: true, note: 'Old' },
      []
    );
    const interactionId = journal.history(sam.id)[0].id;
    const page = await open(LogPage, { interactionId });
    expect([page.note(), page.method()]).toEqual(['Old', 'visit']);
    page.note.set('New');
    await page.save();
    expect(journal.history(sam.id)).toMatchObject([{ note: 'New' }]);
    await (await open(LogPage, { interactionId })).remove();
    expect(journal.history(sam.id)).toEqual([]);
    expect((await open(LogPage, {})).note()).toBe('Draft');
  });

  it('adds, updates, resolves, reopens, and deletes a thread', async () => {
    const added = await open(ThreadPage, { id: sam.id });
    added.title.set('Surgery');
    added.mine.set(true);
    await added.save();
    const threadId = journal.openThreads(sam.id)[0].id;
    expect(journal.findThread(threadId)).toMatchObject({ kind: 'mine', day: null });

    const page = await open(ThreadPage, { threadId });
    page.newUpdate.set('Went well');
    await page.save(page.today);
    expect(journal.resolvedThreads(sam.id)).toMatchObject([
      { updates: [{ day: today(), text: 'Went well' }] },
    ]);

    await (await open(ThreadPage, { threadId })).save(null);
    expect(journal.openThreads(sam.id)).toHaveLength(1);
    await (await open(ThreadPage, { threadId })).remove();
    expect(journal.findThread(threadId)).toBeUndefined();
  });

  it('log adds what Claude suggests only when tapped, with new people checked first', async () => {
    claude.readNote.mockResolvedValue(
      JSON.stringify({
        news: [
          { person: 'Person1', what: 'Closing on the house', day: '2027-01-08' },
          { person: 'Mia', what: 'Moving back from Spain', day: null },
          { person: 'Mia', what: 'Looking for a job', day: null },
        ],
        myPromises: [],
        people: [{ name: 'Mia', relatedTo: 'Person1', relation: 'sister' }],
      })
    );
    const page = await open(LogPage, { person: sam.id });
    expect(page.canSuggest()).toBe(false);
    page.note.set("Sam is closing on the house. Sam's sister Mia is back from Spain.");
    await page.suggest();
    expect(claude.readNote.mock.calls[0][0]).toContain("Person1's sister Mia");
    expect(page.suggested()?.suggestions.map((s) => page.describe(s))).toEqual([
      'About Sam · January 8, 2027',
      'About Mia (new)',
      'About Mia (new)',
    ]);
    expect(page.threads()).toEqual([]);

    const next = (): Suggestion => page.suggested()?.suggestions[0] as Suggestion;
    await page.addSuggestion(next());
    expect(page.threads()).toEqual([
      { personId: sam.id, kind: 'theirs', title: 'Closing on the house', day: '2027-01-08' },
    ]);

    alertResult = { role: 'cancel' };
    await page.addSuggestion(next());
    expect(page.threads()).toHaveLength(1);
    alertResult = { role: 'add', data: { values: { name: 'Mia', relation: 'sister' } } };
    await page.addSuggestion(next());
    const mia = people.search('Mia')[0];
    expect(people.connectionsOf(sam.id)).toMatchObject([{ name: 'Mia', role: 'sister' }]);
    // Her other news doesn't ask who she is again.
    expect(next().personId).toBe(mia.id);
    await page.addSuggestion(next());
    expect(people.search('Mia')).toHaveLength(1);
    expect(page.suggested()?.suggestions).toEqual([]);
  });

  it("log doesn't show suggestions for a note it has moved on from", async () => {
    let answer: (reply: string) => void = () => undefined;
    claude.readNote.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const page = await open(LogPage, { person: sam.id });
    page.note.set('Old');
    const asking = page.suggest();
    await page.discardDraft();
    answer(
      '{"news":[{"person":"Person1","what":"Old news","day":null}],"myPromises":[],"people":[]}'
    );
    await asking;
    expect([page.suggested(), page.suggesting()]).toEqual([null, false]);
  });

  it('log leaves unclear people to me, and skips what is already followed', async () => {
    for (const name of ['Chris Ames', 'Chris Boyd']) {
      await people.add(newPersonDetails(name, 'context'));
    }
    await journal.addThread({ personId: sam.id, kind: 'theirs', title: 'New job', day: null });
    claude.readNote.mockResolvedValue(
      JSON.stringify({
        news: [
          { person: 'Person1', what: 'New job', day: null },
          { person: 'Person2', what: 'Surgery', day: null },
          { person: 'Mia', what: 'Moving', day: null },
          { person: 'Max', what: 'School', day: null },
          { person: 'Max', what: 'Operation', day: null },
        ],
        myPromises: [],
        people: [
          { name: 'Mia', relatedTo: null, relation: null },
          { name: 'Max', relatedTo: 'Person1', relation: 'son' },
          { name: 'Max', relatedTo: 'Mia', relation: 'son' },
        ],
      })
    );
    const page = await open(LogPage, { person: sam.id });
    page.note.set('Chris is having surgery. Mia is moving.');
    await page.suggest();
    const shown = (): string[] =>
      (page.suggested()?.suggestions ?? []).map((suggestion) => page.describe(suggestion));
    expect(shown()).toEqual([
      'About Chris (choose who)',
      'About Mia (new)',
      'About Max (new)',
      'About Max (new)',
    ]);
    const first = (): Suggestion => page.suggested()?.suggestions[0] as Suggestion;
    await page.addSuggestion(first());
    expect(page.threads()).toMatchObject([{ personId: '', title: 'Surgery' }]);
    expect(page.canSave()).toBe(false);

    // Added by hand in the meantime.
    const mia = await people.add(newPersonDetails('Mia', 'keepInTouch'));
    expect(shown()[0]).toBe('About Mia');
    await page.addSuggestion(first());
    expect(page.threads()[1].personId).toBe(mia.id);

    alertResult = { role: 'add', data: { values: { name: 'Max' } } };
    await page.addSuggestion(first());
    expect(first().personId).toBe('');
  });

  it("log doesn't take someone else's mom for mine", async () => {
    await people.add(newPersonDetails('Mom', 'keepInTouch'));
    claude.readNote.mockResolvedValue(
      '{"news":[{"person":"mom","what":"Surgery","day":null}],"myPromises":[],"people":[]}'
    );
    const page = await open(LogPage, { person: sam.id });
    page.note.set('His mom is having surgery');
    await page.suggest();
    expect(page.suggested()?.suggestions.map((s) => page.describe(s))).toEqual(['About mom (new)']);
  });

  it("log doesn't report a failure once I've left", async () => {
    const present = vi.spyOn(alerts, 'create');
    claude.readNote.mockRejectedValue(new Error('No connection'));
    const page = await open(LogPage, { person: sam.id });
    page.note.set('Hi');
    const asking = page.suggest();
    page.ionViewWillLeave();
    await asking;
    expect(present).not.toHaveBeenCalled();
    page.ionViewWillEnter();
    await page.suggest();
    expect(present).toHaveBeenCalledOnce();
  });

  describe('with a reminder time', () => {
    const allow = vi.fn();

    beforeEach(() => {
      allow.mockReset().mockResolvedValue(true);
      TestBed.inject(NotificationsService).requestPermission = allow;
    });

    it('keeps the time, and asks for permission only when it is new', async () => {
      const page = await open(ThreadPage, { id: sam.id });
      page.title.set('Call after the appointment');
      page.mine.set(true);
      page.day.set('2999-03-04');
      page.remindTime.set('16:00');
      expect(page.reminderPassed()).toBe(false);
      await page.save();
      const [thread] = journal.openThreads(sam.id);
      expect(thread.remindTime).toBe('16:00');
      expect(allow).toHaveBeenCalledTimes(1);
      const reminder = (): unknown => people.datedThreads()[0].reminder;
      expect(reminder()).toEqual({ day: '2999-03-04', time: '16:00' });

      const again = await open(ThreadPage, { threadId: thread.id });
      expect(again.remindTime()).toBe('16:00');
      again.title.set('Call her');
      await again.save();
      expect(allow).toHaveBeenCalledTimes(1);
      again.remindDay.set('2999-03-03');
      await again.save();
      expect(allow).toHaveBeenCalledTimes(2);
      expect(reminder()).toEqual({ day: '2999-03-03', time: '16:00' });

      again.day.set('');
      await again.save();
      const stored = journal.findThread(thread.id);
      expect([stored?.remindTime, stored?.remindDay]).toEqual([undefined, undefined]);
    });

    it('still saves when notifications are off, and says so', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const create = vi.spyOn(alerts, 'create');
      allow.mockRejectedValue(new Error('no'));
      const page = await open(LogPage, { person: sam.id });
      page.addThread();
      page.changeThread(0, { title: 'Surgery', day: '2999-03-04', remindTime: '07:30' });
      await page.save();
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ header: 'Notifications are off' })
      );
      expect(journal.openThreads(sam.id)).toMatchObject([{ remindTime: '07:30' }]);
    });

    it('says when the time has passed, and does not ask', async () => {
      const page = await open(LogPage, { person: sam.id });
      page.addThread();
      page.changeThread(0, { title: 'Surgery', day: '2020-03-04', remindTime: '07:30' });
      expect(page.reminderPassed(page.threads()[0])).toBe(true);
      await page.save();
      expect(allow).not.toHaveBeenCalled();
    });
  });
});
