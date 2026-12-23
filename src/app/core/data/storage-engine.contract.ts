import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Interaction, Thread } from '../models/journal';
import { newPersonDetails, type Person } from '../models/person';
import type { Group } from '../models/group';
import type { Relationship } from '../models/relationship';
import { DEFAULT_SETTINGS, type UserSettings } from '../models/settings';
import { NestedTransactionScopeError } from './storage-engine';
import type { MetaEntry, StorageEngine } from './storage-engine';

export interface StorageEngineContractHarness {
  engine: StorageEngine;
  cleanup: () => Promise<void>;
}

function contractSettings(maxPeople: number): UserSettings {
  return { ...DEFAULT_SETTINGS, nudges: { ...DEFAULT_SETTINGS.nudges, maxPeople } };
}

function contractMeta(overrides: Partial<MetaEntry> = {}): MetaEntry {
  return { key: 'example', value: '1', ...overrides };
}

function contractPerson(id: string, name = 'Sam'): Person {
  const at = '2026-01-01T00:00:00.000Z';
  return {
    ...newPersonDetails(name, 'context'),
    id,
    snoozedUntil: null,
    skippedOn: null,
    createdAt: at,
    updatedAt: at,
  };
}

function contractRelationship(id: string): Relationship {
  return { id, fromId: 'a', toId: 'b', type: 'friend', label: '', reverseLabel: '' };
}

/**
 * Behavioral contract every StorageEngine implementation must satisfy. Each
 * engine's spec calls this with a harness factory, so the browser (Dexie) and
 * iOS (SQLite) are held to identical semantics.
 */
