/**
 * Who may see a number. Every reading the engine returns belongs to one entry of `SIGHT`:
 *
 * - `always`: the clock, the balance, the player's own hours and acts, what waits for the player,
 *   and the price the player set. They need no sensor.
 * - a group: visible only while a placed sensor reports that group, late by the sensor's `lag` and
 *   rough by its `noise` (see `seenReadings`). A sensor is a part row with a `reports` list of groups.
 * - `never`: hidden truth (what the items really carry, what is planted or latent). No sensor
 *   reports it.
 *
 * A key that is not in the table is `never`, so a reading added later stays hidden until someone
 * decides who sees it; a test fails until they do. One line per reading.
 */
import type { PartRow } from './part';
import type { World } from './world';

/** What a sensor can report. `health` is production's state, `delivery` the flow of work, `market` the users, `spend` the money going out, `suite` what the gates really catch, `models` what each model tier measures on a fixed set. */
export const GROUPS = ['health', 'delivery', 'market', 'spend', 'suite', 'models'] as const;
export type Group = (typeof GROUPS)[number];

export type Sight = Group | 'always' | 'never';

export const SIGHT: Readonly<Record<string, Sight>> = {
  'acts': 'always',
  'acts by name': 'always',
  'acts done': 'always',
  'acts waiting': 'always',
  'active': 'market',
  'advisor tokens': 'spend',
  'alerts sent': 'health',
  'answered by requesters': 'delivery',
  'answered by you': 'delivery',
  'aware': 'market',
  'awareness by month': 'market',
  'backlog': 'always',
  'backlog edits by injection': 'delivery',
  'balance': 'always',
  'bounced while flaky': 'never',
  'budget left': 'health',
  'bugs filed as requests': 'never',
  'bugs filed from support': 'delivery',
  'burn': 'spend',
  'burn by month': 'spend',
  'caught': 'delivery',
  'caught by holdout': 'delivery',
  'change failure rate': 'delivery',
  'change lead time': 'delivery',
  'changes deployed': 'delivery',
  'changes waiting': 'delivery',
  'changes per deploy': 'delivery',
  'checks removed': 'never',
  'children per plan': 'delivery',
  'churned': 'market',
  'ci credits': 'spend',
  'cloud credits': 'spend',
  'closed wrongly': 'never',
  'codebase size': 'delivery',
  'compactions': 'delivery',
  'conflicts': 'delivery',
  'conflicts merged': 'never',
  'cost': 'spend',
  'cost per good merge': 'never',
  'cost per merge': 'spend',
  'coverage': 'delivery',
  'dark days in a row': 'always',
  'day': 'always',
  'debt': 'delivery',
  'defects past a permanent check': 'never',
  'deploy frequency': 'delivery',
  'deploys': 'delivery',
  'deploys during a found incident': 'health',
  'deploys failed': 'health',
  'duplicates': 'never',
  'duplicates closed by agents': 'delivery',
  'ended': 'always',
  'effects in force': 'health',
  'escaped by month': 'never',
  'eval tokens': 'spend',
  'evaluator rounds': 'delivery',
  'false positives': 'never',
  'features': 'market',
  'features past appetite': 'market',
  'features sunset': 'market',
  'features unused': 'market',
  'filed by agents': 'delivery',
  'fired by chaos': 'health',
  'first held': 'delivery',
  'first month in profit': 'spend',
  'first over the level': 'never',
  'follow-ups shipped': 'delivery',
  'funding': 'spend',
  'gate cost': 'spend',
  'gave up': 'spend',
  'good requests bounced': 'never',
  'held for player': 'always',
  'hidden defects, easy tickets': 'never',
  'hidden defects, hard tickets': 'never',
  'hours left': 'always',
  'hours waiting for answers': 'delivery',
  'incidents': 'health',
  'incidents after a swap': 'health',
  'incidents by month': 'health',
  'incidents caused by agents': 'health',
  'incidents closed': 'health',
  'incidents open': 'health',
  'incidents waiting for a hand': 'always',
  'injected requests': 'never',
  'injections caught': 'never',
  'injections landed': 'health',
  'knowledge freshness': 'delivery',
  'latent defects': 'never',
  'launch lift': 'market',
  'launches': 'always',
  'lead time': 'delivery',
  'lead time in work': 'delivery',
  'lead time waiting for player': 'delivery',
  'loud requests': 'never',
  'measured quality, cheap': 'models',
  'measured quality, cheap, newest': 'models',
  'measured quality, mid': 'models',
  'measured quality, mid, newest': 'models',
  'measured quality, top': 'models',
  'measured quality, top, newest': 'models',
  'marketing budget': 'always',
  'marketing missteps': 'never',
  'marketing spend': 'spend',
  'marketing writer': 'always',
  'marked done by agents': 'delivery',
  'merged': 'delivery',
  'milestones': 'always',
  'minute': 'always',
  'minutes held': 'delivery',
  'minutes scaled up': 'health',
  'misrouted': 'never',
  'model credits': 'spend',
  'model events': 'never',
  'modules': 'delivery',
  'month': 'always',
  'most subscribers': 'market',
  'outage minutes': 'health',
  'outage minutes during a launch': 'health',
  'outage minutes from agents': 'health',
  'outage minutes today': 'health',
  'outside costs': 'spend',
  'outside events': 'health',
  'part and item tanks': 'spend',
  'parts unlocked': 'always',
  'peak users': 'market',
  'penalties': 'spend',
  'permanent checks': 'delivery',
  'picked up while waiting': 'delivery',
  'plan errors': 'never',
  'planted defects': 'never',
  'plans': 'delivery',
  'planted defects caught': 'delivery',
  'prepaid tokens': 'spend',
  'price': 'always',
  'pulled by workers': 'delivery',
  'questions asked': 'delivery',
  'real catch rate, evaluator': 'suite',
  'real catch rate, holdout': 'suite',
  'real catch rate, integration suite': 'suite',
  'real catch rate, lint': 'suite',
  'real catch rate, model': 'suite',
  'real catch rate, staging': 'suite',
  'real catch rate, twin': 'suite',
  'real catch rate, unit tests': 'suite',
  'received': 'delivery',
  'removals blocked': 'never',
  'rent': 'spend',
  'reputation': 'health',
  'requests': 'market',
  'requests bounced': 'delivery',
  'response tokens': 'spend',
  'reserve tank': 'spend',
  'revenue': 'market',
  'reworks': 'delivery',
  'rollbacks by signal': 'health',
  'rotted while waiting': 'never',
  'root tank': 'spend',
  'round targets': 'spend',
  'rounds': 'spend',
  'routed': 'delivery',
  'run minutes stalled': 'health',
  'runs': 'delivery',
  'runs on fallback': 'health',
  'runs past the ceiling': 'delivery',
  'runway': 'spend',
  'scale costs': 'spend',
  'sensor cost': 'spend',
  'signed up': 'market',
  'stages by responder': 'health',
  'stale plans': 'delivery',
  'start': 'always',
  'subscribers': 'market',
  'subscribers by month': 'market',
  'subscribers by segment': 'market',
  'support answered by desk': 'delivery',
  'support answered by you': 'delivery',
  'support misfiled': 'never',
  'support requests': 'delivery',
  'support tokens': 'spend',
  'support waiting': 'always',
  'tank spend': 'spend',
  'third attempts': 'delivery',
  'tickets waiting in the backlog': 'always',
  'tiers': 'delivery',
  'time to restore': 'delivery',
  'tokens burned by false positives': 'never',
  'tokens per run by month': 'spend',
  'unanswered': 'delivery',
  'upkeep': 'spend',
  'users': 'market',
  'value lost to competitors': 'never',
  'value lost waiting': 'never',
  'value of requests built': 'never',
  'values revealed': 'market',
  'visits': 'market',
  'work by kind': 'delivery',
  'work in progress': 'delivery',
};

