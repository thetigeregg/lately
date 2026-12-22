import { InjectionToken } from '@angular/core';
import type { Group } from '../models/group';
import type { Interaction, Thread } from '../models/journal';
import type { Person } from '../models/person';
import type { Relationship } from '../models/relationship';
import type { UserSettings } from '../models/settings';

/**
 * Logical stores that can participate in a storage transaction. Each one has
 * a Dexie table in `app-db.ts`, a SQLite migration in `sqlite-connection.ts`,
 * and coverage in the shared contract suite (`storage-engine.contract.ts`).
 */
export type StorageScope =
  'settings' | 'meta' | 'people' | 'relationships' | 'personGroups' | 'threads' | 'interactions';

/** App bookkeeping that isn't user data, such as when the last backup ran. */
export interface MetaEntry {
  key: string;
  value: string;
}

/**
 * Local persistence for all structured app data. On iOS this is the only copy
 * besides backups.
 *
 * Implementations: SqliteStorageEngine (iOS) and DexieStorageEngine (browser,
 * for development). Everything else must only talk to this interface.
 *
 * - `put*` inserts or replaces by primary key.
 * - `runInTransaction` runs the action atomically over the given scopes.
 *   Nested calls join the outer transaction. Only storage operations may be
 *   awaited inside the action.
 */
export interface StorageEngine {
  runInTransaction<T>(scope: readonly StorageScope[], action: () => Promise<T>): Promise<T>;

  getSettings(): Promise<UserSettings | undefined>;
  putSettings(settings: UserSettings): Promise<void>;

  getMeta(key: string): Promise<MetaEntry | undefined>;
  putMeta(entry: MetaEntry): Promise<void>;

  listPeople(): Promise<Person[]>;
  putPerson(person: Person): Promise<void>;
  /** Deletes only the person; callers remove what refers to them in the same transaction. */
  deletePerson(id: string): Promise<void>;

  listRelationships(): Promise<Relationship[]>;
  putRelationship(relationship: Relationship): Promise<void>;
  deleteRelationship(id: string): Promise<void>;

  listGroups(): Promise<Group[]>;
  putGroup(group: Group): Promise<void>;
  deleteGroup(id: string): Promise<void>;

  listThreads(): Promise<Thread[]>;
  putThread(thread: Thread): Promise<void>;
  deleteThread(id: string): Promise<void>;

  listInteractions(): Promise<Interaction[]>;
  putInteraction(interaction: Interaction): Promise<void>;
  deleteInteraction(id: string): Promise<void>;
}

export const STORAGE_ENGINE = new InjectionToken<StorageEngine>('STORAGE_ENGINE');

/**
 * Thrown when a nested `runInTransaction` asks for a scope the enclosing
 * transaction doesn't cover. IndexedDB can't widen a running transaction, so
 * SQLite (which could) refuses too, keeping both engines in step.
 */
export class NestedTransactionScopeError extends Error {
  override readonly name = 'NestedTransactionScopeError';

  constructor(missing: readonly StorageScope[]) {
    super(
      `Nested runInTransaction needs scope(s) not covered by the outer transaction: ${missing.join(', ')}`
    );
  }
}

/** Returns the error to reject with when `inner` isn't covered by `outer`, else null. */
export function nestedScopeViolation(
  outer: ReadonlySet<StorageScope>,
  inner: readonly StorageScope[]
): NestedTransactionScopeError | null {
  const missing = inner.filter((scope) => !outer.has(scope));
  return missing.length > 0 ? new NestedTransactionScopeError(missing) : null;
}