export function describeStorageEngineContract(
  engineName: string,
  createHarness: () => Promise<StorageEngineContractHarness>
): void {
  describe(`StorageEngine contract: ${engineName}`, () => {
    let harness: StorageEngineContractHarness;
    let engine: StorageEngine;

    beforeEach(async () => {
      harness = await createHarness();
      engine = harness.engine;
    });

    afterEach(async () => {
      await harness.cleanup();
    });

    describe('settings', () => {
      it('returns undefined before any settings are stored', async () => {
        expect(await engine.getSettings()).toBeUndefined();
      });

      it('stores one settings row, replacing it on each write', async () => {
        await engine.putSettings(contractSettings(1));
        await engine.putSettings(contractSettings(3));
        expect(await engine.getSettings()).toEqual(contractSettings(3));
      });
    });

    describe('meta', () => {
      it('supports put and get, replacing an existing key', async () => {
        expect(await engine.getMeta('example')).toBeUndefined();
        await engine.putMeta(contractMeta());
        await engine.putMeta(contractMeta({ value: '2' }));
        expect(await engine.getMeta('example')).toEqual({ key: 'example', value: '2' });
      });
    });

    describe('people and relationships', () => {
      it('stores, replaces, lists, and deletes people', async () => {
        expect(await engine.listPeople()).toEqual([]);
        await engine.putPerson(contractPerson('b'));
        await engine.putPerson(contractPerson('a'));
        await engine.putPerson(contractPerson('a', 'Nina'));
        expect(await engine.listPeople()).toEqual([
          contractPerson('a', 'Nina'),
          contractPerson('b'),
        ]);
        await engine.deletePerson('a');
        expect(await engine.listPeople()).toEqual([contractPerson('b')]);
      });

      it('stores, lists, and deletes relationships', async () => {
        await engine.putRelationship(contractRelationship('r1'));
        await engine.putRelationship(contractRelationship('r2'));
        await engine.deleteRelationship('r1');
        expect(await engine.listRelationships()).toEqual([contractRelationship('r2')]);
      });

      it('stores, replaces, and deletes groups', async () => {
        const group = { id: 'g1', name: 'Parents', memberIds: ['p1', 'p2'] } as Group;
        await engine.putGroup(group);
        await engine.putGroup({ ...group, id: 'g2' });
        await engine.putGroup({ ...group, name: 'Mom and Dad' });
        await engine.deleteGroup('g2');
        expect(await engine.listGroups()).toEqual([{ ...group, name: 'Mom and Dad' }]);
      });

      it('rolls back a person and their relationships together', async () => {
        await engine.putPerson(contractPerson('a'));
        await engine.putRelationship(contractRelationship('r1'));
        await expect(
          engine.runInTransaction(['people', 'relationships'], async () => {
            await engine.deletePerson('a');
            await engine.deleteRelationship('r1');
            throw new Error('boom');
          })
        ).rejects.toThrow('boom');
        expect(await engine.listPeople()).toHaveLength(1);
        expect(await engine.listRelationships()).toHaveLength(1);
      });
    });

    describe('threads and interactions', () => {
      it('stores, replaces, lists, and deletes threads', async () => {
        const thread: Thread = {
          id: 't',
          personId: 'a',
          kind: 'theirs',
          title: 'New job',
          day: null,
          updates: [],
          resolvedOn: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        };
        const updated = {
          ...thread,
          day: '2026-02-03',
          remindTime: '16:00',
          remindDay: '2026-02-02',
          updates: [{ day: '2026-02-01', text: 'Started' }],
        };
        await engine.putThread(thread);
        await engine.putThread(updated);
        expect(await engine.listThreads()).toEqual([updated]);
        await engine.deleteThread('t');
        expect(await engine.listThreads()).toEqual([]);
      });

      it('stores, lists, and deletes interactions', async () => {
        const interaction: Interaction = {
          id: 'i',
          personIds: ['a', 'b'],
          method: 'call',
          day: '2026-01-01',
          catchUp: true,
          note: 'It\'s "fine"',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        };
        await engine.putInteraction(interaction);
        expect(await engine.listInteractions()).toEqual([interaction]);
        await engine.deleteInteraction('i');
        expect(await engine.listInteractions()).toEqual([]);
      });
    });

    describe('transactions', () => {
      it('rolls back all writes when the action throws', async () => {
        await engine.putMeta(contractMeta({ key: 'keep', value: 'kept' }));

        await expect(
          engine.runInTransaction(['settings', 'meta'], async () => {
            await engine.putSettings(contractSettings(4));
            await engine.putMeta(contractMeta({ key: 'keep', value: 'changed' }));
            throw new Error('boom');
          })
        ).rejects.toThrow('boom');

        expect(await engine.getSettings()).toBeUndefined();
        expect((await engine.getMeta('keep'))?.value).toBe('kept');
      });

      it('rejects a nested transaction whose scope the outer one does not cover', async () => {
        await expect(
          engine.runInTransaction(['settings'], async () => {
            await engine.putSettings(contractSettings(4));
            await engine.runInTransaction(['settings', 'meta'], async () => {
              await engine.putMeta(contractMeta());
            });
          })
        ).rejects.toBeInstanceOf(NestedTransactionScopeError);

        expect(await engine.getSettings()).toBeUndefined();
        expect(await engine.getMeta('example')).toBeUndefined();
      });

      it('supports reads of own writes within a transaction', async () => {
        await engine.runInTransaction(['meta'], async () => {
          await engine.putMeta(contractMeta({ value: '7' }));
          const stored = await engine.getMeta('example');
          expect(stored?.value).toBe('7');
          await engine.putMeta(contractMeta({ value: '8' }));
        });

        expect((await engine.getMeta('example'))?.value).toBe('8');
      });

      it('nested runInTransaction calls join the outer transaction', async () => {
        await engine.runInTransaction(['settings', 'meta'], async () => {
          await engine.putSettings(contractSettings(5));

          await engine.runInTransaction(['meta'], async () => {
            await engine.putMeta(contractMeta({ key: 'nested', value: 'x' }));
          });
        });

        expect((await engine.getSettings())?.nudges.maxPeople).toBe(5);
        expect((await engine.getMeta('nested'))?.value).toBe('x');
      });

      it('rolls back nested writes when the inner action throws', async () => {
        await expect(
          engine.runInTransaction(['settings', 'meta'], async () => {
            await engine.putSettings(contractSettings(5));

            await engine.runInTransaction(['meta'], async () => {
              await engine.putMeta(contractMeta({ key: 'nested', value: 'x' }));
              throw new Error('inner boom');
            });
          })
        ).rejects.toThrow('inner boom');

        expect(await engine.getSettings()).toBeUndefined();
        expect(await engine.getMeta('nested')).toBeUndefined();
      });

      it('a standalone write made while another transaction is open is not rolled back with it', async () => {
        let releaseTransaction: () => void = () => undefined;
        const held = new Promise<void>((resolve) => {
          releaseTransaction = resolve;
        });
        let transactionStarted: () => void = () => undefined;
        const started = new Promise<void>((resolve) => {
          transactionStarted = resolve;
        });

        const failing = engine.runInTransaction(['meta'], async () => {
          await engine.putMeta(contractMeta({ key: 'inside', value: 'x' }));
          transactionStarted();
          // Keep the transaction alive with storage work until released.
          const hold = { released: false };
          void held.then(() => {
            hold.released = true;
          });
          while (!hold.released) {
            await engine.getMeta('inside');
          }
          throw new Error('boom');
        });

        await started;
        const standaloneWrite = engine.putMeta(contractMeta({ key: 'outside' }));
        releaseTransaction();

        await expect(failing).rejects.toThrow('boom');
        await standaloneWrite;

        expect(await engine.getMeta('inside')).toBeUndefined();
        expect((await engine.getMeta('outside'))?.key).toBe('outside');
      });

      it('a standalone read made while another transaction is open does not see its uncommitted writes', async () => {
        let releaseTransaction: () => void = () => undefined;
        const held = new Promise<void>((resolve) => {
          releaseTransaction = resolve;
        });
        let transactionStarted: () => void = () => undefined;
        const started = new Promise<void>((resolve) => {
          transactionStarted = resolve;
        });

        const failing = engine.runInTransaction(['meta'], async () => {
          await engine.putMeta(contractMeta({ key: 'uncommitted', value: 'x' }));
          transactionStarted();
          const hold = { released: false };
          void held.then(() => {
            hold.released = true;
          });
          while (!hold.released) {
            await engine.getMeta('uncommitted');
          }
          throw new Error('boom');
        });

        await started;
        const standaloneRead = engine.getMeta('uncommitted');
        releaseTransaction();

        await expect(failing).rejects.toThrow('boom');
        expect(await standaloneRead).toBeUndefined();
      });

      it('serializes concurrent independent transactions', async () => {
        const events: string[] = [];

        const firstTransaction = engine.runInTransaction(['meta'], async () => {
          events.push('tx1-start');
          await engine.putMeta(contractMeta({ key: 'tx1' }));

          const holdUntil = Date.now() + 75;
          while (Date.now() < holdUntil) {
            await engine.getMeta('tx1');
          }

          events.push('tx1-end');
        });

        await new Promise((resolve) => setTimeout(resolve, 10));

        const secondTransaction = engine.runInTransaction(['meta'], async () => {
          events.push('tx2-start');
          await engine.putMeta(contractMeta({ key: 'tx2' }));
          events.push('tx2-end');
        });

        await Promise.all([firstTransaction, secondTransaction]);

        expect(events.indexOf('tx1-end')).toBeLessThan(events.indexOf('tx2-start'));
        expect(await engine.getMeta('tx1')).toBeDefined();
        expect(await engine.getMeta('tx2')).toBeDefined();
      });
    });
  });
}
