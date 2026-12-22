import { Injectable, computed, inject, signal } from '@angular/core';
import { STORAGE_ENGINE } from '../core/data/storage-engine';
import { JournalService } from '../journal/journal.service';
import type { Person, PersonDetails } from '../core/models/person';
import {
  ME_ID,
  connectionFor,
  isSameRelationship,
  type Relationship,
} from '../core/models/relationship';

/** A connection ready to show. `person` is null for the app's owner. */
export interface PersonConnection {
  relationshipId: string;
  person: Person | null;
  name: string;
  role: string;
}

export type NewRelationship = Omit<Relationship, 'id'>;

/**
 * People and how they're connected, kept in memory: there are tens of them,
 * not thousands. Writes reach storage first, so a failed write is never shown
 * as saved; it rejects and the caller reports it.
 */
@Injectable({ providedIn: 'root' })
export class PeopleService {
  private readonly storage = inject(STORAGE_ENGINE);
  private readonly journal = inject(JournalService);
  private readonly allPeople = signal<readonly Person[]>([]);
  private readonly relationships = signal<readonly Relationship[]>([]);

  readonly people = computed(() =>
    [...this.allPeople()].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    )
  );
  readonly keepInTouch = computed(() =>
    this.people().filter((person) => person.kind === 'keepInTouch')
  );

  /** Must finish before the app shows people (main.ts). */
  async load(): Promise<void> {
    this.allPeople.set(await this.storage.listPeople());
    this.relationships.set(await this.storage.listRelationships());
  }

  find(id: string): Person | undefined {
    return this.allPeople().find((person) => person.id === id);
  }

  /** Everyone whose name contains `query`, including context people. */
  search(query: string): Person[] {
    const wanted = searchable(query);
    return this.people().filter((person) => searchable(person.name).includes(wanted));
  }

  connectionsOf(personId: string): PersonConnection[] {
    return this.relationships().flatMap((relationship): PersonConnection[] => {
      const connection = connectionFor(relationship, personId);
      if (!connection) {
        return [];
      }
      const { relationshipId, otherId, role } = connection;
      if (otherId === ME_ID) {
        return [{ relationshipId, person: null, name: 'Me', role }];
      }
      const person = this.find(otherId);
      return person ? [{ relationshipId, person, name: person.name, role }] : [];
    });
  }

  async add(details: PersonDetails): Promise<Person> {
    const person = createPerson(details);
    await this.storage.putPerson(person);
    this.allPeople.update((people) => [...people, person]);
    return person;
  }

  async update(id: string, details: PersonDetails): Promise<void> {
    const existing = this.find(id);
    if (!existing) {
      throw new Error('This person no longer exists.');
    }
    const person = {
      ...existing,
      ...details,
      name: details.name.trim(),
      updatedAt: new Date().toISOString(),
    };
    await this.storage.putPerson(person);
    this.allPeople.update((people) => people.map((other) => (other.id === id ? person : other)));
  }

  /** Deletes the person with their relationships, threads, and place in the contact log. */
  async remove(id: string): Promise<void> {
    const theirs = this.relationships().filter((r) => r.fromId === id || r.toId === id);
    await this.storage.runInTransaction(
      ['people', 'relationships', 'threads', 'interactions'],
      async () => {
        await this.storage.deletePerson(id);
        await this.journal.deletePersonFromStorage(id);
        for (const relationship of theirs) {
          await this.storage.deleteRelationship(relationship.id);
        }
      }
    );
    this.allPeople.update((people) => people.filter((person) => person.id !== id));
    this.relationships.update((all) => all.filter((r) => !theirs.includes(r)));
    this.journal.forgetPerson(id);
  }

  /** Does nothing if the same connection exists, whichever way round it was entered. */
  async connect(details: NewRelationship): Promise<void> {
    const relationship = createRelationship(details);
    if (this.relationships().some((other) => isSameRelationship(relationship, other))) {
      return;
    }
    await this.storage.putRelationship(relationship);
    this.relationships.update((all) => [...all, relationship]);
  }

  /** Adds a person and connects them in one step, so neither is saved without the other. */
  async addConnected(
    details: PersonDetails,
    relationshipTo: Omit<NewRelationship, 'fromId'>
  ): Promise<Person> {
    const person = createPerson(details);
    const relationship = createRelationship({ ...relationshipTo, fromId: person.id });
    await this.storage.runInTransaction(['people', 'relationships'], async () => {
      await this.storage.putPerson(person);
      await this.storage.putRelationship(relationship);
    });
    this.allPeople.update((people) => [...people, person]);
    this.relationships.update((all) => [...all, relationship]);
    return person;
  }

  async disconnect(relationshipId: string): Promise<void> {
    await this.storage.deleteRelationship(relationshipId);
    this.relationships.update((all) => all.filter((r) => r.id !== relationshipId));
  }
}

function createPerson(details: PersonDetails): Person {
  const name = details.name.trim();
  if (!name) {
    throw new Error('A person needs a name.');
  }
  const now = new Date().toISOString();
  return { ...details, name, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
}

function createRelationship(details: NewRelationship): Relationship {
  if (details.fromId === details.toId) {
    throw new Error("A person can't be connected to themselves.");
  }
  const custom = details.type === 'custom';
  const label = custom ? details.label.trim() : '';
  if (custom && !label) {
    throw new Error('A custom connection needs a description.');
  }
  return {
    ...details,
    id: crypto.randomUUID(),
    label,
    // Most custom connections read the same both ways ("roommate").
    reverseLabel: custom ? details.reverseLabel.trim() || label : '',
  };
}

/** Lowercase without accents, so "jose" finds "José". */
function searchable(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}
