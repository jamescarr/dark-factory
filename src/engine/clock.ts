/**
 * The clock. A tick is one game minute. Days and 30-day months exist for accounting only: nothing
 * stops or changes at a period end unless a system reads these and decides to.
 */

export const CLOCK = { minutesPerDay: 1440, daysPerMonth: 30 } as const;

/** Whole days elapsed at minute `t`. */
export function dayOf(t: number): number {
  return Math.floor(t / CLOCK.minutesPerDay);
}

/** Minutes into the current day. */
export function minuteOfDay(t: number): number {
  return t % CLOCK.minutesPerDay;
}

/** Whole 30-day months elapsed at minute `t`. */
export function monthOf(t: number): number {
  return Math.floor(dayOf(t) / CLOCK.daysPerMonth);
}

/** Minute `t` as the day and minute of the day it falls on, as a summary line says it. */
export function stamp(t: number): string {
  return `day ${dayOf(t)} minute ${minuteOfDay(t)}`;
}

/** One count for every month begun, oldest first; `none` before the first minute has run. */
export function byMonth(t: number, months: readonly number[]): string {
  if (t === 0) return 'none';
  return Array.from({ length: monthOf(t - 1) + 1 }, (_, month) => months[month] ?? 0).join(', ');
}
