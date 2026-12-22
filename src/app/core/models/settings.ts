/** When nudges are sent and how many people each one suggests (SPEC.md → Nudges). */
export interface NudgeSettings {
  /** Days nudges are sent, 0 = Sunday … 6 = Saturday. */
  weekdays: number[];
  /** Local time of day, 24-hour `HH:mm`. */
  time: string;
  /** The most people one nudge suggests. */
  maxPeople: number;
}

export interface UserSettings {
  nudges: NudgeSettings;
}

export const DEFAULT_SETTINGS: UserSettings = {
  nudges: { weekdays: [0, 3], time: '18:00', maxPeople: 2 },
};
