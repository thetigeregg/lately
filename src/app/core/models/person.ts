/** `context` people matter to someone else's story and are never nudged (SPEC.md → People). */
export type PersonKind = 'keepInTouch' | 'context';

export type ContactMethod = 'call' | 'text' | 'visit';

export interface Person {
  id: string;
  name: string;
  kind: PersonKind;
  /** `YYYY-MM-DD`, or `--MM-DD` when the year isn't known. */
  birthday: string | null;
  location: string;
  phone: string;
  email: string;
  preferredContact: ContactMethod | null;
  /** Lasting facts: gift ideas, allergies, touchy subjects. */
  facts: string;
  createdAt: string;
  updatedAt: string;
}

/** What a person is created or edited with; the rest is filled in on save. */
export type PersonDetails = Omit<Person, 'id' | 'createdAt' | 'updatedAt'>;

export function newPersonDetails(name: string, kind: PersonKind): PersonDetails {
  return {
    name,
    kind,
    birthday: null,
    location: '',
    phone: '',
    email: '',
    preferredContact: null,
    facts: '',
  };
}
