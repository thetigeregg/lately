import './web-crypto.node';
import 'fake-indexeddb/auto';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AppDb } from '../core/data/app-db';
import { DexieStorageEngine } from '../core/data/dexie-storage-engine';
import { STORAGE_ENGINE } from '../core/data/storage-engine';
import { newPersonDetails } from '../core/models/person';
import { toDay, today } from '../core/utils/day.util';
import { GroupsService } from '../groups/groups.service';
import { JournalService } from '../journal/journal.service';
import { LogDraftService } from '../journal/log-draft.service';
import { PeopleService } from '../people/people.service';
import { SettingsService } from '../settings/settings.service';
import { encryptBackup } from './backup-crypto';
import { BackupService } from './backup.service';

const files = vi.hoisted(() => ({ save: vi.fn() }));
const restart = vi.hoisted(() => vi.fn());
vi.mock('../core/utils/restart.util', () => ({ restartApp: restart }));
vi.mock('./backup-file', () => ({ saveBackupFile: files.save }));
vi.mock(
  '../core/data/storage-transaction-context',
  () => import('../core/data/storage-transaction-context.node')
);

const PASSWORD = 'correct horse battery';
const snapshotDay = '2026-12-22T10:00:00.000Z';

function inDays(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toDay(date);
}

describe('BackupService', () => {
  let backups: BackupService;
  let people: PeopleService;
  let journal: JournalService;
  let groups: GroupsService;
  let settings: SettingsService;

  beforeEach(() => {
    restart.mockReset();
    files.save.mockReset().mockResolvedValue(true);
    TestBed.configureTestingModule({
      providers: [
        AppDb,
        DexieStorageEngine,
        { provide: STORAGE_ENGINE, useExisting: DexieStorageEngine },
      ],
    });
    backups = TestBed.inject(BackupService);
    people = TestBed.inject(PeopleService);
    journal = TestBed.inject(JournalService);
    groups = TestBed.inject(GroupsService);
    settings = TestBed.inject(SettingsService);
  });

  afterEach(async () => {
    await TestBed.inject(AppDb).delete();
  });

  async function addNinaAndLeo(): Promise<string> {
    const nina = await people.add({ ...newPersonDetails('Nina', 'keepInTouch'), facts: 'Tea' });
    await people.addConnected(newPersonDetails('Leo', 'context'), {
      toId: nina.id,
      type: 'child',
      label: '',
      reverseLabel: '',
    });
    await journal.saveInteraction(
      { personIds: [nina.id], method: 'call', day: today(), catchUp: true, note: 'New job' },
      [{ personId: nina.id, kind: 'theirs', title: 'Interview', day: inDays(5) }]
    );
    const theo = await people.add(newPersonDetails('Theo', 'keepInTouch'));
    await groups.add({
      name: 'Friends',
      memberIds: [nina.id, theo.id],
      rhythmDays: 7,
      catchUpWith: 'everyone',
      paused: false,
    });
    await settings.update({ nudges: { maxPeople: 4 } });
    return nina.id;
  }

  async function savedFile(): Promise<string> {
    expect(await backups.create(PASSWORD)).toBe(true);
    return (files.save.mock.lastCall as [string, string])[1];
  }

  it('brings everything back after all of it is lost', async () => {
    const ninaId = await addNinaAndLeo();
    const file = await savedFile();
    const madeAt = backups.lastBackup();

    // A new phone, with someone else already added.
    for (const { id } of people.people()) {
      await people.remove(id);
    }
    await settings.update({ nudges: { maxPeople: 1 } });
    await people.add(newPersonDetails('Someone else', 'keepInTouch'));
    await TestBed.inject(LogDraftService).save({
      id: 'draft',
      details: { personIds: ['gone'], method: 'call', day: today(), catchUp: true, note: '' },
      threads: [],
    });

    const opened = await backups.open(file, PASSWORD);
    expect(opened.snapshot.people).toHaveLength(3);
    expect(groups.groups()).toEqual([]);
    expect(people.people().map(({ name }) => name)).toEqual(['Someone else']);

    await backups.restore(opened);
    // What's in storage, not just in memory.
    await Promise.all(
      [people, journal, groups, settings, backups].map((service) => service.load())
    );
    expect(groups.groups()).toMatchObject([{ name: 'Friends', catchUpWith: 'everyone' }]);
    expect(groups.groupOf(ninaId)?.memberIds).toHaveLength(2);
    expect(people.people().map(({ name }) => name)).toEqual(['Leo', 'Nina', 'Theo']);
    expect(people.find(ninaId)?.facts).toBe('Tea');
    expect(people.connectionsOf(ninaId)).toMatchObject([{ name: 'Leo', role: 'child' }]);
    expect(journal.history(ninaId)).toMatchObject([{ note: 'New job' }]);
    expect(journal.openThreads(ninaId)).toMatchObject([{ title: 'Interview' }]);
    expect(settings.settings().nudges.maxPeople).toBe(4);
    expect(await TestBed.inject(LogDraftService).find(null)).toBeNull();
    expect(backups.lastBackup()).toBe(madeAt);
    expect(backups.isDue(inDays(400))).toBe(false);
    expect(restart).not.toHaveBeenCalled();
  });

  it('restores a backup made before there were groups', async () => {
    await addNinaAndLeo();
    const { snapshot } = await backups.open(await savedFile(), PASSWORD);
    const old = {
      ...snapshot,
      groups: undefined,
      people: snapshot.people.map((person) => ({ ...person, remindSeparately: undefined })),
    };
    const file = (await encryptBackup(JSON.stringify(old), PASSWORD, snapshotDay)).replace(
      '"version":2',
      '"version":1'
    );
    expect(file).toContain('"version":1');
    await backups.restore(await backups.open(file, PASSWORD));
    expect(people.people()).toHaveLength(3);
    expect(people.people().every((person) => !person.remindSeparately)).toBe(true);
    expect(groups.groups()).toEqual([]);
  });

  it('changes nothing when restoring fails', async () => {
    await addNinaAndLeo();
    const opened = await backups.open(await savedFile(), PASSWORD);
    vi.spyOn(TestBed.inject(STORAGE_ENGINE), 'putInteraction').mockRejectedValueOnce(
      new Error('disk full')
    );
    await expect(backups.restore(opened)).rejects.toThrow('disk full');
    await Promise.all([people.load(), journal.load()]);
    expect(people.people()).toHaveLength(3);
    expect(journal.history(people.search('Nina')[0].id)).toHaveLength(1);
  });

  it("starts over instead of reporting failure when it can't show what it restored", async () => {
    await addNinaAndLeo();
    const opened = await backups.open(await savedFile(), PASSWORD);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(people, 'load').mockRejectedValueOnce(new Error('no'));
    await backups.restore(opened);
    expect(restart).toHaveBeenCalled();
  });

  it("isn't recorded when canceled", async () => {
    await addNinaAndLeo();
    files.save.mockResolvedValue(false);
    expect(await backups.create(PASSWORD)).toBe(false);
    expect(backups.lastBackup()).toBeNull();
  });

  it('is suggested a week after the first person, if never made', async () => {
    expect(backups.isDue(inDays(60))).toBe(false);
    await addNinaAndLeo();
    expect(backups.isDue(inDays(6))).toBe(false);
    expect(backups.isDue(inDays(7))).toBe(true);
  });

  it('is suggested after a month only if something changed', async () => {
    const ninaId = await addNinaAndLeo();
    await savedFile();
    expect(backups.isDue(inDays(60))).toBe(false);
    await people.setReminder(ninaId, { skippedOn: today() });
    expect(backups.isDue(inDays(29))).toBe(false);
    expect(backups.isDue(inDays(30))).toBe(true);
  });

  it('ignores the order things are kept in, which changes on loading', async () => {
    const { birthday, ...rest } = newPersonDetails('Nina', 'keepInTouch');
    await people.add({ ...rest, birthday });
    await savedFile();
    await Promise.all([people.load(), backups.load()]);
    expect(backups.isDue(inDays(60))).toBe(false);
  });

  it('notices removed connections, deletions, and changed settings', async () => {
    const ninaId = await addNinaAndLeo();
    const changes = [
      () => people.disconnect(people.connectionsOf(ninaId)[0].relationshipId),
      () => journal.removeThread(journal.openThreads(ninaId)[0].id),
      () => settings.update({ birthdays: { time: '10:30' } }),
    ];
    for (const change of changes) {
      await savedFile();
      await backups.load();
      expect(backups.isDue(inDays(60))).toBe(false);
      await change();
      expect(backups.isDue(inDays(60))).toBe(true);
    }
  });
});
