import { Injectable, computed, inject, signal } from '@angular/core';
import { STORAGE_ENGINE } from '../core/data/storage-engine';
import { byId } from '../core/utils/by-id.util';
import { searchable } from '../core/utils/text.util';
import { GroupsService } from '../groups/groups.service';
import { lastCaughtUp, type LastCaughtUp } from '../journal/last-caught-up';
import { suggestFamily, wordFor, type FamilySuggestion } from '../core/models/family';
import type { Group } from '../core/models/group';
import type { AskAbout, NewsItem, ReminderContext } from '../today/today-planner';
import type { DatedThread } from '../notifications/notification-planner';
import { LogDraftService } from '../journal/log-draft.service';
import { JournalService } from '../journal/journal.service';
import {
  newPersonDetails,
  type Person,
  type PersonDetails,
  type ReminderChange,
} from '../core/models/person';
import { reminderOf } from '../core/models/journal';
import {
  ME_ID,
  connectionFor,
  isSameRelationship,
  refinedBy,
  type Relationship,
} from '../core/models/relationship';

/** A connection ready to show. `person` is null for the app's owner. */
/** Probably family, but not connected yet. */
export interface FamilyMember extends FamilySuggestion {
  name: string;
}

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
  private readonly groups = inject(GroupsService);
  private readonly drafts = inject(LogDraftService);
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

  /** What Today and reminders go by: each group, and everyone reminded about on their own. */
  readonly reminderContexts = computed((): ReminderContext[] => [
    ...this.groups.groups().map((group): ReminderContext => ({
      kind: 'group',
      target: group,
      ...this.lastCaughtUpWithGroup(group),
      news: this.newsAroundGroup(group),
      askAbout: this.takeTurns(this.askAboutWithGroup(group), group.memberIds),
    })),
    ...this.keepInTouch()
      .filter((person) => person.remindSeparately || !this.groups.groupOf(person.id))
      .map((person): ReminderContext => ({
        kind: 'person',
        target: person,
        last: this.lastCaughtUpWith(person),
        waitingFor: '',
        news: this.newsAround(person.id),
        askAbout: this.takeTurns(this.askAboutWith(person.id), [person.id]),
      })),
  ]);

  /** News and promises with a date, for reminders. Like Today, it leaves out whoever is paused. */
  readonly datedThreads = computed((): DatedThread[] => {
    const datedOf = (id: string, name: string, url: string, heardOn: string): DatedThread[] =>
      this.journal.openThreads(id).flatMap((thread) => {
        const { kind, day } = thread;
        return day ? [{ kind, name, url, day, heardOn, reminder: reminderOf(thread) }] : [];
      });
    /** Hearing from any member is enough for the group's own news. */
    const heardFromGroup = (group: Group): string =>
      this.lastCaughtUpWithGroup({ ...group, catchUpWith: 'anyone' }).last?.day ?? '';

    const fromPeople = this.people().flatMap((person) => {
      const { id, name } = person;
      const url = `/tabs/people/${id}`;
      if (person.kind === 'context') {
        return datedOf(id, name, url, this.lastHeardAbout(person));
      }
      const group = this.groups.groupOf(id);
      if (person.paused || (group?.paused && !person.remindSeparately)) {
        return [];
      }
      const own = this.lastCaughtUpWith(person)?.day ?? '';
      const heardOn = group?.catchUpWith === 'anyone' ? latest(own, heardFromGroup(group)) : own;
      return datedOf(id, name, url, heardOn);
    });
    const fromGroups = this.groups
      .groups()
      .filter(({ paused }) => !paused)
      .flatMap((group) =>
        datedOf(group.id, group.name, `/tabs/people/group/${group.id}`, heardFromGroup(group))
      );
    return [...fromPeople, ...fromGroups];
  });

  /** Must finish before the app shows people (main.ts). */
  async load(): Promise<void> {
    this.allPeople.set((await this.storage.listPeople()).map(withDefaults));
    this.relationships.set(await this.storage.listRelationships());
  }

  /** Everything kept here, for noticing changes since a backup. */
  contents(): unknown {
    return [byId(this.allPeople()), byId(this.relationships())];
  }

  find(id: string): Person | undefined {
    return this.allPeople().find((person) => person.id === id);
  }

  /** Everyone whose name contains `query`, including context people. */
  search(query: string): Person[] {
    const wanted = searchable(query);
    return this.people().filter((person) => searchable(person.name).includes(wanted));
  }

  /** Their name, with who they are to someone else for context people: "Leo, Nina's child". */
  describe(person: Person): string {
    const who = person.kind === 'context' ? this.whoIs(person) : '';
    return who ? `${person.name}, ${who}` : person.name;
  }

  /** Who they are to the first person they're connected to, such as "Nina's child", or empty. */
  whoIs(person: Person): string {
    const link = this.connectionsOf(person.id).find((connection) => connection.person);
    const role =
      link?.person &&
      this.connectionsOf(link.person.id).find((c) => c.relationshipId === link.relationshipId)
        ?.role;
    return link && role ? `${link.name}'s ${role}` : '';
  }

  /** Who I ask about someone who's context only, from the people I keep in touch with. */
  askedAboutWith(person: Person): Person[] {
    return person.kind === 'context'
      ? this.keepInTouch().filter(({ id }) => person.askWith.includes(id))
      : [];
  }

  /** Everyone context only I ask this person about. */
  askAboutWith(personId: string): AskAbout[] {
    const roles = this.rolesAround(personId);
    return this.people()
      .filter((other) => this.askedAboutWith(other).some(({ id }) => id === personId))
      .map((other) => ({ personId: other.id, who: withRole(other.name, roles.get(other.id)) }));
  }

  /** The same for a group's members, each once. Paused members are left out. */
  askAboutWithGroup(group: Group): AskAbout[] {
    const all = new Map<string, AskAbout>();
    for (const member of this.membersOf(group).filter((person) => !person.paused)) {
      for (const item of this.askAboutWith(member.id)) {
        all.set(item.personId, all.get(item.personId) ?? item);
      }
    }
    return [...all.values()];
  }

  /** Leaves out those with something going on, for pages that list it anyway. */
  withoutNews(people: readonly AskAbout[]): AskAbout[] {
    return people.filter(
      ({ personId }) => !this.journal.openThreads(personId).some(({ kind }) => kind === 'theirs')
    );
  }

  /** Starts the list two people further along after each day we caught up. */
  private takeTurns(people: AskAbout[], withIds: readonly string[]): AskAbout[] {
    const days = new Set(
      withIds.flatMap((id) =>
        this.journal
          .history(id)
          .filter(({ catchUp }) => catchUp)
          .map(({ day }) => day)
      )
    );
    const start = people.length > 0 ? (days.size * 2) % people.length : 0;
    return [...people.slice(start), ...people.slice(0, start)];
  }

  /** What everyone connected to this person is to them, by ID. */
  private rolesAround(personId: string): Map<string, string> {
    const roles = new Map<string, string>();
    for (const { person: other, role } of this.connectionsOf(personId)) {
      if (other && !roles.has(other.id)) {
        roles.set(other.id, role);
      }
    }
    return roles;
  }

  /** Chooses whether I ask one person about someone context only. */
  async setAskWith(aboutId: string, withId: string, ask: boolean): Promise<void> {
    const others = (this.find(aboutId)?.askWith ?? []).filter((id) => id !== withId);
    await this.change(aboutId, { askWith: ask ? [...others, withId] : others });
  }

  /**
   * What's going on with them, then with the people connected to them. News of
   * context people is only for those chosen to ask, connected or not.
   */
  newsAround(personId: string): NewsItem[] {
    const person = this.find(personId);
    const talkedOn = (person && this.lastCaughtUpWith(person)?.day) ?? '';
    const newsOf = (id: string, about: string, talkedOn: string): NewsItem[] =>
      this.journal
        .openThreads(id)
        .filter((thread) => thread.kind === 'theirs')
        .map((thread) => ({ thread, about, talkedOn }));
    const roles = this.rolesAround(personId);
    const asked = this.people().filter((other) =>
      this.askedAboutWith(other).some(({ id }) => id === personId)
    );
    const connected = [...roles.keys()]
      .flatMap((id) => this.find(id) ?? [])
      .filter((other) => other.kind !== 'context');
    const around = [...connected, ...asked].flatMap((other) => {
      const heardOn =
        other.kind === 'context'
          ? this.lastHeardAbout(other)
          : latest(talkedOn, this.lastCaughtUpWith(other)?.day ?? '');
      return newsOf(other.id, withRole(other.name, roles.get(other.id)), heardOn);
    });
    return [...newsOf(personId, '', talkedOn), ...around];
  }

  /**
   * For someone only followed through others: the last catch-up with them or
   * anyone I ask about them, or empty. News of a cousin could have come up
   * with either parent, so it's asked about once.
   */
  private lastHeardAbout(person: Person): string {
    return [person, ...this.askedAboutWith(person)]
      .map((other) => this.lastCaughtUpWith(other)?.day ?? '')
      .reduce(latest);
  }

  lastCaughtUpWith(person: Person): LastCaughtUp | null {
    return lastCaughtUp(person, this.journal.lastCatchUp(person.id));
  }

  /** In the order they're listed everywhere else. */
  membersOf(group: Group): Person[] {
    return this.people().filter((person) => group.memberIds.includes(person.id));
  }

  /**
   * The latest catch-up with anyone in the group or, if it takes everyone,
   * the one longest ago, with who that was. Paused members aren't waited for.
   */
  lastCaughtUpWithGroup(group: Group): { last: LastCaughtUp | null; waitingFor: string } {
    const members = this.membersOf(group);
    const everyone = group.catchUpWith === 'everyone';
    const active = members.filter((person) => !person.paused);
    const byDay = (everyone && active.length > 0 ? active : members)
      .map((person) => ({ name: person.name, last: this.lastCaughtUpWith(person) }))
      .sort((a, b) => (a.last?.day ?? '').localeCompare(b.last?.day ?? ''));
    const chosen = byDay.at(everyone ? 0 : -1);
    const together = byDay.every(({ last }) => last?.day === chosen?.last?.day);
    return {
      last: chosen?.last ?? null,
      waitingFor: everyone && !together && chosen ? chosen.name : '',
    };
  }

  /**
   * What's going on with the group, its members, then people connected to them.
   * If it takes everyone, a member's news waits for a catch-up with them; the
   * group's own could have come up with anyone.
   */
  newsAroundGroup(group: Group): NewsItem[] {
    const groupDay = this.lastCaughtUpWithGroup(group).last?.day ?? '';
    const members = this.membersOf(group).filter((person) => !person.paused);
    const news = members.map((person) => ({ person, items: this.newsAround(person.id) }));
    const own = news.flatMap(({ person, items }) =>
      items.filter(({ about }) => !about).map((item) => ({ ...item, about: person.name }))
    );
    const paused = this.membersOf(group).filter((person) => person.paused);
    const connected = news.flatMap(({ items }) =>
      items.filter(({ about, thread }) => about && !paused.some(({ id }) => id === thread.personId))
    );
    const talkedOnce = this.lastCaughtUpWithGroup({ ...group, catchUpWith: 'anyone' });
    const shared = this.journal
      .openThreads(group.id)
      .filter((thread) => thread.kind === 'theirs')
      .map((thread): NewsItem => ({
        thread,
        about: '',
        talkedOn: talkedOnce.last?.day ?? '',
      }));
    // Members are often connected to each other, or to the same people.
    const byThread = new Map<string, NewsItem>();
    for (const item of [...own, ...connected]) {
      const { about, talkedOn } = byThread.get(item.thread.id) ?? item;
      byThread.set(item.thread.id, {
        thread: item.thread,
        about,
        talkedOn: [talkedOn, item.talkedOn, group.catchUpWith === 'anyone' ? groupDay : ''].reduce(
          latest
        ),
      });
    }
    return [...shared, ...byThread.values()];
  }

  /** Snoozes or skips someone on Today. */
  async setReminder(id: string, change: ReminderChange): Promise<void> {
    await this.change(id, change);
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
    const change = { ...details, name: details.name.trim() };
    if (details.kind === 'keepInTouch' || !this.groups.groupOf(id)) {
      await this.change(id, change);
      return;
    }
    // Groups are only for people to keep in touch with.
    const person = this.changed(id, change);
    await this.storage.runInTransaction(['people', 'personGroups', 'threads'], async () => {
      await this.storage.putPerson(person);
      await this.groups.removePersonFromStorage(id, true);
    });
    this.show(person);
    this.groups.forgetPerson(id, true);
  }

  private async change(id: string, change: Partial<Person>): Promise<void> {
    const person = this.changed(id, change);
    await this.storage.putPerson(person);
    this.show(person);
  }

  private changed(id: string, change: Partial<Person>): Person {
    const existing = this.find(id);
    if (!existing) {
      throw new Error('This person no longer exists.');
    }
    return { ...existing, ...change, updatedAt: new Date().toISOString() };
  }

  private show(person: Person): void {
    this.allPeople.update((people) =>
      people.map((other) => (other.id === person.id ? person : other))
    );
  }

  /** Deletes the person with their relationships, threads, and place in groups and the contact log. */
  async remove(id: string): Promise<void> {
    const theirs = this.relationships().filter((r) => r.fromId === id || r.toId === id);
    await this.storage.runInTransaction(
      ['people', 'relationships', 'personGroups', 'threads', 'interactions', 'meta'],
      async () => {
        await this.storage.deletePerson(id);
        await this.journal.deletePersonFromStorage(id);
        await this.groups.removePersonFromStorage(id);
        await this.drafts.removePersonFromStorage(id);
        for (const relationship of theirs) {
          await this.storage.deleteRelationship(relationship.id);
        }
      }
    );
    this.allPeople.update((people) => people.filter((person) => person.id !== id));
    this.relationships.update((all) => all.filter((r) => !theirs.includes(r)));
    this.journal.forgetPerson(id);
    this.groups.forgetPerson(id);
  }

  /**
   * Does nothing if the same connection exists, whichever way round it was
   * entered. A more specific word, such as "brother" for a sibling, updates it.
   */
  async connect(details: NewRelationship): Promise<void> {
    const relationship = createRelationship(details);
    if (this.relationships().some((other) => isSameRelationship(relationship, other))) {
      return;
    }
    for (const stored of this.relationships()) {
      const words = refinedBy(stored, relationship);
      if (words) {
        const refined = { ...stored, ...words };
        await this.storage.putRelationship(refined);
        this.relationships.update((all) => all.map((r) => (r.id === stored.id ? refined : r)));
        return;
      }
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

  /** Family who could be connected to them, going by the connections there are. */
  familyOf(personId: string): FamilyMember[] {
    // Hidden from either one's page.
    const hides = (id: string, otherId: string, kin: string): boolean =>
      this.find(id)?.notConnectedTo?.some((not) => not.id === otherId && not.kin === kin) ?? false;
    return suggestFamily(
      this.relationships(),
      personId,
      (otherId, kin, reverseKin) =>
        hides(personId, otherId, kin) || hides(otherId, personId, reverseKin)
    ).flatMap((suggestion) => {
      const { otherId } = suggestion;
      const name = otherId === ME_ID ? 'Me' : this.find(otherId)?.name;
      return name ? [{ ...suggestion, name }] : [];
    });
  }

  /** Stops suggesting that they're family in this way. */
  async hideFamily(personId: string, { otherId, kin }: FamilySuggestion): Promise<void> {
    const hidden = this.find(personId)?.notConnectedTo ?? [];
    await this.change(personId, { notConnectedTo: [...hidden, { id: otherId, kin }] });
  }

  /** The word that fits someone, such as "mother", if a connection shows which. */
  wordFor(id: string, words: readonly string[]): string {
    return wordFor(this.relationships(), id, words);
  }

  async disconnect(relationshipId: string): Promise<void> {
    await this.storage.deleteRelationship(relationshipId);
    this.relationships.update((all) => all.filter((r) => r.id !== relationshipId));
  }
}

/** "Leo (child)", or just the name if they aren't connected. */
function withRole(name: string, role: string | undefined): string {
  return role ? `${name} (${role})` : name;
}

/** Of two days, either of which can be empty. */
function latest(a: string, b: string): string {
  return a > b ? a : b;
}

/** Fills in fields added since the person was saved. */
function withDefaults(stored: Person): Person {
  return {
    ...newPersonDetails(stored.name, stored.kind),
    ...stored,
    snoozedUntil: (stored as Partial<Person>).snoozedUntil ?? null,
    skippedOn: (stored as Partial<Person>).skippedOn ?? null,
  };
}

function createPerson(details: PersonDetails): Person {
  const name = details.name.trim();
  if (!name) {
    throw new Error('A person needs a name.');
  }
  const now = new Date().toISOString();
  return {
    ...details,
    name,
    id: crypto.randomUUID(),
    snoozedUntil: null,
    skippedOn: null,
    createdAt: now,
    updatedAt: now,
  };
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
