/** How a reading's value is written on screen. */

const NUMBER = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const DOLLARS = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

export function text(value: number | string): string {
  return typeof value === 'number' ? NUMBER.format(value) : value;
}

/** Whole dollars with a sign when below zero: `$4,000`, `-$4,000`. */
export function dollars(value: number): string {
  return DOLLARS.format(value);
}

/** A number of tokens with its unit: `1 token`, `4,200 tokens`. */
export function tokens(value: number): string {
  return `${text(value)} ${value === 1 ? 'token' : 'tokens'}`;
}

/** `name` with its first letter in capitals. */
export function sentence(name: string): string {
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
}

/** Minutes into a day as `hh:mm`. */
export function clockTime(value: number | string): string {
  if (typeof value !== 'number') return String(value);
  const hours = Math.floor(value / 60);
  return `${String(hours).padStart(2, '0')}:${String(value - hours * 60).padStart(2, '0')}`;
}

/** A span of game minutes in its largest whole unit: `5 min`, `4 h`, `1 d`. */
export function span(value: number): string {
  if (value < 60) return `${Math.floor(value)} min`;
  if (value < 1440) return `${Math.floor(value / 60)} h`;
  return `${Math.floor(value / 1440)} d`;
}

/**
 * How long something has lasted, in game minutes: in minutes under an hour, and from an hour up in its two largest whole units,
 * the second left out when it is zero: `45 min`, `3 h 20 min`, `3 h`, `10 d 15 h`, `2 d`.
 */
export function elapsed(value: number): string {
  const minutes = Math.floor(value);
  if (minutes < 60) return `${minutes} min`;
  const [big, bigUnit, small, smallUnit] = minutes < 1440 ? [Math.floor(minutes / 60), 'h', minutes % 60, 'min'] : [Math.floor(minutes / 1440), 'd', Math.floor((minutes % 1440) / 60), 'h'];
  return small === 0 ? `${text(big)} ${bigUnit}` : `${text(big)} ${bigUnit} ${small} ${smallUnit}`;
}

/** How old a sensor's number is: `as of now`, `as of 2 h ago`. */
export function ago(age: number): string {
  return age < 1 ? 'as of now' : `as of ${span(age)} ago`;
}
