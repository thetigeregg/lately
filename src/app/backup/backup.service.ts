import { Injectable, computed, inject, signal } from '@angular/core';
import { STORAGE_ENGINE } from '../core/data/storage-engine';
import type { Group } from '../core/models/group';
import type { Interaction, Thread } from '../core/models/journal';
import type { Person } from '../core/models/person';
import type { Relationship } from '../core/models/relationship';
import type { UserSettings } from '../core/models/settings';
import { daysBetween, toDay, today } from '../core/utils/day.util';
import { GroupsService } from '../groups/groups.service';
import { JournalService } from '../journal/journal.service';
import { LogDraftService } from '../journal/log-draft.service';
import { PeopleService } from '../people/people.service';
import { SettingsService } from '../settings/settings.service';
import { BackupError, decryptBackup, encryptBackup } from './backup-crypto';
import { saveBackupFile } from './backup-file';

const LAST_BACKUP_KEY = 'lastBackup';
/** Days before Today suggests another backup. */
const REMIND_AFTER_DAYS = 30;
/** Sooner for the first one, since everything would be lost. */
const REMIND_FIRST_AFTER_DAYS = 7;

const SNAPSHOT_SCOPES = [
  'settings',
  'people',
  'relationships',
  'personGroups',
  'threads',
  'interactions',
] as const;

/** Everything in the app except an unfinished log entry. */
interface Snapshot {
  settings: UserSettings | null;
  people: Person[];
  relationships: Relationship[];
  /** Empty for backups made before there were groups. */
  groups: Group[];
  threads: Thread[];
  interactions: Interaction[];
}

/** An opened backup, ready to restore. */
export interface OpenedBackup {
  createdAt: string;
  snapshot: Snapshot;
}

/** Password-protected backup files. They're the only copy of the data besides the phone. */
@Injectable({ providedIn: 'root' })
export class BackupService {
  private readonly storage = inject(STORAGE_ENGINE);
  private readonly people = inject(PeopleService);
  private readonly journal = inject(JournalService);
  private readonly groups = inject(GroupsService);
  private readonly settings = inject(SettingsService);
  private readonly draft = inject(LogDraftService);

  /** When the data was last backed up, as an ISO time, or null if never. */
  readonly lastBackup = signal<string | null>(null);

  /** When something not in the last backup was first at risk, or null if it's all backed up. */
  private readonly unsavedSince = computed(() => {
    const last = this.lastBackup();
    const people = this.people.people();
    if (last) {
      const changed = [this.people, this.groups, this.journal].map((service) =>
        service.lastChange()
      );
      return changed.some((at) => at > last) ? last : null;
    }
    return people.map(({ createdAt }) => createdAt).sort()[0] ?? null;
  });

  /** Must finish before the app starts (main.ts). */
  async load(): Promise<void> {
    this.lastBackup.set((await this.storage.getMeta(LAST_BACKUP_KEY))?.value ?? null);
  }

  /** Whether Today should suggest a backup on `day`. */
  isDue(day = today()): boolean {
    const since = this.unsavedSince();
    const limit = this.lastBackup() ? REMIND_AFTER_DAYS : REMIND_FIRST_AFTER_DAYS;
    return since !== null && daysBetween(toDay(new Date(since)), day) >= limit;
  }

  /** Returns whether the file was saved, rather than canceled. */
  async create(password: string): Promise<boolean> {
    const createdAt = new Date().toISOString();
    // One transaction, so the parts belong together.
    const snapshot = await this.storage.runInTransaction(
      SNAPSHOT_SCOPES,
      async (): Promise<Snapshot> => ({
        settings: (await this.storage.getSettings()) ?? null,
        people: await this.storage.listPeople(),
        relationships: await this.storage.listRelationships(),
        groups: await this.storage.listGroups(),
        threads: await this.storage.listThreads(),
        interactions: await this.storage.listInteractions(),
      })
    );
    const file = await encryptBackup(JSON.stringify(snapshot), password, createdAt);
    const name = `Lately ${toDay(new Date())}.lately-backup`;
    if (!(await saveBackupFile(name, file))) {
      return false;
    }
    await this.setLastBackup(createdAt);
    return true;
  }

  /** Checks the password and contents. Changes nothing. */
  async open(file: string, password: string): Promise<OpenedBackup> {
    const { content, createdAt } = await decryptBackup(file, password);
    const snapshot = JSON.parse(content) as Partial<Snapshot>;
    const { people, relationships, groups = [], threads, interactions } = snapshot;
    if (![people, relationships, groups, threads, interactions].every(Array.isArray)) {
      throw new BackupError('This backup file is damaged.');
    }
    return { createdAt, snapshot: { ...(snapshot as Snapshot), groups } };
  }

  /** Replaces everything in the app. If it fails, nothing changes. */
  async restore({ createdAt, snapshot }: OpenedBackup): Promise<void> {
    const { storage } = this;
    await storage.runInTransaction(SNAPSHOT_SCOPES, async () => {
      for (const { id } of await storage.listPeople()) {
        await storage.deletePerson(id);
      }
      for (const { id } of await storage.listRelationships()) {
        await storage.deleteRelationship(id);
      }
      for (const { id } of await storage.listGroups()) {
        await storage.deleteGroup(id);
      }
      for (const { id } of await storage.listThreads()) {
        await storage.deleteThread(id);
      }
      for (const { id } of await storage.listInteractions()) {
        await storage.deleteInteraction(id);
      }
      for (const person of snapshot.people) {
        await storage.putPerson(person);
      }
      for (const relationship of snapshot.relationships) {
        await storage.putRelationship(relationship);
      }
      for (const group of snapshot.groups) {
        await storage.putGroup(group);
      }
      for (const thread of snapshot.threads) {
        await storage.putThread(thread);
      }
      for (const interaction of snapshot.interactions) {
        await storage.putInteraction(interaction);
      }
      if (snapshot.settings) {
        await storage.putSettings(snapshot.settings);
      }
    });
    await Promise.all([
      this.journal.load(),
      this.people.load(),
      this.groups.load(),
      this.settings.load(),
    ]);
    // It may mention people who are gone now.
    await this.draft.clear();
    await this.setLastBackup(createdAt);
  }

  private async setLastBackup(at: string): Promise<void> {
    await this.storage.putMeta({ key: LAST_BACKUP_KEY, value: at });
    this.lastBackup.set(at);
  }
}
