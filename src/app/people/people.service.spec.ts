import 'fake-indexeddb/auto';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AppDb } from '../core/data/app-db';
import { DexieStorageEngine } from '../core/data/dexie-storage-engine';
import { STORAGE_ENGINE, type StorageEngine } from '../core/data/storage-engine';
import { newPersonDetails, type Person } from '../core/models/person';
import { ME_ID } from '../core/models/relationship';
import { PeopleService, type NewRelationship } from './people.service';

vi.mock(
  '../core/data/storage-transaction-context',
  () => import('../core/data/storage-transaction-context.node')
);

function friend(fromId: string, toId: string): NewRelationship {
  return { fromId, toId, type: 'friend', label: '', reverseLabel: '' };
}

describe('PeopleService', () => {
  let service: PeopleService;
  let storage: StorageEngine;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: STORAGE_ENGINE, useExisting: DexieStorageEngine }],
    });
    service = TestBed.inject(PeopleService);
    storage = TestBed.inject(STORAGE_ENGINE);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await TestBed.inject(AppDb).delete();
  });

  /** What a fresh launch would show. */
  async function reload(): Promise<void> {
    await service.load();
  }

  it('keeps context people out of the main list but finds them by search', async () => {
    await service.add(newPersonDetails(' zoe ', 'keepInTouch'));
    await service.add(newPersonDetails('Adam', 'keepInTouch'));
    await service.add(newPersonDetails('José', 'context'));
    await reload();

    expect(service.keepInTouch().map((p) => p.name)).toEqual(['Adam', 'zoe']);
    expect(service.search('jose').map((p) => p.name)).toEqual(['José']);
  });

  it('gives people saved by an earlier version the new defaults', async () => {
    const { id, name, kind } = await service.add(newPersonDetails('Old', 'keepInTouch'));
    await storage.putPerson({ id, name, kind } as Person);
    await reload();
    expect(service.find(id)).toMatchObject({
      rhythmDays: 30,
      paused: false,
      snoozedUntil: null,
      skippedOn: null,
    });
  });

  it('switches kind without losing anything else', async () => {
    const dave = await service.add({ ...newPersonDetails('Dave', 'context'), facts: 'Vegan' });
    await service.update(dave.id, { ...dave, kind: 'keepInTouch' });
    await reload();
    expect(service.find(dave.id)).toMatchObject({
      kind: 'keepInTouch',
      facts: 'Vegan',
      createdAt: dave.createdAt,
    });
  });

  it('shows a connection on both pages, and to me', async () => {
    const sam = await service.add(newPersonDetails('Sam', 'keepInTouch'));
    const leo = await service.addConnected(newPersonDetails('Leo', 'context'), {
      toId: sam.id,
      type: 'child',
      label: '',
      reverseLabel: '',
    });
    await service.connect(friend(ME_ID, sam.id));
    await reload();

    const shown = service.connectionsOf(sam.id).map(({ name, role }) => `${name}: ${role}`);
    expect(shown.sort()).toEqual(['Leo: child', 'Me: friend']);
    expect(service.connectionsOf(leo.id)).toMatchObject([{ name: 'Sam', role: 'parent' }]);
  });

  it('ignores a connection that already exists the other way round', async () => {
    const a = await service.add(newPersonDetails('A', 'context'));
    const b = await service.add(newPersonDetails('B', 'context'));
    await service.connect(friend(a.id, b.id));
    await service.connect(friend(b.id, a.id));
    expect(service.connectionsOf(a.id)).toHaveLength(1);
  });

  it('uses one custom label for both sides unless given two', async () => {
    const a = await service.add(newPersonDetails('A', 'context'));
    const b = await service.add(newPersonDetails('B', 'context'));
    await service.connect({ ...friend(a.id, b.id), type: 'custom', label: ' roommate ' });
    expect(service.connectionsOf(a.id)[0].role).toBe('roommate');
    expect(service.connectionsOf(b.id)[0].role).toBe('roommate');
  });

  it('deletes a person with their connections, leaving others', async () => {
    const a = await service.add(newPersonDetails('A', 'context'));
    const b = await service.add(newPersonDetails('B', 'context'));
    await service.connect(friend(a.id, b.id));
    await service.connect(friend(ME_ID, b.id));
    await service.remove(a.id);
    await reload();
    expect(service.people().map((p) => p.name)).toEqual(['B']);
    expect(service.connectionsOf(b.id)).toMatchObject([{ name: 'Me' }]);
    expect(await storage.listRelationships()).toHaveLength(1);
  });

  it('removes a connection but keeps both people', async () => {
    const a = await service.add(newPersonDetails('A', 'context'));
    await service.connect(friend(ME_ID, a.id));
    await service.disconnect(service.connectionsOf(a.id)[0].relationshipId);
    await reload();
    expect(service.connectionsOf(a.id)).toEqual([]);
    expect(service.people()).toHaveLength(1);
  });

  it('never shows a change that failed to save', async () => {
    const a = await service.add(newPersonDetails('A', 'context'));
    vi.spyOn(storage, 'putPerson').mockRejectedValue(new Error('disk full'));
    vi.spyOn(storage, 'deletePerson').mockRejectedValue(new Error('disk full'));

    await expect(service.add(newPersonDetails('B', 'context'))).rejects.toThrow('disk full');
    await expect(service.update(a.id, { ...a, name: 'Z' })).rejects.toThrow('disk full');
    await expect(service.remove(a.id)).rejects.toThrow('disk full');
    expect(service.people().map((p) => p.name)).toEqual(['A']);
  });

  it('rejects blank names, self-connections, and unlabeled custom connections', async () => {
    const a = await service.add(newPersonDetails('A', 'context'));
    await expect(service.add(newPersonDetails('  ', 'context'))).rejects.toThrow('needs a name');
    await expect(service.connect(friend(a.id, a.id))).rejects.toThrow('themselves');
    await expect(service.connect({ ...friend(ME_ID, a.id), type: 'custom' })).rejects.toThrow(
      'description'
    );
    await expect(service.update('gone', a)).rejects.toThrow('no longer exists');
  });
});
