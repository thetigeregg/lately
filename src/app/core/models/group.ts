import type { SnoozeReminder } from './person';

/** Whether catching up with one member is enough, or it takes all of them. */
export type CatchUpWith = 'anyone' | 'everyone';

/** People who share one rhythm, such as a couple or a family (SPEC.md → Groups). */
export interface Group {
  id: string;
  name: string;
  /** People to keep in touch with. Someone is in one group at most. */
  memberIds: string[];
  /** Days between catch-ups before the group is suggested on Today. */
  rhythmDays: number;
  catchUpWith: CatchUpWith;
  /** Never suggested while true. */
  paused: boolean;
  /** `YYYY-MM-DD` it can be suggested again, or null. */
  snoozedUntil: string | null;
  /** Set if I chose a time too; missing or null otherwise. */
  snoozeReminder?: SnoozeReminder | null;
  /** `YYYY-MM-DD` of the last "skip this time", which restarts the rhythm. */
  skippedOn: string | null;
  createdAt: string;
  updatedAt: string;
}

/** What a group is created or edited with; the rest is filled in on save. */
export type GroupDetails = Pick<
  Group,
  'name' | 'memberIds' | 'rhythmDays' | 'catchUpWith' | 'paused'
>;
