import { cityOf, searchTimeZones, timeThere } from './time-zone.util';

describe('time-zone.util', () => {
  /** 12:00 here, whatever zone the tests run in, on a day without clock changes. */
  const noon = new Date(2026, 0, 15, 12, 0);
  /** A fixed-offset zone some hours ahead of here; `Etc/GMT-3` is UTC+3. */
  const ahead = (hours: number): string => {
    const offset = hours - noon.getTimezoneOffset() / 60;
    return `Etc/GMT${offset > 0 ? '-' : '+'}${String(Math.abs(offset))}`;
  };

  it('finds zones by city, old or new name, region, and zone name', () => {
    const cities = (query: string): string[] => searchTimeZones(query).map(({ city }) => city);
    expect(cities('lisb')).toEqual(['Lisbon']);
    expect(cities('sao p')).toEqual(['Sao Paulo']);
    expect(cities('kolkata')).toContain('Kolkata');
    expect(cities('pacific time')).toContain('Los Angeles');
    expect(cities('nowhere at all')).toEqual([]);
    expect(cityOf('America/New_York')).toBe('New York');
  });

  it('tells the time and difference, and the day when it is another', () => {
    expect(timeThere(ahead(1), noon)?.difference).toBe('1 hour ahead of you');
    const earlier = timeThere(ahead(-2), noon);
    expect(earlier?.time).toMatch(/^10[:.]00(\sam)?$/i);
    expect(earlier?.difference).toBe('2 hours behind you');
    const evening = new Date(2026, 0, 15, 23, 30);
    expect(timeThere(ahead(1), evening)?.time).toMatch(/30(\sam)? tomorrow$/i);
    const night = new Date(2026, 0, 15, 0, 30);
    expect(timeThere(ahead(-1), night)?.time).toMatch(/30(\spm)? yesterday$/i);
  });

  it('says nothing for the same time, no zone, or one it does not know', () => {
    expect(timeThere(ahead(0), noon)).toBeNull();
    expect(timeThere(null, noon)).toBeNull();
    expect(timeThere('Mars/Olympus', noon)).toBeNull();
  });
});
