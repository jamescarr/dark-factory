/**
 * The words of the Market tab: the segments a sensor on the market has found, awareness with the
 * way it is going over the span it names, and what a launch would tell the world. Pure: readings in, strings out. It names
 * no part kind and reads no hidden number: segments and awareness come from the readings a placed
 * sensor reports, the direction is a word with its span, and what is new since the last launch is a count of the
 * features the player shipped.
 */
import type { LaunchReading, Reading, TrendReading } from '../engine/readings';
import { ago, sentence, text } from './format';

/** The reading that says how many subscribers each segment has: a line of `name count`, once a sensor reports the market. */
const SEGMENTS = 'subscribers by segment';

export interface FoundSegment {
  readonly name: string;
  readonly subscribers: number;
}

/** The segments a sensor on the market has found: the ones that have people in them, in the order the sensor lists them. Empty while it reports none. */
export function foundSegments(seen: readonly Reading[]): FoundSegment[] {
  const line = seen.find(r => r.key === SEGMENTS)?.value;
  if (typeof line !== 'string') return [];
  const out: FoundSegment[] = [];
  for (const part of line.split(', ')) {
    const match = /^(.+) (\d+)$/.exec(part);
    if (match && Number(match[2]) > 0) out.push({ name: match[1]!, subscribers: Number(match[2]) });
  }
  return out;
}

/** One segment as a line: `Hobbyists: 12 subscribers`. */
export function describeSegment(segment: FoundSegment): string {
  return `${sentence(segment.name)}: ${text(segment.subscribers)} ${segment.subscribers === 1 ? 'subscriber' : 'subscribers'}`;
}

/** What the segments list says when it is empty: no sensor on the market, or no segment found yet. */
export function noSegments(seen: readonly Reading[]): string {
  return seen.some(r => r.key === SEGMENTS) ? 'No segment has people in it yet.' : 'No sensor reports the market.';
}

export interface AwarenessNote {
  /** `1,200 aware, falling over 7 days`, or empty while no sensor reports it. */
  readonly line: string;
  /** How old the number is, for a screen reader and the title; empty with no number. */
  readonly age: string;
}

/** The people aware of the product, with the way it is going over the span named beside the word, and how old the number is. */
export function describeAwareness(seen: readonly Reading[], trend: TrendReading | null): AwarenessNote {
  const aware = seen.find(r => r.key === 'aware');
  if (!aware || typeof aware.value !== 'number') return { line: '', age: '' };
  const head = `${text(aware.value)} aware`;
  return { line: trend === null ? head : `${head}, ${trend.way} over ${text(trend.days)} days`, age: aware.age === undefined ? '' : ago(aware.age) };
}

/** How much is new since the last launch, in a sentence. */
export function describeNew(launch: LaunchReading): string {
  if (launch.features === 0) return 'Nothing has shipped yet.';
  if (launch.fresh === 0) return launch.launches === 0 ? 'Nothing is new.' : 'Nothing new since the last launch.';
  const count = `${text(launch.fresh)} ${launch.fresh === 1 ? 'feature' : 'features'}`;
  return launch.launches === 0 ? `${count} shipped, none launched.` : `${count} new since the last launch.`;
}

/** The label the Launch button carries: the verb, what is new and how long it takes. */
export function describeLaunch(launch: LaunchReading): string {
  return `Launch: ${describeNew(launch).replace(/\.$/, '').toLowerCase()}, ${text(launch.minutes)} min`;
}

/** What is said while a launch is under way, or empty. */
export function underWay(launch: LaunchReading): string {
  return launch.until === null ? '' : `A launch is under way until day ${text(launch.until)}.`;
}
