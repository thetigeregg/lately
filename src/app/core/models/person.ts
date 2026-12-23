/** `context` people matter to someone else's story and are never nudged (SPEC.md → People). */
export type PersonKind = 'keepInTouch' | 'context';

/** `text` covers any messaging app, and is shown as "message". */
export type ContactMethod = 'call' | 'text' | 'visit';

export const CONTACT_METHOD_LABELS: Record<ContactMethod, string> = {
  call: 'Call',
  text: 'Message',
  visit: 'Visit',
};

/** A reminder at the end of a snooze, on its `snoozedUntil` day. */
export interface SnoozeReminder {
  /** Local time of day, 24-hour `HH:mm`. */
  time: string;
  /** `YYYY-MM-DD` it was chosen. Catching up from then on makes it unnecessary. */
  setOn: string;
}

export interface Person {
  id: string;
  name: string;
  kind: PersonKind;
  /** `YYYY-MM-DD`, or `--MM-DD` when the year isn't known. */
  birthday: string | null;
  location: string;
  /** Where they live, such as `Europe/Lisbon`, or null. */
  timeZone: string | null;
  /** Lasting facts: gift ideas, allergies, touchy subjects. */
  facts: string;
  /** Days between catch-ups before they're suggested on Today. */
  rhythmDays: number;
  /** `YYYY-MM-DD`: roughly when I last caught up with them before logging any, or null. */
  estimatedCatchUp: string | null;
  /** Never suggested while true. */
  paused: boolean;
  /** Whether they're also suggested on their own while in a group. */
  remindSeparately: boolean;
  /** Whether I'm reminded of their birthday although they're context only. */
  remindBirthday: boolean;
  /** IDs of who I ask about them, for context people. Only they show their news. */
  askWith: string[];
  /** `YYYY-MM-DD` they can be suggested again, or null. */
  snoozedUntil: string | null;
  /** Set if I chose a time too; missing or null otherwise. */
  snoozeReminder?: SnoozeReminder | null;
  /** `YYYY-MM-DD` of the last "skip this time", which restarts the rhythm. */
  skippedOn: string | null;
  /** Family suggestions I've hidden: who, and what they'd be to this person ("sibling"). */
  notConnectedTo?: { id: string; kin: string }[];
  createdAt: string;
  updatedAt: string;
}

/** What a person is created or edited with; the rest is filled in on save. */
export type PersonDetails = Omit<
  Person,
  | 'id'
  | 'snoozedUntil'
  | 'snoozeReminder'
  | 'skippedOn'
  | 'notConnectedTo'
  | 'createdAt'
  | 'updatedAt'
>;

/** What "Not now" on Today changes, for a person or a group. */
export type ReminderChange = Partial<Pick<Person, 'snoozedUntil' | 'snoozeReminder' | 'skippedOn'>>;

const DEFAULT_RHYTHM_DAYS = 30;

export const RHYTHMS: readonly { days: number; label: string }[] = [
  { days: 7, label: 'Weekly' },
  { days: DEFAULT_RHYTHM_DAYS, label: 'Monthly' },
  { days: 91, label: 'Every 3 months' },
];

export function rhythmLabel(days: number): string {
  return (
    RHYTHMS.find((rhythm) => rhythm.days === days)?.label ??
    (days === 1 ? 'Every day' : `Every ${String(days)} days`)
  );
}

export function newPersonDetails(name: string, kind: PersonKind): PersonDetails {
  return {
    name,
    kind,
    birthday: null,
    location: '',
    timeZone: null,
    facts: '',
    rhythmDays: DEFAULT_RHYTHM_DAYS,
    estimatedCatchUp: null,
    paused: false,
    remindSeparately: false,
    remindBirthday: false,
    askWith: [],
  };
}
