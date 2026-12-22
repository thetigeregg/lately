import { Injectable, inject } from '@angular/core';
import { isNativePlatform } from '../utils/native-platform.util';
import { DexieStorageEngine } from './dexie-storage-engine';
import type { StorageEngine } from './storage-engine';

/**
 * Opens the storage engine during app bootstrap: SQLite on iOS, Dexie in the
 * browser. initialize() must complete before STORAGE_ENGINE is injected.
 *
 * Unlike the sister apps, there is no fallback to Dexie when SQLite can't be
 * opened. They recover from one by syncing with a server; here it would
 * silently split notes across two databases. Startup fails visibly instead.
 */
@Injectable({ providedIn: 'root' })
export class StorageEngineFactory {
  private readonly dexieEngine = inject(DexieStorageEngine);
  private engine: StorageEngine | null = null;

  async initialize(): Promise<void> {
    if (this.engine) {
      return;
    }

    if (!isNativePlatform()) {
      this.engine = this.dexieEngine;
      return;
    }

    const [{ openCapacitorSqliteConnection }, { SqliteStorageEngine }] = await Promise.all([
      import('./sqlite-connection'),
      import('./sqlite-storage-engine'),
    ]);
    this.engine = new SqliteStorageEngine(await openCapacitorSqliteConnection());
  }

  getEngine(): StorageEngine {
    if (!this.engine) {
      throw new Error('StorageEngineFactory.initialize() must complete before engine use.');
    }

    return this.engine;
  }
}
