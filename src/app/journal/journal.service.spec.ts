import 'fake-indexeddb/auto';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AppDb } from '../core/data/app-db';
import { DexieStorageEngine } from '../core/data/dexie-storage-engine';
import { STORAGE_ENGINE, type StorageEngine } from '../core/data/storage-engine';
import type { InteractionDetails, ThreadDetails } from '../core/models/journal';
import { newPersonDetails } from '../core/models/person';
import { PeopleService } from '../people/people.service';
import { JournalService } from './journal.service';

vi.mock(
  '../core/data/storage-transaction-context',
  () => import('../core/data/storage-transaction-context.node')
);

function contact(overrides: Partial<InteractionDetails> = {}): InteractionDetails {
  return {
    personIds: ['sam'],
    method: 'call',
    day: '2026-01-10',
    catchUp: true,
    note: '',
    ...overrides,
  };
}

function thread(overrides: Partial<ThreadDetails> = {}): ThreadDetails {
  return { personId: 'sam', kind: 'theirs', title: 'New job', day: null, ...overrides };
}

describe('JournalService', () => {
  let journal: JournalService;
  let storage: StorageEngine;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: STORAGE_ENGINE, useExisting: DexieStorageEngine }],
    });
    journal = TestBed.inject(JournalService);
    storage = TestBed.inject(STORAGE_ENGINE);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await TestBed.inject(AppDb).delete();
  });

  it('saves a contact with its threads', async () => {
    await journal.saveInteraction(contact({ personIds: ['sam', 'nina'], note: ' Hi ' }), [
      thread(),
    ]);
    await journal.load();
    expect(journal.history('nina')).toMatchObject([{ note: 'Hi' }]);
    expect(journal.openThreads('sam')).toMatchObject([{ title: 'New job' }]);
  });

  it('keeps neither the contact nor its threads when one fails to save', async () => {
    vi.spyOn(storage, 'putThread').mockRejectedValue(new Error('disk full'));
    await expect(journal.saveInteraction(contact(), [thread()])).rejects.toThrow('disk full');
    expect(journal.history('sam')).toEqual([]);
    expect(await storage.listInteractions()).toEqual([]);
  });

  it('counts calls, visits, and real text catch-ups, but not quick texts', async () => {
    await journal.saveInteraction(contact({ day: '2026-01-01', catchUp: false }), []);
    await journal.saveInteraction(contact({ day: '2026-01-05', method: 'text' }), []);
    await journal.saveInteraction(
      contact({ day: '2026-01-09', method: 'text', catchUp: false }),
      []
    );
    expect(journal.history('sam').map((i) => i.day)).toEqual([
      '2026-01-09',
      '2026-01-05',
      '2026-01-01',
    ]);
    expect(journal.lastCatchUp('sam')?.day).toBe('2026-01-05');
    expect(journal.history('sam')[2].catchUp).toBe(true);
  });

  it('edits a contact in place', async () => {
    await journal.saveInteraction(contact(), []);
    const [{ id, createdAt }] = journal.history('sam');
    await journal.saveInteraction(contact({ note: 'Changed' }), [], id);
    expect(journal.history('sam')).toMatchObject([{ id, createdAt, note: 'Changed' }]);
  });

  it('rejects contacts with nobody, no day, or a future day', async () => {
    await expect(journal.saveInteraction(contact({ personIds: [] }), [])).rejects.toThrow('who');
    await expect(journal.saveInteraction(contact({ day: '' }), [])).rejects.toThrow('earlier day');
    await expect(journal.saveInteraction(contact({ day: '9999-01-01' }), [])).rejects.toThrow(
      'earlier day'
    );
    await expect(journal.saveInteraction(contact(), [], 'gone')).rejects.toThrow('no longer');
  });

  it('lists dated threads first, and moves resolved ones out', async () => {
    await journal.addThread(thread({ title: 'Undated' }));
    await journal.addThread(thread({ title: 'Later', day: '2026-05-01' }));
    const soon = await journal.addThread(thread({ title: 'Soon', day: '2026-04-01' }));
    expect(journal.openThreads('sam').map((t) => t.title)).toEqual(['Soon', 'Later', 'Undated']);

    await journal.updateThread(soon.id, { resolvedOn: '2026-04-02' });
    await journal.load();
    expect(journal.openThreads('sam').map((t) => t.title)).toEqual(['Later', 'Undated']);
    expect(journal.resolvedThreads('sam')).toMatchObject([{ title: 'Soon', day: '2026-04-01' }]);
  });

  it('rejects a blank or missing thread', async () => {
    await expect(journal.addThread(thread({ title: ' ' }))).rejects.toThrow('few words');
    await expect(journal.updateThread('gone', {})).rejects.toThrow('no longer');
  });

  it('deletes threads and contacts', async () => {
    await journal.saveInteraction(contact(), [thread()]);
    await journal.removeThread(journal.openThreads('sam')[0].id);
    await journal.removeInteraction(journal.history('sam')[0].id);
    await journal.load();
    expect([...journal.openThreads('sam'), ...journal.history('sam')]).toEqual([]);
  });

  it('deleting a person keeps contacts shared with others', async () => {
    const people = TestBed.inject(PeopleService);
    const a = await people.add(newPersonDetails('A', 'context'));
    const b = await people.add(newPersonDetails('B', 'context'));
    await journal.saveInteraction(contact({ personIds: [a.id], note: 'only A' }), [
      thread({ personId: a.id }),
      thread({ personId: b.id }),
    ]);
    await journal.saveInteraction(contact({ personIds: [a.id, b.id], note: 'both' }), []);
    await people.remove(a.id);

    const check = (): void => {
      expect([...journal.history(a.id), ...journal.openThreads(a.id)]).toEqual([]);
      expect(journal.history(b.id)).toMatchObject([{ note: 'both', personIds: [b.id] }]);
      expect(journal.openThreads(b.id)).toHaveLength(1);
    };
    check();
    await journal.load();
    check();
  });
});
