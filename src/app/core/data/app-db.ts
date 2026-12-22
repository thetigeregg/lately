import { Injectable } from '@angular/core';
import Dexie, { Table } from 'dexie';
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

  constructor() {
    super('lately');

    this.version(1).stores({
      settings: 'id',
      meta: 'key',
    });
  }
}
