/**
 * Costs that arrive with scale. One table of thresholds: each row starts at an amount of what its
 * `measure` counts and bills `perMonth` dollars a month on its `account`. For each account and
 * measure the row in force is the one with the highest threshold reached, so a cost steps up as the
 * measure crosses each threshold and falls back if it drops below it. Below a measure's first
 * threshold it is free. Four measures:
 *   users         the subscribers of every segment together, as the `subscribers` events announce them
 *   ci minutes    minutes of work started on parts that bill the `ci` account, over the last 30 days
 *   environments  placed gates that take a release: copies of production to test it in, now
 *   sensor bill   dollars the placed sensors billed, over the last 30 days
 * Infrastructure is the `cloud` account and steps up with users; support, compliance and marketing
 * start at a set count. The free tiers for CI minutes, environments and sensor bills have a cliff:
 * one step more of use and the bill steps up. Each day the system bills one thirtieth of each
 * line's rate through `cost`, so the ledger bills it as it bills any other cost. A 30-day measure
 * counts the 30 whole days before today, so the day's bill does not depend on the order systems run in.
 *
 * Placeholder numbers until the balance bullet. Money is in dollars.
 */
import { CLOCK, dayOf, minuteOfDay } from '../clock';
import { cost } from '../money';
import type { System } from '../system';
import type { World } from '../world';

export const MEASURES = ['users', 'ci minutes', 'environments', 'sensor bill'] as const;
export type Measure = (typeof MEASURES)[number];

export interface ScaleRow {
  readonly account: string;
  readonly measure: Measure;
  /** The amount of `measure` from which this row's rate is in force. */
  readonly from: number;
  /** Dollars a month on `account` while this row is the one in force. */
  readonly perMonth: number;
}

export const SCALE: readonly ScaleRow[] = [
  { account: 'cloud', measure: 'users', from: 100, perMonth: 200 },
  { account: 'cloud', measure: 'users', from: 500, perMonth: 600 },
  { account: 'cloud', measure: 'users', from: 2000, perMonth: 1700 },
  { account: 'cloud', measure: 'users', from: 10000, perMonth: 7500 },
  { account: 'support', measure: 'users', from: 250, perMonth: 1500 },
  { account: 'marketing', measure: 'users', from: 500, perMonth: 1000 },
  { account: 'compliance', measure: 'users', from: 1000, perMonth: 2500 },
  { account: 'ci', measure: 'ci minutes', from: 2000, perMonth: 300 },
  { account: 'ci', measure: 'ci minutes', from: 10000, perMonth: 1200 },
  { account: 'cloud', measure: 'environments', from: 2, perMonth: 300 },
  { account: 'cloud', measure: 'sensor bill', from: 300, perMonth: 250 },
];

/** Days a measure that adds up over time looks back. */
const WINDOW = CLOCK.daysPerMonth;

/** What the system keeps: the users each segment announced, and for each measure that adds up over time, the amount each day. */
interface Usage {
  readonly counts: Map<string, number>;
  readonly daily: Record<'ci minutes' | 'sensor bill', Map<number, number>>;
}

/** Throws when a row cannot be played. */
export function checkScale(row: ScaleRow): void {
  const bad = (why: string): never => {
    throw new Error(`scale ${row.account} ${row.measure} at ${row.from}: ${why}`);
  };
  if (!row.account) throw new Error(`scale row at ${row.from}: account is named`);
  if (!MEASURES.includes(row.measure)) bad('measure is one the system counts');
  if (!Number.isFinite(row.from) || row.from < 0) bad('from is at least 0');
  if (row.measure !== 'sensor bill' && !Number.isInteger(row.from)) bad('from is a whole number');
  if (!(row.perMonth > 0) || !Number.isFinite(row.perMonth)) bad('perMonth is above 0');
}

/** The rate in force for one account and measure at `amount`: the row with the highest threshold reached, or 0. */
function inForce(rows: readonly ScaleRow[], account: string, measure: Measure, amount: number): number {
  let rate = 0;
  let from = -1;
  for (const row of rows) {
    if (row.account === account && row.measure === measure && row.from <= amount && row.from > from) {
      rate = row.perMonth;
      from = row.from;
    }
  }
  return rate;
}

/** Environments now: the gates placed that take a release, each a copy of production to test it in. */
function environments(world: World): number {
  let n = 0;
  for (const { row } of world.stations.values()) {
    if (row.role === 'gate' && row.ports.some(port => port.dir === 'in' && port.carries === 'release')) n += 1;
  }
  return n;
}

/** Added up over the 30 whole days before today. */
function lately(days: ReadonlyMap<number, number>, today: number): number {
  let sum = 0;
  for (let day = today - WINDOW; day < today; day++) sum += days.get(day) ?? 0;
  return sum;
}

function amountOf(world: World, usage: Usage, measure: Measure): number {
  switch (measure) {
    case 'users':
      return [...usage.counts.values()].reduce((sum, n) => sum + n, 0);
    case 'environments':
      return environments(world);
    case 'ci minutes':
    case 'sensor bill':
      return lately(usage.daily[measure], dayOf(world.t));
  }
}

function add(days: Map<number, number>, day: number, amount: number): void {
  days.set(day, (days.get(day) ?? 0) + amount);
  for (const old of days.keys()) if (old < day - WINDOW) days.delete(old);
}

export function scaleOf(rows: readonly ScaleRow[] = SCALE): System<Usage> {
  rows.forEach(checkScale);
  const lines = [...new Map(rows.map(row => [`${row.account}\n${row.measure}`, { account: row.account, measure: row.measure }])).values()];
  for (const { account, measure } of lines) {
    const thresholds = rows.filter(row => row.account === account && row.measure === measure).map(row => row.from);
    const dup = thresholds.find((from, i) => thresholds.indexOf(from) !== i);
    if (dup !== undefined) throw new Error(`scale ${account} ${measure}: two rows start at ${dup}`);
  }
  return {
    name: 'scale',
    tuning: Object.fromEntries(rows.flatMap((row, i) => [
      [`${i}.${row.account}.${row.measure}.from`, row.from],
      [`${i}.${row.account}.${row.measure}.perMonth`, row.perMonth],
    ])),
    init: () => ({ counts: new Map(), daily: { 'ci minutes': new Map(), 'sensor bill': new Map() } }),
    on(world, usage, event) {
      switch (event.kind) {
        case 'subscribers':
          usage.counts.set(event.data.segment as string, event.data.count as number);
          break;
        case 'item': {
          if (event.data.op !== 'started') break;
          const station = world.stations.get(event.data.part as number);
          if (station?.row.account !== 'ci') break;
          const entry = station.work.find(w => w.item === event.data.id);
          if (entry) add(usage.daily['ci minutes'], dayOf(event.t), entry.until - entry.start);
          break;
        }
        case 'cost':
          if (event.data.source === 'sensors') add(usage.daily['sensor bill'], dayOf(event.t), event.data.amount as number);
          break;
      }
    },
    tick(world, usage) {
      if (minuteOfDay(world.t) !== 0) return;
      for (const { account, measure } of lines) {
        if (world.ended !== null) return;
        const rate = inForce(rows, account, measure, amountOf(world, usage, measure));
        if (rate > 0) cost(world, account, rate / CLOCK.daysPerMonth, 'scale');
      }
    },
    readings: (world, usage) => {
      const monthly = lines.reduce((sum, { account, measure }) => sum + inForce(rows, account, measure, amountOf(world, usage, measure)), 0);
      return [{ key: 'scale costs', value: monthly }];
    },
  };
}

export const scale = scaleOf(SCALE);
