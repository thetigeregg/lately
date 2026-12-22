import { computed } from '@angular/core';
import { vi } from 'vitest';
import { daysBetween, formatDay, relativeDay, toDay, today, watchForNewDay } from './day.util';

describe('day.util', () => {
  it("uses the phone's own calendar day", () => {
    expect(toDay(new Date(2027, 0, 5, 23, 59))).toBe('2027-01-05');
  });

  it.each([
    ['1990-03-03', 'March 3, 1990'],
    ['--02-29', 'February 29'],
    ['unexpected', 'unexpected'],
  ])('%s reads as %s', (day, text) => {
    expect(formatDay(day)).toBe(text);
  });

  it('updates what was shown once a new day starts', () => {
    vi.useFakeTimers({ now: new Date(2027, 5, 15, 23, 59, 30) });
    watchForNewDay(document);
    document.dispatchEvent(new Event('visibilitychange'));
    const shown = computed(() => `${today()}, ${relativeDay('2027-06-15')}`);
    expect(shown()).toBe('2027-06-15, today');
    vi.advanceTimersByTime(60_000);
    expect(shown()).toBe('2027-06-16, yesterday');
    vi.useRealTimers();
  });

  it('counts days across a clock change and a leap day', () => {
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2);
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
  });

  it.each([
    ['2027-06-15', 'today'],
    ['2027-06-14', 'yesterday'],
    ['2027-06-16', 'tomorrow'],
    ['2027-06-05', '10 days ago'],
    ['2027-06-01', '2 weeks ago'],
    ['2027-03-01', '3 months ago'],
    ['2027-04-16', '2 months ago'],
    ['2027-03-16', '3 months ago'],
    ['2026-06-15', '12 months ago'],
    ['2025-06-15', '2 years ago'],
    ['2024-06-15', '3 years ago'],
    ['2027-06-20', 'in 5 days'],
  ])('%s is %s', (day, text) => {
    expect(relativeDay(day, '2027-06-15')).toBe(text);
  });
});
