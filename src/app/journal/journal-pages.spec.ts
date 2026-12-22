import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AlertController, NavController } from '@ionic/angular';
import { vi } from 'vitest';
import { STORAGE_ENGINE, type MetaEntry } from '../core/data/storage-engine';
import { newPersonDetails, type Person } from '../core/models/person';
import { today } from '../core/utils/day.util';
import { PeopleService } from '../people/people.service';
import { JournalService } from './journal.service';
import { LogPage } from './log/log.page';
import { ThreadPage } from './thread/thread.page';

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
});
