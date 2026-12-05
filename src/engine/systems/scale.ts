/**
 * Costs that arrive with scale. One table of thresholds: each row starts at a user count and bills
 * `perMonth` dollars a month on its `account`. For each account the row in force is the one with the
 * highest threshold the company has reached, so a cost steps up as users cross each threshold and
 * falls back if they drop below it. Infrastructure is the `cloud` account and steps up with users;
 * support, compliance and marketing start at a set count. Each day the system bills one thirtieth of
 * each account's rate through `cost`, so the ledger bills it as it bills any other cost. Users are
 * the subscribers of every segment together, as the `subscribers` events announce them.
 *
 * Placeholder numbers until the balance bullet. Money is in dollars.
 */
import { CLOCK, minuteOfDay } from '../clock';
import { cost } from '../money';
import type { System } from '../system';

export interface ScaleRow {
  readonly account: string;
  /** Users from which this row's rate is in force. */
  readonly users: number;
  /** Dollars a month on `account` while this row is the one in force. */
  readonly perMonth: number;
}

export const SCALE: readonly ScaleRow[] = [
  { account: 'cloud', users: 100, perMonth: 200 },
  { account: 'cloud', users: 500, perMonth: 600 },
  { account: 'cloud', users: 2000, perMonth: 1700 },
  { account: 'cloud', users: 10000, perMonth: 7500 },
  { account: 'support', users: 250, perMonth: 1500 },
  { account: 'marketing', users: 500, perMonth: 1000 },
  { account: 'compliance', users: 1000, perMonth: 2500 },
];

/** Throws when a row cannot be played. */
export function checkScale(row: ScaleRow): void {
  const bad = (why: string): never => {
    throw new Error(`scale ${row.account} at ${row.users}: ${why}`);
  };
  if (!row.account) throw new Error(`scale row at ${row.users}: account is named`);
  if (!Number.isInteger(row.users) || row.users < 0) bad('users is a whole number of at least 0');
  if (!(row.perMonth > 0) || !Number.isFinite(row.perMonth)) bad('perMonth is above 0');
}

/** The rate in force on `account` at `users`: the row with the highest threshold reached, or 0. */
function inForce(rows: readonly ScaleRow[], account: string, users: number): number {
  let rate = 0;
  let from = -1;
  for (const row of rows) {
    if (row.account === account && row.users <= users && row.users > from) {
      rate = row.perMonth;
      from = row.users;
    }
  }
  return rate;
}

export function scaleOf(rows: readonly ScaleRow[] = SCALE): System<Map<string, number>> {
  rows.forEach(checkScale);
  const accounts = [...new Set(rows.map(row => row.account))];
  for (const account of accounts) {
    const thresholds = rows.filter(row => row.account === account).map(row => row.users);
    const dup = thresholds.find((users, i) => thresholds.indexOf(users) !== i);
    if (dup !== undefined) throw new Error(`scale ${account}: two rows start at ${dup}`);
  }
  return {
    name: 'scale',
    tuning: Object.fromEntries(rows.flatMap((row, i) => [
      [`${i}.${row.account}.users`, row.users],
      [`${i}.${row.account}.perMonth`, row.perMonth],
    ])),
    init: () => new Map(),
    on(_world, counts, event) {
      switch (event.kind) {
        case 'subscribers':
          counts.set(event.data.segment as string, event.data.count as number);
          break;
      }
    },
    tick(world, counts) {
      if (minuteOfDay(world.t) !== 0) return;
      const users = [...counts.values()].reduce((sum, n) => sum + n, 0);
      for (const account of accounts) {
        if (world.ended !== null) return;
        const rate = inForce(rows, account, users);
        if (rate > 0) cost(world, account, rate / CLOCK.daysPerMonth, 'scale');
      }
    },
    readings: (_world, counts) => {
      const users = [...counts.values()].reduce((sum, n) => sum + n, 0);
      const monthly = accounts.reduce((sum, account) => sum + inForce(rows, account, users), 0);
      return [{ key: 'scale costs', value: monthly }];
    },
  };
}

export const scale = scaleOf(SCALE);
