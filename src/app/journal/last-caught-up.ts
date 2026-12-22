import type { Interaction } from '../core/models/journal';
import type { Person } from '../core/models/person';
import { relativeDay } from '../core/utils/day.util';

export interface LastCaughtUp {
  day: string;
  /** From my rough answer when adding them, not a logged contact. */
  estimated: boolean;
}

/** The later of the last logged catch-up and the estimate given for the person. */
export function lastCaughtUp(
  person: Pick<Person, 'estimatedCatchUp'>,
  logged: Interaction | undefined
): LastCaughtUp | null {
  const estimate = person.estimatedCatchUp;
  if (estimate && (!logged || estimate > logged.day)) {
    return { day: estimate, estimated: true };
  }
  return logged ? { day: logged.day, estimated: false } : null;
}

/** `who` names one member when a group is waiting for them. */
export function describeLastCaughtUp(last: LastCaughtUp | null, day?: string, who = ''): string {
  const withWho = who ? `with ${who} ` : '';
  return last
    ? `Last caught up ${withWho}${last.estimated ? 'about ' : ''}${relativeDay(last.day, day)}`
    : `No catch-ups ${withWho}logged yet`;
}
