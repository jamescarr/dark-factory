/**
 * Who may see a number. Every reading the engine returns belongs to one entry of `SIGHT`:
 *
 * - `always`: the clock, the balance, the player's own hours and acts, what waits for the player,
 *   and the price the player set. They need no sensor.
 * - a group: visible only while a placed sensor reports that group. A sensor is a part row with a
 *   `reports` list of groups.
 * - `never`: hidden truth (what the items really carry, what is planted or latent). No sensor
 *   reports it.
 *
 * A key that is not in the table is `never`, so a reading added later stays hidden until someone
 * decides who sees it; a test fails until they do. One line per reading.
 */
import type { World } from './world';

/** What a sensor can report. `health` is production's state, `delivery` the flow of work, `market` the users, `spend` the money going out. */
export const GROUPS = ['health', 'delivery', 'market', 'spend'] as const;
export type Group = (typeof GROUPS)[number];

export type Sight = Group | 'always' | 'never';

export const SIGHT: Readonly<Record<string, Sight>> = {
  'acts': 'always',
  'acts by name': 'always',
  'acts done': 'always',
  'acts waiting': 'always',
  'active': 'market',
  'alerts sent': 'health',
  'aware': 'market',
  'balance': 'always',
  'bounced while flaky': 'never',
  'burn': 'spend',
  'burn by month': 'spend',
  'caught': 'delivery',
  'caught by holdout': 'delivery',
  'change failure rate': 'delivery',
  'change lead time': 'delivery',
  'changes deployed': 'delivery',
  'changes per deploy': 'delivery',
  'checks removed': 'never',
  'churned': 'market',
  'ci credits': 'spend',
  'cloud credits': 'spend',
  'cost': 'spend',
  'dark days in a row': 'always',
  'day': 'always',
  'defects past a permanent check': 'never',
  'deploy frequency': 'delivery',
  'deploys': 'delivery',
  'deploys during a found incident': 'health',
  'deploys failed': 'health',
  'ended': 'always',
  'effects in force': 'health',
  'evaluator rounds': 'delivery',
  'false positives': 'never',
  'features': 'market',
  'first month in profit': 'spend',
  'funding': 'spend',
  'gate cost': 'spend',
  'gave up': 'spend',
  'held for player': 'always',
  'hidden defects, easy tickets': 'never',
  'hidden defects, hard tickets': 'never',
  'hours left': 'always',
  'incidents': 'health',
  'incidents by month': 'health',
  'incidents closed': 'health',
  'incidents open': 'health',
  'incidents waiting for a hand': 'always',
  'latent defects': 'never',
  'lead time': 'delivery',
  'lead time in work': 'delivery',
  'lead time waiting for player': 'delivery',
  'merged': 'delivery',
  'milestones': 'always',
  'minute': 'always',
  'minutes held': 'delivery',
  'minutes scaled up': 'health',
  'misrouted': 'never',
  'model credits': 'spend',
  'month': 'always',
  'outage minutes': 'health',
  'outside costs': 'spend',
  'outside events': 'health',
  'part and item tanks': 'spend',
  'parts unlocked': 'always',
  'peak users': 'market',
  'permanent checks': 'delivery',
  'planted defects': 'never',
  'planted defects caught': 'delivery',
  'prepaid tokens': 'spend',
  'price': 'always',
  'received': 'delivery',
  'removals blocked': 'never',
  'rent': 'spend',
  'reputation': 'health',
  'response tokens': 'spend',
  'reserve tank': 'spend',
  'revenue': 'market',
  'reworks': 'delivery',
  'root tank': 'spend',
  'round targets': 'spend',
  'rounds': 'spend',
  'routed': 'delivery',
  'run minutes stalled': 'health',
  'runs': 'delivery',
  'runway': 'spend',
  'scale costs': 'spend',
  'signed up': 'market',
  'stages by responder': 'health',
  'subscribers': 'market',
  'subscribers by month': 'market',
  'tank spend': 'spend',
  'third attempts': 'delivery',
  'tiers': 'delivery',
  'time to restore': 'delivery',
  'tokens burned by false positives': 'never',
  'users': 'market',
  'visits': 'market',
};

/** Who may see the reading with this key. A key nobody decided on is never seen. */
export function sightOf(key: string): Sight {
  return SIGHT[key] ?? 'never';
}

/** The groups a placed sensor reports now. Two sensors of one kind report no more than one. */
export function reported(world: World): ReadonlySet<Group> {
  const groups = new Set<Group>();
  for (const station of world.stations.values()) for (const group of station.row.reports) groups.add(group);
  return groups;
}

/** True when a reading with this key may be seen while `groups` are reported. */
export function visible(key: string, groups: ReadonlySet<Group>): boolean {
  const sight = sightOf(key);
  return sight === 'always' || (sight !== 'never' && groups.has(sight));
}
