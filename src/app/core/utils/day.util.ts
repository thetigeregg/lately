import { signal } from '@angular/core';

/**
 * Days are plain `YYYY-MM-DD` text in the phone's time zone: "Sam called on
 * March 3" stays March 3 wherever it's read.
 */
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function toDay(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Local 24-hour `HH:mm`. */
export function toTime(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Whether it's too late for something at a local day and time. */
export function hasPassed({ day, time }: { day: string; time: string }): boolean {
  const now = new Date();
  return `${day} ${time}` <= `${toDay(now)} ${toTime(now)}`;
}

/** Changes when the day does, so that whatever showed the old one updates. */
const shownDay = signal(toDay(new Date()));

const minuteOf = (at: number): number => Math.floor(at / 60_000);
const shownMinute = signal(minuteOf(Date.now()));

/** Pages and computed values that call this update every minute. */
export function currentMinute(): Date {
  shownMinute();
  return new Date();
}

/** Pages and computed values that call this update when a new day starts. */
export function today(): string {
  shownDay();
  return toDay(new Date());
}

/** The app can stay open overnight: notices the time on return or while open (main.ts). */
export function watchTheClock(document: Document): void {
  const check = (): void => {
    shownDay.set(toDay(new Date()));
    shownMinute.set(minuteOf(Date.now()));
  };
  document.addEventListener('visibilitychange', check);
  setInterval(check, 10_000);
}

/** "March 3, 1990", or "March 3" for `--MM-DD` (no year). */
export function formatDay(day: string): string {
  const match = /^(\d{4}|-)-(\d{2})-(\d{2})$/.exec(day);
  if (!match) {
    return day;
  }
  const text = `${MONTHS[Number(match[2]) - 1]} ${String(Number(match[3]))}`;
  return match[1] === '-' ? text : `${text}, ${match[1]}`;
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** "today", "3 weeks ago", "in 5 days". */
export function relativeDay(day: string, from = today()): string {
  const days = daysBetween(from, day);
  if (days === 0) {
    return 'today';
  }
  if (Math.abs(days) === 1) {
    return days < 0 ? 'yesterday' : 'tomorrow';
  }
  const span = describeSpan(Math.abs(days));
  return days < 0 ? `${span} ago` : `in ${span}`;
}

function describeSpan(days: number): string {
  if (days < 14) {
    return `${String(days)} days`;
  }
  if (days < 60) {
    return `${String(Math.floor(days / 7))} weeks`;
  }
  if (days < 730) {
    return `${String(Math.round(days / 30.44))} months`;
  }
  return `${String(Math.round(days / 365.25))} years`;
}
