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
