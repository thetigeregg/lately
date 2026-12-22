import { daysBetween, formatDay, relativeDay, toDay } from './day.util';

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
    ['2024-06-15', '2 years ago'],
    ['2027-06-20', 'in 5 days'],
  ])('%s is %s', (day, text) => {
    expect(relativeDay(day, '2027-06-15')).toBe(text);
  });
});
