import type { ContactMethod } from './person';

/** `theirs`: something going on in their life. `mine`: something I want to tell them or promised to do. */
export type ThreadKind = 'theirs' | 'mine';

export interface ThreadUpdate {
  /** `YYYY-MM-DD`. */
  day: string;
  text: string;
}

export interface Thread {
  id: string;
  /** Whose it is, or empty for a group's. */
  personId: string;
  /** The group it's about as a whole, such as a family's move. */
  groupId?: string;
  kind: ThreadKind;
  title: string;
  /** `YYYY-MM-DD`, or null when it has no date. */
  day: string | null;
  updates: ThreadUpdate[];
  /** `YYYY-MM-DD`, or null while it's open. */
  resolvedOn: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ThreadDetails = Pick<Thread, 'personId' | 'groupId' | 'kind' | 'title' | 'day'>;

/** One call, text, or visit with one or more people. */
export interface Interaction {
  id: string;
  personIds: string[];
  method: ContactMethod;
  /** `YYYY-MM-DD`. */
  day: string;
  /** Whether it resets the keep-in-touch clock. Always true for calls and visits. */
  catchUp: boolean;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export type InteractionDetails = Omit<Interaction, 'id' | 'createdAt' | 'updatedAt'>;
