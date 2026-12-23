import { Injectable, inject, signal } from '@angular/core';
import { STORAGE_ENGINE } from '../core/data/storage-engine';
import type {
  Interaction,
  InteractionDetails,
  Thread,
  ThreadDetails,
} from '../core/models/journal';
import { byId } from '../core/utils/by-id.util';
import { today } from '../core/utils/day.util';

/**
 * Threads and the contact log, kept in memory like PeopleService. Writes reach
 * storage first, so a failed write is never shown as saved.
 */
@Injectable({ providedIn: 'root' })
export class JournalService {
  private readonly storage = inject(STORAGE_ENGINE);
  private readonly threads = signal<readonly Thread[]>([]);
  private readonly interactions = signal<readonly Interaction[]>([]);

  /** Must finish before the app shows people (main.ts). */
  async load(): Promise<void> {
    this.threads.set(await this.storage.listThreads());
    this.interactions.set(await this.storage.listInteractions());
  }

  /** Everything kept here, for noticing changes since a backup. */
  contents(): unknown {
    return [byId(this.threads()), byId(this.interactions())];
  }

  findThread(id: string): Thread | undefined {
    return this.threads().find((thread) => thread.id === id);
  }

  findInteraction(id: string): Interaction | undefined {
    return this.interactions().find((interaction) => interaction.id === id);
  }

  /** A person's or a group's own. Dated threads first, soonest first; then the newest. */
  openThreads(ownerId: string): Thread[] {
    return this.threads()
      .filter((thread) => ownerOf(thread) === ownerId && !thread.resolvedOn)
      .sort(
        (a, b) =>
          (a.day ?? '9999').localeCompare(b.day ?? '9999') || b.createdAt.localeCompare(a.createdAt)
      );
  }

  /** Most recently resolved first. */
  resolvedThreads(ownerId: string): Thread[] {
    return this.threads()
      .filter((thread) => ownerOf(thread) === ownerId && thread.resolvedOn)
      .sort((a, b) => (b.resolvedOn ?? '').localeCompare(a.resolvedOn ?? ''));
  }

  /** Newest first. */
  history(personId: string): Interaction[] {
    return this.interactions()
      .filter((interaction) => interaction.personIds.includes(personId))
      .sort((a, b) => b.day.localeCompare(a.day) || b.createdAt.localeCompare(a.createdAt));
  }

  /** The latest contact that counts, or undefined if there's none. */
  lastCatchUp(personId: string): Interaction | undefined {
    return this.history(personId).find((interaction) => interaction.catchUp);
  }

  async addThread(details: ThreadDetails): Promise<Thread> {
    const thread = createThread(details);
    await this.storage.putThread(thread);
    this.threads.update((all) => [...all, thread]);
    return thread;
  }

  /** Changes a thread; `change.title` must not be blank. */
  async updateThread(
    id: string,
    change: Partial<
      Pick<Thread, 'kind' | 'title' | 'day' | 'remindTime' | 'remindDay' | 'updates' | 'resolvedOn'>
    >
  ): Promise<void> {
    const existing = this.findThread(id);
    if (!existing) {
      throw new Error('This thread no longer exists.');
    }
    const merged = tidyReminder({ ...existing, ...change });
    const thread = { ...merged, title: threadTitle(merged.title), updatedAt: now() };
    await this.storage.putThread(thread);
    this.threads.update((all) => all.map((other) => (other.id === id ? thread : other)));
  }

  async removeThread(id: string): Promise<void> {
    await this.storage.deleteThread(id);
    this.threads.update((all) => all.filter((thread) => thread.id !== id));
  }

