import { currentMinute } from './day.util';
import { searchable } from './text.util';

/** A time zone to choose from, named after a city in it. */
export interface TimeZoneOption {
  id: string;
  city: string;
  /** "Europe · Central European Time". */
  detail: string;
}

/** Safari and Node still use some old city names. */
const RENAMED: Record<string, string> = {
  Calcutta: 'Kolkata',
  Katmandu: 'Kathmandu',
  Kiev: 'Kyiv',
  Rangoon: 'Yangon',
  Saigon: 'Ho Chi Minh City',
};

let options: TimeZoneOption[] | undefined;

/** Every time zone the phone knows, by city. */
function timeZones(): TimeZoneOption[] {
  options ??= Intl.supportedValuesOf('timeZone')
    .filter((id) => id.includes('/') && !id.startsWith('Etc/'))
    .map((id) => {
      const [region] = id.split('/');
      return { id, city: cityOf(id), detail: `${region} · ${nameOf(id)}` };
    })
    .sort((a, b) => a.city.localeCompare(b.city));
  return options;
}

/** Those whose city, region, or name ("Pacific Time") contains `query`; cities first. */
export function searchTimeZones(query: string): TimeZoneOption[] {
  const wanted = searchable(query.trim());
  const inCity = (zone: TimeZoneOption): boolean => searchable(zone.city).includes(wanted);
  const found = timeZones().filter(
    (zone) => inCity(zone) || searchable(`${zone.detail} ${zone.id}`).includes(wanted)
  );
  return [...found.filter(inCity), ...found.filter((zone) => !inCity(zone))];
}

/** The part of a place such as "Alfama, Lisbon" that is a city in the list, or ''. */
export function cityIn(place: string): string {
  const cities = new Set(timeZones().map(({ city }) => searchable(city)));
  const parts = place.split(',').map((part) => part.trim());
  return parts.find((part) => cities.has(searchable(part))) ?? '';
}

/** "Lisbon" for `Europe/Lisbon`. */
export function cityOf(timeZone: string): string {
  const city = timeZone.split('/').at(-1) ?? '';
  return RENAMED[city] ?? city.replaceAll('_', ' ');
}

function nameOf(timeZone: string): string {
  return (
    new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longGeneric' })
      .formatToParts()
      .find(({ type }) => type === 'timeZoneName')?.value ?? ''
  );
}

interface Clocks {
  shown: Intl.DateTimeFormat;
  exact: Intl.DateTimeFormat;
}

/** Slow to create, and the list needs hundreds. */
const clocks = new Map<string, Clocks>();

function clocksFor(timeZone: string): Clocks {
  let found = clocks.get(timeZone);
  if (!found) {
    found = {
      shown: new Intl.DateTimeFormat(undefined, { timeZone, hour: 'numeric', minute: '2-digit' }),
      exact: new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
      }),
    };
    clocks.set(timeZone, found);
  }
  return found;
}

export interface TimeThere {
  /** "14:32" or "2:32 PM", as the phone shows times, with the day if it's another one. */
  time: string;
  /** "3 hours ahead of you". */
  difference: string;
}

/**
 * What time it is there now, or null if it's the same as here or the phone
 * doesn't know the zone. Updates every minute in pages and computed values.
 */
export function timeThere(timeZone: string | null, at = currentMinute()): TimeThere | null {
  const ahead = timeZone ? minutesAhead(timeZone, at) : null;
  if (!timeZone || !ahead) {
    return null;
  }
  const clock = clocksFor(timeZone).shown.format(at);
  const here = at.getHours() * 60 + at.getMinutes() + ahead;
  const day = here < 0 ? ' yesterday' : here >= 24 * 60 ? ' tomorrow' : '';
  return {
    time: `${clock}${day}`,
    difference: `${describeMinutes(Math.abs(ahead))} ${ahead > 0 ? 'ahead of' : 'behind'} you`,
  };
}

/** How far its clocks are ahead of the phone's, or null for an unknown zone. */
function minutesAhead(timeZone: string, at: Date): number | null {
  try {
    const parts = clocksFor(timeZone).exact.formatToParts(at);
    const part = (type: string): number =>
      Number(parts.find((other) => other.type === type)?.value);
    const there = Date.UTC(
      part('year'),
      part('month') - 1,
      part('day'),
      part('hour'),
      part('minute')
    );
    const here = Date.UTC(
      at.getFullYear(),
      at.getMonth(),
      at.getDate(),
      at.getHours(),
      at.getMinutes()
    );
    return (there - here) / 60_000;
  } catch {
    return null;
  }
}

function describeMinutes(minutes: number): string {
  if (minutes < 60) {
    return `${String(minutes)} minutes`;
  }
  // Some places are half or a quarter of an hour off.
  const quarters = ['', '¼', '½', '¾'][Math.round((minutes % 60) / 15)] ?? '';
  const hours = `${String(Math.floor(minutes / 60))}${quarters}`;
  return hours === '1' ? '1 hour' : `${hours} hours`;
}
