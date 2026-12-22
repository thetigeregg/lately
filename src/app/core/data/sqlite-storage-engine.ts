import type { Group } from '../models/group';
import type { Interaction, Thread } from '../models/journal';
import type { Person } from '../models/person';
import type { Relationship } from '../models/relationship';
import type { UserSettings } from '../models/settings';
import type { SqliteConnection } from './sqlite-connection';
import { nestedScopeViolation, MetaEntry, StorageEngine, StorageScope } from './storage-engine';
import {
  isInsideStorageTransaction,
  runInsideStorageTransactionZone,
} from './storage-transaction-context';

const SETTINGS_ROW_ID = 1;

/** Tables with a text `key` and a JSON `payload`. */
type KeyedTable = 'meta' | 'people' | 'relationships' | 'personGroups' | 'threads' | 'interactions';

interface PayloadRow {
  payload: string;
}

/**
 * SQLite storage engine for iOS (@capacitor-community/sqlite). Ported from
 * PokePaper. Each table keeps its indexed columns plus the full entity as a
 * JSON `payload`, so both engines return identical entities.
 *
 * There is one connection, so a BEGIN applies to every statement sent on it
 * until COMMIT/ROLLBACK. To keep outside callers from joining (and being
 * rolled back with) someone else's transaction, every operation goes through
 * `serialized()`: calls made inside a transaction action run immediately, and
 * all others wait in the same queue as transactions.
 */
export class SqliteStorageEngine implements StorageEngine {
  private transactionQueue: Promise<unknown> = Promise.resolve();
  private activeScope: ReadonlySet<StorageScope> | null = null;
  /** Set when a rollback failed: later writes could join, and be lost with, its transaction. */
  private stuck = false;

  constructor(private readonly connection: SqliteConnection) {}

  runInTransaction<T>(scope: readonly StorageScope[], action: () => Promise<T>): Promise<T> {
    if (isInsideStorageTransaction()) {
      const violation = this.activeScope ? nestedScopeViolation(this.activeScope, scope) : null;
      return violation ? Promise.reject(violation) : action();
    }

    return this.enqueue(() =>
      runInsideStorageTransactionZone(async () => {
        this.activeScope = new Set(scope);

        try {
          await this.connection.beginTransaction();
          try {
            const result = await action();
            await this.connection.commitTransaction();
            return result;
          } catch (error: unknown) {
            await this.connection.rollbackTransaction().catch((rollbackError: unknown) => {
              // SQLite already undid it itself, as when the phone is full.
              if (!/no transaction is active/i.test(String(rollbackError))) {
                console.error(rollbackError);
                this.stuck = true;
              }
            });
            throw error;
          }
        } finally {
          this.activeScope = null;
        }
      })
    );
  }

  async getSettings(): Promise<UserSettings | undefined> {
    return (await this.first('SELECT payload FROM settings WHERE id = ?', [SETTINGS_ROW_ID])) as
      UserSettings | undefined;
  }

  async putSettings(settings: UserSettings): Promise<void> {
    await this.run(
      `INSERT INTO settings (id, payload) VALUES (?, ?)
       ON CONFLICT(id) DO UPDATE SET payload = excluded.payload`,
      [SETTINGS_ROW_ID, JSON.stringify(settings)]
    );
  }

  async getMeta(key: string): Promise<MetaEntry | undefined> {
    return (await this.first('SELECT payload FROM meta WHERE key = ?', [key])) as
      MetaEntry | undefined;
  }

  async putMeta(entry: MetaEntry): Promise<void> {
    await this.put('meta', entry.key, entry);
  }

  async listPeople(): Promise<Person[]> {
    return (await this.list('people')) as Person[];
  }

  async putPerson(person: Person): Promise<void> {
    await this.put('people', person.id, person);
  }

  async deletePerson(id: string): Promise<void> {
    await this.run('DELETE FROM people WHERE key = ?', [id]);
  }

  async listRelationships(): Promise<Relationship[]> {
    return (await this.list('relationships')) as Relationship[];
  }

  async putRelationship(relationship: Relationship): Promise<void> {
    await this.put('relationships', relationship.id, relationship);
  }

  async deleteRelationship(id: string): Promise<void> {
    await this.run('DELETE FROM relationships WHERE key = ?', [id]);
  }

  async listGroups(): Promise<Group[]> {
    return (await this.list('personGroups')) as Group[];
  }

  async putGroup(group: Group): Promise<void> {
    await this.put('personGroups', group.id, group);
  }

  async deleteGroup(id: string): Promise<void> {
    await this.run('DELETE FROM personGroups WHERE key = ?', [id]);
  }

  async listThreads(): Promise<Thread[]> {
    return (await this.list('threads')) as Thread[];
  }

  async putThread(thread: Thread): Promise<void> {
    await this.put('threads', thread.id, thread);
  }

  async deleteThread(id: string): Promise<void> {
    await this.run('DELETE FROM threads WHERE key = ?', [id]);
  }

  async listInteractions(): Promise<Interaction[]> {
    return (await this.list('interactions')) as Interaction[];
  }

  async putInteraction(interaction: Interaction): Promise<void> {
    await this.put('interactions', interaction.id, interaction);
  }

  async deleteInteraction(id: string): Promise<void> {
    await this.run('DELETE FROM interactions WHERE key = ?', [id]);
  }

  private async put(table: KeyedTable, key: string, entity: unknown): Promise<void> {
    await this.run(
      `INSERT INTO ${table} (key, payload) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET payload = excluded.payload`,
      [key, JSON.stringify(entity)]
    );
  }

  private async list(table: KeyedTable): Promise<unknown[]> {
    const rows = await this.serialized(() =>
      this.connection.query<PayloadRow>(`SELECT payload FROM ${table} ORDER BY key`, [])
    );
    return rows.map((row) => JSON.parse(row.payload) as unknown);
  }

  private async run(statement: string, values: unknown[]): Promise<void> {
    await this.serialized(() => this.connection.run(statement, values));
  }

  private async first(statement: string, values: unknown[]): Promise<unknown> {
    const rows = await this.serialized(() => this.connection.query<PayloadRow>(statement, values));
    const row = rows.at(0);
    return row ? (JSON.parse(row.payload) as unknown) : undefined;
  }

  /** Runs now when inside a transaction action; otherwise queues behind open transactions. */
  private serialized<R>(operation: () => Promise<R>): Promise<R> {
    return isInsideStorageTransaction() ? operation() : this.enqueue(operation);
  }

  private enqueue<R>(operation: () => Promise<R>): Promise<R> {
    const run = (): Promise<R> =>
      this.stuck
        ? Promise.reject(new Error("Lately can't save right now. Close the app and open it again."))
        : operation();
    const queued = this.transactionQueue.then(run, run);
    this.transactionQueue = queued.catch(() => undefined);
    return queued;
  }
}
