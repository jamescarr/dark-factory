/**
 * What a sensor shows, on screen. A placed sensor is an instrument in the Readings tab: its icon,
 * its readings with how old each is, its spread and its bill, all from its row and from what it says
 * itself, never the truth. The palette says in one line what a sensor reveals, and the inspector says
 * what each signal output carries. Pure: rows and readings in, strings out. It names no part kind; a
 * sensor is any row with a `reports` list.
 */
import type { PartRow } from '../engine/part';
import type { InstrumentReading, Reading } from '../engine/readings';
import { signalReading, type Group } from '../engine/sight';
import { dollars, span } from './format';
import { iconFor, type Icon } from './icons';
import { stripReadings } from './money';
import { isStock, stockGauges, type StockGauge } from './stocks';
import { partName } from './wiring';

/** What a group lets the player see, as a noun phrase. Typed by group, so a new group cannot ship without its words. */
const REVEALS: Readonly<Record<Group, string>> = {
  health: 'incidents, outage minutes, failed deploys and reputation',
  delivery: 'deploys, lead times, change failure rate, time to restore, merged and caught changes',
  market: 'users, signups, subscribers, churn, revenue and features',
  spend: 'cost, burn, runway, credits and tanks',
  suite: 'what each kind of gate really catches',
  models: 'what each model tier measures on a fixed set of tickets',
};

/** A row that can report: a sensor. */
export interface Reporter {
  readonly kind: string;
  readonly reports: readonly Group[];
}

/** The one line the palette shows under a sensor, or empty when the row reports nothing. */
export function reveals(row: Pick<Reporter, 'reports'>): string {
  if (row.reports.length === 0) return '';
  return `Shows ${row.reports.map(group => REVEALS[group]).join('; ')}.`;
}

/** A sensor's spread: the share its readings may stray by, as its row says. Empty when the sensor is exact. */
export function spread(noise: number): string {
  return noise > 0 ? `\u00b1 ${Math.round(noise * 100)}%` : '';
}

/** What a sensor bills: its monthly figure, and its figure for each 1,000 users when it has one. */
export function bill(monthly: number, perUser: number): string {
  return perUser > 0 ? `${dollars(monthly)} a month + ${dollars(perUser)} per 1,000 users` : `${dollars(monthly)} a month`;
}

/** One placed sensor, drawn as an instrument in the Readings tab. */
export interface Instrument {
  /** Stays the same while the sensor does, so the page can keep its element and drop it in the frame the sensor goes. */
  readonly key: string;
  /** What the part is called on screen. */
  readonly name: string;
  readonly icon: Icon;
  /** The groups it reports, as a line. */
  readonly reports: string;
  /** How late it reads, `5 min late`. */
  readonly late: string;
  /** Its spread, or empty when it is exact. */
  readonly spread: string;
  readonly bill: string;
  /** The stocks it reports, each as a gauge; a stock it has no number for yet has none. */
  readonly stocks: readonly StockGauge[];
  /** Its other readings with units and ages, in the order the engine gives them. */
  readonly readings: readonly Reading[];
}

/** One instrument per placed sensor, in the order they were placed. Each shows the readings that sensor says, with how old each is. */
export function instruments(list: readonly InstrumentReading[], rowOf: (kind: string) => (Pick<PartRow, 'icon' | 'role'>) | undefined): Instrument[] {
  const out: Instrument[] = [];
  for (const it of list) {
    const row = rowOf(it.kind);
    if (!row) continue;
    out.push({
      key: String(it.part),
      name: partName(it.kind, it.part),
      icon: iconFor(row),
      reports: it.groups.join(', '),
      late: `${span(it.lag)} late`,
      spread: spread(it.noise),
      bill: bill(it.monthly, it.perUser),
      stocks: stockGauges(it.readings),
      readings: stripReadings(it.readings).filter(r => !isStock(r.key)),
    });
  }
  return out;
}

/**
 * What a signal output of a part carries, in one line, or empty for a port that carries no number a
 * sensor reads. A port named for a reading its sensor reports carries what the sensor says of it,
 * late and rough as the row says; an alert carries the count of incidents found and still open.
 */
export function carried(row: Pick<PartRow, 'kind' | 'reports' | 'lag' | 'noise' | 'alerts'>, port: string): string {
  if (signalReading(row, port) !== null) {
    const rough = spread(row.noise);
    return `Carries ${port} as this ${row.kind} reads it: ${span(row.lag)} late${rough ? `, ${rough}` : ''}.`;
  }
  return row.alerts ? 'Carries the number of incidents found and still open.' : '';
}
