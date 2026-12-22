import { Injectable, inject } from '@angular/core';
import { Table, Transaction } from 'dexie';
import type { UserSettings } from '../models/settings';
import { AppDb, SettingsRow } from './app-db';
import { nestedScopeViolation, MetaEntry, StorageEngine, StorageScope } from './storage-engine';
import {
  isInsideStorageTransaction,
  runInsideStorageTransactionZone,
} from './storage-transaction-context';

interface ActiveTransaction {
  transaction: Transaction;
  scope: ReadonlySet<StorageScope>;
}

const SETTINGS_ROW_ID = 1;

/**
 * IndexedDB storage engine, used in the browser for development. Ported from
 * PokePaper.
 *
 * While a runInTransaction action is executing, operations are routed through
 * transaction-bound table handles rather than relying on Dexie's zone
 * propagation, which is unreliable across native awaits in some environments.
 */
@Injectable({ providedIn: 'root' })
export class DexieStorageEngine implements StorageEngine {
  private readonly db = inject(AppDb);
  private activeTransaction: ActiveTransaction | null = null;
  private transactionQueue: Promise<unknown> = Promise.resolve();

  runInTransaction<T>(scope: readonly StorageScope[], action: () => Promise<T>): Promise<T> {
    const active = this.activeTransaction;
    if (active && isInsideStorageTransaction()) {
      const violation = nestedScopeViolation(active.scope, scope);
      return violation ? Promise.reject(violation) : action();
    }

    const run = (): Promise<T> =>
      this.db.transaction('rw', [...scope], (transaction) => {
        this.activeTransaction = { transaction, scope: new Set(scope) };
        return runInsideStorageTransactionZone(action).finally(() => {
          this.activeTransaction = null;
        });
      });

    const queued = this.transactionQueue.then(run, run);
    this.transactionQueue = queued.catch(() => undefined);
    return queued;
  }

  async getSettings(): Promise<UserSettings | undefined> {
    const row = await this.table<SettingsRow, number>('settings').get(SETTINGS_ROW_ID);
    if (!row) {
      return undefined;
    }

    const { id: _id, ...settings } = row;
    return settings;
  }

  async putSettings(settings: UserSettings): Promise<void> {
    await this.table<SettingsRow, number>('settings').put({ ...settings, id: SETTINGS_ROW_ID });
  }

  async getMeta(key: string): Promise<MetaEntry | undefined> {
    return this.table<MetaEntry, string>('meta').get(key);
  }

  async putMeta(entry: MetaEntry): Promise<void> {
    await this.table<MetaEntry, string>('meta').put(entry);
  }

  private table<Row, Key>(scope: StorageScope): Table<Row, Key> {
    return this.activeTransaction && isInsideStorageTransaction()
      ? this.activeTransaction.transaction.table<Row, Key>(scope)
      : this.db.table<Row, Key>(scope);
  }
}
