/**
 * Deploy: what turns merged changes into what the users have. A part that deploys fires by the
 * `fires` setting it was given: never on its own (the player does the `deploy` act), as soon as a
 * change waits, or every `every` minutes. A part that serves takes each release that
 * reaches it live; that is the only way a change ships. The release is still in the world when the
 * `live` event is handled, so a system that watches the log can read what it carries. A release can
 * crash the moment it goes live: a draw keyed by the release against a chance that grows with the
 * features already live, its size and the hidden defects it carries, whoever is signed up. It still
 * ships; the crash opens an incident and takes production down (see `incident.ts`). Any release that
 * goes live first puts right the incidents of the releases before it that were detected and left open.
 * A change in it that an injection steered then opens an incident an agent caused (see `injection.ts`).
 * A release going live also marks the day for the hand: a day with a release and no act is dark.
 */
import { TRIGGERS, EVERY, FIRES, STRATEGY_TUNING } from '../deploy';
import { draw, drawKey } from '../draw';
import { canDeploy, changesWaiting, startDeploy, type Station } from '../factory';
import { released } from '../hand';
import { crashChance, crashDefects, found, openCrash, redeployed } from '../incident';
import { land } from '../injection';
import type { System } from '../system';
import { emit, type World } from '../world';

interface Deployed {
  /** Releases that went live. */
  releases: number;
  /** Changes in them. */
  changes: number;
  /** Releases that crashed the moment they went live. */
  failed: number;
  /** Releases that went live while an incident was found and still open. */
  during: number;
}

const CRASH = drawKey('deploy.crash');

function goLive(world: World, id: number, station: Station, state: Deployed): void {
  for (const queue of station.queues.values()) {
    for (const item of queue.items.splice(0)) {
      const release = world.items.get(item);
      if (release?.type !== 'release') continue;
      const size = release.changes.length;
      // The features already live: read before the `live` event adds this release's own.
      const chance = crashChance(world.production.features, size, crashDefects(release.changes));
      if (found(world) > 0) state.during += 1;
      emit(world, 'deploy', { op: 'live', id: release.id, part: id, changes: size });
      released(world);
      redeployed(world);
      if (draw(world.seed, CRASH, release.id) < chance) {
        state.failed += 1;
        openCrash(world, release.id, size, release.strategy ?? 0);
      }
      land(world, release);
      world.items.delete(release.id);
      state.releases += 1;
      state.changes += size;
    }
  }
}

function fire(world: World, id: number, station: Station): void {
  const trigger = TRIGGERS[station.settings[FIRES.name]!];
  const due = trigger === 'on merge' || (trigger === 'on a schedule' && world.t % station.settings[EVERY.name]! === 0);
  if (due && canDeploy(world, id)) startDeploy(world, id, trigger!);
}

/** Merged changes waiting at the parts that deploy, for the next release. */
function waiting(world: World): number {
  let count = 0;
  for (const station of world.stations.values()) if (station.row.deploys) count += changesWaiting(world, station).length;
  return count;
}

export const deploy: System<Deployed> = {
  name: 'deploy',
  tuning: STRATEGY_TUNING,
  init: () => ({ releases: 0, changes: 0, failed: 0, during: 0 }),
  tick(world, state) {
    for (const [id, station] of world.stations) {
      if (station.row.serves) goLive(world, id, station, state);
      else if (station.row.deploys) fire(world, id, station);
    }
  },
  readings: (world, state) => [
    { key: 'deploys', value: state.releases },
    { key: 'deploys failed', value: state.failed },
    { key: 'deploys during a found incident', value: state.during },
    { key: 'changes waiting', value: waiting(world) },
    { key: 'changes deployed', value: state.changes },
    { key: 'changes per deploy', value: state.releases === 0 ? 0 : Math.round((state.changes / state.releases) * 10) / 10 },
  ],
};
