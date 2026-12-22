import { Injectable } from '@angular/core';
import Dexie, { Table } from 'dexie';
import type { Group } from '../models/group';
import type { Interaction, Thread } from '../models/journal';
import type { Person } from '../models/person';
import type { Relationship } from '../models/relationship';
import type { UserSettings } from '../models/settings';
import type { MetaEntry } from './storage-engine';

/** The single `settings` row is always keyed `id: 1`. */
export type SettingsRow = { id: 1 } & UserSettings;

/**
 * IndexedDB schema for browser development. Add a new `this.version(n)` block
 * (never edit a shipped one), in step with `SQLITE_UPGRADE_STATEMENTS`.
 */
@Injectable({ providedIn: 'root' })
export class AppDb extends Dexie {
  settings!: Table<SettingsRow, number>;
  meta!: Table<MetaEntry, string>;
  people!: Table<Person, string>;
  relationships!: Table<Relationship, string>;
  personGroups!: Table<Group, string>;
  threads!: Table<Thread, string>;
  interactions!: Table<Interaction, string>;

  constructor() {
    super('lately');

    this.version(1).stores({
      settings: 'id',
      meta: 'key',
    });

    // People and their relationships. Matches SQLite schema version 2.
    this.version(2).stores({
      people: 'id',
      relationships: 'id',
    });

    // Threads and the contact log. Matches SQLite schema version 3.
    this.version(3).stores({
      threads: 'id',
      interactions: 'id',
    });

    // Groups. Matches SQLite schema version 4.
    this.version(4).stores({
      personGroups: 'id',
    });
  }
}
