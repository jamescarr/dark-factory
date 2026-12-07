/**
 * The stocks as gauges. Codebase size, debt and knowledge freshness are numbers a sensor reports; the
 * Readings tab draws each as a bar of how far it has come toward a placeholder `full`, with the number
 * and its age beside it, only while the instrument that says it has a reading. Pure: readings in,
 * gauges out. It names readings, never a part kind.
 */
import type { ContextReading, Reading } from '../engine/readings';
import { written } from './money';

/** The stocks that read as gauges, in the order shown, and the value a full bar stands for. Placeholders until the balance bullet. */
export const STOCKS: readonly { readonly key: string; readonly full: number }[] = [
  { key: 'codebase size', full: 1000 },
  { key: 'debt', full: 200 },
  { key: 'knowledge freshness', full: 1 },
];

/** The bar of a worker's context ends at this many ceilings, so a context past the ceiling still shows. A placeholder until the balance bullet. */
export const CONTEXT = { span: 1.5 } as const;

/** How far along its bar a context is, from 0 to 1. */
export function contextShare(reading: ContextReading): number {
  return Math.min(1, Math.max(0, reading.context / (reading.ceiling * CONTEXT.span)));
}

/** True when the context carries more than its model's ceiling. */
export function contextPast(reading: ContextReading): boolean {
  return reading.context > reading.ceiling;
}

/** One stock as a gauge: how full the bar is from 0 to 1, the number written with its unit, and how old it is. */
export interface StockGauge {
  readonly key: string;
  readonly fill: number;
  readonly shown: string;
  readonly age: number | undefined;
}

/** True for a reading that is drawn as a gauge and so is left out of the instrument's list of numbers. */
export function isStock(key: string): boolean {
  return STOCKS.some(stock => stock.key === key);
}

/** The gauge of each stock `list` has a number for, in the order of `STOCKS`; a stock with no number has none. */
export function stockGauges(list: readonly Reading[]): StockGauge[] {
  const out: StockGauge[] = [];
  for (const { key, full } of STOCKS) {
    const reading = list.find(r => r.key === key);
    if (!reading || typeof reading.value !== 'number') continue;
    out.push({ key, fill: Math.min(1, Math.max(0, reading.value / full)), shown: written(reading), age: reading.age });
  }
  return out;
}