  /**
   * Saves a contact and the threads added with it together, so neither is
   * kept without the other. Pass `id` to change an existing contact.
   */
  async saveInteraction(
    details: InteractionDetails,
    newThreads: readonly ThreadDetails[],
    id?: string
  ): Promise<void> {
    const existing = id ? this.findInteraction(id) : undefined;
    if (id && !existing) {
      throw new Error('This entry no longer exists.');
    }
    if (details.personIds.length === 0) {
      throw new Error('Choose who you were in touch with.');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(details.day) || details.day > today()) {
      throw new Error('Choose today or an earlier day.');
    }

    const interaction: Interaction = {
      ...details,
      note: details.note.trim(),
      catchUp: details.method !== 'text' || details.catchUp,
      id: existing?.id ?? crypto.randomUUID(),
      createdAt: existing?.createdAt ?? now(),
      updatedAt: now(),
    };
    const threads = newThreads.map(createThread);

    await this.storage.runInTransaction(['interactions', 'threads'], async () => {
      await this.storage.putInteraction(interaction);
      for (const thread of threads) {
        await this.storage.putThread(thread);
      }
    });
    this.interactions.update((all) => [
      ...all.filter((other) => other.id !== interaction.id),
      interaction,
    ]);
    this.threads.update((all) => [...all, ...threads]);
  }

  async removeInteraction(id: string): Promise<void> {
    await this.storage.deleteInteraction(id);
    this.interactions.update((all) => all.filter((interaction) => interaction.id !== id));
  }

  /**
   * Part of deleting a person: call inside their transaction, then
   * `forgetPerson` once it commits. Contacts shared with others are kept for
   * them.
   */
  async deletePersonFromStorage(personId: string): Promise<void> {
    for (const thread of this.threads().filter((t) => t.personId === personId)) {
      await this.storage.deleteThread(thread.id);
    }
    for (const interaction of this.interactions().filter((i) => i.personIds.includes(personId))) {
      const remaining = withoutPerson(interaction, personId);
      await (remaining.personIds.length > 0
        ? this.storage.putInteraction(remaining)
        : this.storage.deleteInteraction(interaction.id));
    }
  }

  forgetPerson(personId: string): void {
    this.threads.update((all) => all.filter((thread) => thread.personId !== personId));
    this.interactions.update((all) =>
      all
        .map((interaction) => withoutPerson(interaction, personId))
        .filter((interaction) => interaction.personIds.length > 0)
    );
  }

  /**
   * Part of deleting a group: call inside its transaction, then `forgetGroup`
   * once it commits. With `keepFor`, its threads become that person's instead.
   */
  async deleteGroupFromStorage(groupId: string, keepFor?: string): Promise<void> {
    for (const thread of this.threads().filter((t) => t.groupId === groupId)) {
      await (keepFor
        ? this.storage.putThread(givenTo(thread, keepFor))
        : this.storage.deleteThread(thread.id));
    }
  }

  forgetGroup(groupId: string, keepFor?: string): void {
    this.threads.update((all) =>
      all.flatMap((thread) =>
        thread.groupId !== groupId ? [thread] : keepFor ? [givenTo(thread, keepFor)] : []
      )
    );
  }
}

function ownerOf({ groupId, personId }: Thread): string {
  return groupId ?? personId;
}

function givenTo({ groupId: _groupId, ...thread }: Thread, personId: string): Thread {
  return { ...thread, personId };
}

function now(): string {
  return new Date().toISOString();
}

function threadTitle(title: string): string {
  const trimmed = title.trim();
  if (!trimmed) {
    throw new Error('A thread needs a few words about what it is.');
  }
  return trimmed;
}

/** Keeps a reminder only with a date and time, and its day only if it's another one. */
function tidyReminder<T extends ThreadDetails>(thread: T): T {
  const { remindTime, remindDay, ...rest } = thread;
  const reminder =
    rest.day && remindTime
      ? { remindTime, ...(remindDay && remindDay !== rest.day ? { remindDay } : {}) }
      : {};
  return { ...rest, ...reminder } as T;
}

function createThread(details: ThreadDetails): Thread {
  const at = now();
  return {
    ...tidyReminder(details),
    title: threadTitle(details.title),
    id: crypto.randomUUID(),
    updates: [],
    resolvedOn: null,
    createdAt: at,
    updatedAt: at,
  };
}

function withoutPerson(interaction: Interaction, personId: string): Interaction {
  return interaction.personIds.includes(personId)
    ? { ...interaction, personIds: interaction.personIds.filter((id) => id !== personId) }
    : interaction;
}
