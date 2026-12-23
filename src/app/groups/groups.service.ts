import { Injectable, computed, inject, signal } from '@angular/core';
import { STORAGE_ENGINE } from '../core/data/storage-engine';
import type { Group, GroupDetails } from '../core/models/group';
import type { ReminderChange } from '../core/models/person';
import { byId } from '../core/utils/by-id.util';
import { JournalService } from '../journal/journal.service';

/** Groups, kept in memory like PeopleService. Writes reach storage first. */
@Injectable({ providedIn: 'root' })
export class GroupsService {
  private readonly storage = inject(STORAGE_ENGINE);
  private readonly journal = inject(JournalService);
  private readonly allGroups = signal<readonly Group[]>([]);

  readonly groups = computed(() =>
    [...this.allGroups()].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    )
  );

  /** Must finish before the app shows people (main.ts). */
  async load(): Promise<void> {
    this.allGroups.set(await this.storage.listGroups());
  }

  /** Everything kept here, for noticing changes since a backup. */
  contents(): unknown {
    return byId(this.allGroups());
  }

  find(id: string): Group | undefined {
    return this.allGroups().find((group) => group.id === id);
  }

  groupOf(personId: string): Group | undefined {
    return this.allGroups().find((group) => group.memberIds.includes(personId));
  }

  /** Two, unless one is all that's left of an existing group. */
  minMembers(id?: string): number {
    return Math.min(2, this.find(id ?? '')?.memberIds.length ?? 2);
  }

  async add(details: GroupDetails): Promise<Group> {
    const now = new Date().toISOString();
    const group: Group = {
      ...this.checked(details),
      id: crypto.randomUUID(),
      snoozedUntil: null,
      skippedOn: null,
      createdAt: now,
      updatedAt: now,
    };
    await this.storage.putGroup(group);
    this.allGroups.update((groups) => [...groups, group]);
    return group;
  }

  async update(id: string, details: GroupDetails): Promise<void> {
    await this.change(id, this.checked(details, id));
  }

  /** Snoozes or skips a group on Today. */
  async setReminder(id: string, change: ReminderChange): Promise<void> {
    await this.change(id, change);
  }

  /** Deletes the group and its own threads; its members and their history stay. */
  async remove(id: string): Promise<void> {
    await this.storage.runInTransaction(['personGroups', 'threads'], async () => {
      await this.storage.deleteGroup(id);
      await this.journal.deleteGroupFromStorage(id);
    });
    this.journal.forgetGroup(id);
    this.allGroups.update((groups) => groups.filter((group) => group.id !== id));
  }

  /**
   * Part of deleting a person or making them context only: call inside that
   * transaction, then `forgetPerson` once it commits. A group nobody is left
   * in goes too, with its threads unless `keepThreads` leaves them to the person.
   */
  async removePersonFromStorage(personId: string, keepThreads = false): Promise<void> {
    const group = this.groupOf(personId);
    if (!group) {
      return;
    }
    const remaining = withoutPerson(group, personId);
    if (remaining.memberIds.length > 0) {
      await this.storage.putGroup(remaining);
      return;
    }
    await this.storage.deleteGroup(group.id);
    await this.journal.deleteGroupFromStorage(group.id, keepThreads ? personId : undefined);
  }

  forgetPerson(personId: string, keepThreads = false): void {
    const group = this.groupOf(personId);
    if (group?.memberIds.length === 1) {
      this.journal.forgetGroup(group.id, keepThreads ? personId : undefined);
    }
    this.allGroups.update((groups) =>
      groups
        .map((group) => withoutPerson(group, personId))
        .filter((group) => group.memberIds.length > 0)
    );
  }

  private async change(id: string, change: Partial<Group>): Promise<void> {
    const existing = this.find(id);
    if (!existing) {
      throw new Error('This group no longer exists.');
    }
    const group = { ...existing, ...change, updatedAt: new Date().toISOString() };
    await this.storage.putGroup(group);
    this.allGroups.update((groups) => groups.map((other) => (other.id === id ? group : other)));
  }

  private checked(details: GroupDetails, id?: string): GroupDetails {
    const name = details.name.trim();
    if (!name) {
      throw new Error('A group needs a name.');
    }
    if (details.memberIds.length < this.minMembers(id)) {
      throw new Error('A group needs at least two people.');
    }
    if (details.memberIds.some((member) => (this.groupOf(member)?.id ?? id) !== id)) {
      throw new Error('Someone here is already in another group.');
    }
    return { ...details, name };
  }
}

function withoutPerson(group: Group, personId: string): Group {
  return group.memberIds.includes(personId)
    ? { ...group, memberIds: group.memberIds.filter((id) => id !== personId) }
    : group;
}
