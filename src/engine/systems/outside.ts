/**
 * Outside events as incidents. When the deck lands an event this system opens an incident for it
 * and starts its effect (see `outside.ts` and `effect.ts`). The effect ends by itself after its
 * minutes, when the incident's mitigate stage is done, or when it has planted all it had; an event
 * nobody responds to keeps costing, keeps a provider's workers stopped or keeps production down.
 * The provider an outage hits is drawn by the event's kind and day from the providers the rules
 * list, so a seed hits the same provider whatever the player built.
 *
 * It changes the world only by emitting events: `incident`, `effect`, `cost` and `outage`.
 *
 * Placeholder numbers until the balance bullet.
 */
import { CLOCK, dayOf } from '../clock';
import { draw, drawKey, fingerprint } from '../draw';
import { bill, endEffect, beginEffect, halted, isDown } from '../effect';
import { load } from '../factory';
import { openOutside, trafficOf } from '../incident';
import { DECK } from '../deck';
import { checkOutside, type OutsideRow } from '../outside';
import type { System } from '../system';
import { emit, type World } from '../world';

const PROVIDER = drawKey('outside.provider');

/** The providers of the rules' models, sorted, one each. */
function providersOf(world: World): string[] {
  const names = new Set<string>();
  for (const row of world.rules.parts.values()) if (row.model) names.add(row.model.provider);
  return [...names].sort();
}

function tuningOf(rows: readonly OutsideRow[]): Record<string, number> {
  const flat: Record<string, number> = {};
  for (const { kind, effect: fx } of rows) {
    if (!fx) continue;
    flat[`${kind}.minutes`] = fx.minutes;
    flat[`${kind}.stopsRuns`] = fx.stopsRuns ? 1 : 0;
    flat[`${kind}.traffic`] = fx.traffic;
    flat[`${kind}.down`] = fx.down ? 1 : 0;
    if (fx.plant) {
      flat[`${kind}.plant.count`] = fx.plant.count;
      flat[`${kind}.plant.field`] = fingerprint(fx.plant.field);
      flat[`${kind}.plant.quality`] = fx.plant.quality;
      flat[`${kind}.plant.unseenBy`] = fingerprint(fx.plant.unseenBy);
    }
    if (fx.bill) {
      flat[`${kind}.bill.account`] = fingerprint(fx.bill.account);
      flat[`${kind}.bill.perDay`] = fx.bill.perDay;
    }
    if (fx.flake) {
      flat[`${kind}.flake.lens`] = fingerprint(fx.flake.lens);
      flat[`${kind}.flake.add`] = fx.flake.add;
    }
  }
  return flat;
}

export function outsideOf(rows: readonly OutsideRow[]): System<null> {
  rows.forEach(checkOutside);
  const byKind = new Map(rows.map(row => [row.kind, row]));

  return {
    name: 'outside',
    tuning: tuningOf(rows),
    init: () => null,
    on(world, _state, event) {
      switch (event.kind) {
        case 'outside': {
          const kind = event.data.event as string;
          const incident = openOutside(world, kind);
          const fx = byKind.get(kind)?.effect;
          if (!fx) return;
          let provider: string | null = null;
          if (fx.stopsRuns) {
            const providers = providersOf(world);
            provider = providers[Math.floor(draw(world.seed, PROVIDER, fingerprint(kind), dayOf(event.t)) * providers.length)] ?? null;
          }
          beginEffect(world, incident, kind, fx, provider);
          return;
        }
        case 'incident':
          // Mitigating ends what the event was doing; the stages after it are only the clean-up.
          if (event.data.op === 'stage' && event.data.stage === 'mitigate') endEffect(world, event.data.id as number, 'mitigated');
      }
    },
    tick(world) {
      const { outside } = world;
      for (const active of [...outside.effects.values()]) {
        if (active.fx.minutes > 0 && world.t - active.since >= active.fx.minutes) endEffect(world, active.incident, 'time');
        else bill(world, active);
      }
      for (const station of world.stations.values()) if (halted(world, station) && load(station) > 0) outside.stalled += 1;
      const users = trafficOf(world);
      outside.peak = Math.max(outside.peak, users);
      const down = isDown(world, users);
      if (down) outside.down += 1;
      if (down && outside.downSince === null) {
        outside.downSince = world.t;
        emit(world, 'outage', { op: 'down', users });
      } else if (!down && outside.downSince !== null) {
        emit(world, 'outage', { op: 'up', minutes: world.t - outside.downSince });
        outside.downSince = null;
      }
    },
    readings: world => {
      const { outside } = world;
      return [
        { key: 'effects in force', value: outside.effects.size },
        { key: 'run minutes stalled', value: outside.stalled },
        { key: 'planted defects', value: outside.planted },
        { key: 'peak users', value: outside.peak },
        { key: 'minutes down', value: outside.down },
        { key: 'outside costs', value: outside.billed },
        { key: 'bounced while flaky', value: outside.bounced },
      ];
    },
  };
}

export const outside = outsideOf(DECK);
