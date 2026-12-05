/** How a reading's value is written on screen. */

const NUMBER = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

export function text(value: number | string): string {
  return typeof value === 'number' ? NUMBER.format(value) : value;
}
