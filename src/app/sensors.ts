/**
 * What a sensor shows, on screen. A placed sensor reports its groups of readings; the strip shows
 * each group under the name of the sensor that reports it, and the palette says in one line what a
 * sensor reveals. Pure: rows and readings in, groups and strings out. It names no part kind; a sensor
 * is any row with a `reports` list.
 */
import type { Reading } from '../engine/readings';
import { sightOf, type Group } from '../engine/sight';

/** What a group lets the player see, as a noun phrase. Typed by group, so a new group cannot ship without its words. */
const REVEALS: Readonly<Record<Group, string>> = {
  health: 'incidents, outage minutes, failed deploys and reputation',
  delivery: 'deploys, lead times, change failure rate, time to restore, merged and caught changes',
  market: 'users, signups, subscribers, churn, revenue and features',
  spend: 'cost, burn, runway, credits and tanks',
  suite: 'what each kind of gate really catches',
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

/** One group of readings, shown under the sensor that reports it. */
export interface SensorGroup {
  /** Stays the same while the sensor and the group do, so the page can keep its element. */
  readonly key: string;
  readonly sensor: string;
  readonly group: Group;
  readonly readings: readonly Reading[];
}

/**
 * A block per group a placed sensor reports, in the order the sensors were placed. A group two
 * sensors report is shown once, under the first. Each block holds the readings of its group, in the
 * order given; a reading of no group is in none.
 */
export function sensorGroups(placed: Iterable<Reporter>, strip: readonly Reading[]): SensorGroup[] {
  const out: SensorGroup[] = [];
  const claimed = new Set<Group>();
  for (const row of placed) {
    for (const group of row.reports) {
      if (claimed.has(group)) continue;
      claimed.add(group);
      out.push({ key: `${row.kind}/${group}`, sensor: row.kind, group, readings: strip.filter(r => sightOf(r.key) === group) });
    }
  }
  return out;
}