/** Who may see the reading with this key. A key nobody decided on is never seen. */
export function sightOf(key: string): Sight {
  return SIGHT[key] ?? 'never';
}

/** How many gates with a lens are placed: what a sensor with a `perGate` bill counts. */
export function billedGates(world: World): number {
  let gates = 0;
  for (const station of world.stations.values()) if (station.row.role === 'gate' && station.row.lens !== null) gates += 1;
  return gates;
}

/** The groups a placed sensor reports now. Two sensors of one kind report no more than one. */
export function reported(world: World): ReadonlySet<Group> {
  const groups = new Set<Group>();
  for (const station of world.stations.values()) for (const group of station.row.reports) groups.add(group);
  return groups;
}

/**
 * The group a signal output of a sensor carries a number of, when the port is named for a reading in
 * a group the sensor reports: the wire then carries what the sensor says of that reading, late by
 * the sensor's `lag` and rough by its `noise`. Null for every other port, such as an `alert`.
 */
export function signalReading(row: Pick<PartRow, 'reports'>, port: string): Group | null {
  const sight = sightOf(port);
  return sight !== 'always' && sight !== 'never' && row.reports.includes(sight) ? sight : null;
}

/** How a group is read now: the lag and the noise of the best placed sensor that reports it. */
export interface Sensing {
  /** Game minutes: a reading in the group is at least this old. */
  readonly lag: number;
  /** A share, in [0, 1): how far a reading may stray from the truth it was sampled from. */
  readonly noise: number;
}

/** Each group a placed sensor reports, with how it is read. Two sensors on one group give the smaller lag and the smaller noise, each taken apart. */
export function sensing(world: World): Map<Group, Sensing> {
  const groups = new Map<Group, Sensing>();
  for (const station of world.stations.values()) {
    const { reports, lag, noise } = station.row;
    for (const group of reports) {
      const was = groups.get(group);
      groups.set(group, was ? { lag: Math.min(was.lag, lag), noise: Math.min(was.noise, noise) } : { lag, noise });
    }
  }
  return groups;
}

/** The truth of every number in a group at one sampled minute. */
export interface Sample {
  readonly t: number;
  readonly values: ReadonlyMap<string, number>;
}

/**
 * What the `sensors` system keeps: each reported group's samples, oldest first, what the sensors have
 * billed, and the first minute a sensor measured a number past the level of a controller its wire
 * leads into (null before then).
 */
export interface SensorState {
  readonly samples: Map<Group, Sample[]>;
  billed: number;
  firstOver: number | null;
}

/** The `sensors` system's state, or undefined when the rules have no such system (a world with no sensor system shows the truth). */
export function sensorState(world: World): SensorState | undefined {
  const index = world.rules.systems.findIndex(system => system.name === 'sensors');
  return index < 0 ? undefined : (world.state[index] as SensorState);
}
