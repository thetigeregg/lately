/** When catch-up reminders are sent and how many people are suggested (SPEC.md → Nudges). */
export interface NudgeSettings {
  /** Whether reminders are sent. Today suggests people either way. */
  enabled: boolean;
  /** Days reminders are sent, 0 = Sunday … 6 = Saturday; never empty. */
  weekdays: number[];
  /** Local time of day, 24-hour `HH:mm`. */
  time: string;
  /** The most people one reminder, or Today, suggests at first. */
  maxPeople: number;
}

export interface BirthdaySettings {
  enabled: boolean;
  /** Local time of day, 24-hour `HH:mm`. */
  time: string;
}

/** Reminders about news with a date, such as a surgery. */
export interface NewsSettings {
  enabled: boolean;
  /** Local time of day, 24-hour `HH:mm`. */
  time: string;
  /** On the day itself, or the day after, to ask how it went. */
  when: 'dayOf' | 'dayAfter';
}

/** Reminders that day about something I said I'd do or tell someone. */
export interface PromiseSettings {
  enabled: boolean;
  /** Local time of day, 24-hour `HH:mm`. */
  time: string;
}

export interface UserSettings {
  nudges: NudgeSettings;
  birthdays: BirthdaySettings;
  news: NewsSettings;
  promises: PromiseSettings;
}

/** Reminders start off, because turning them on is what asks for permission. */
export const DEFAULT_SETTINGS: UserSettings = {
  nudges: { enabled: false, weekdays: [0, 3], time: '18:00', maxPeople: 2 },
  birthdays: { enabled: false, time: '09:00' },
  news: { enabled: false, time: '09:00', when: 'dayOf' },
  promises: { enabled: false, time: '09:00' },
};
