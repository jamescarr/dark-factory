/**
 * The gateway. While a part whose row has a `gateway` is placed, a run on a worker whose provider
 * is out is not stopped: it moves to a provider that is up and goes on, billing `premium` times the
 * tokens and keeping only `reach` of its model's reach. A run the part starts on its own from the
 * template it ran from last time bills `cache` fewer tokens, because the gateway kept what the
 * template said. A hand prompt and a run after the template changed pay in full.
 *
 * With no gateway, or with every other provider out too, a provider's outage stops its runs as
 * before (see `effect.ts`). Nothing here names a part kind: the row says what a gateway does.
 * A run also bills its model version's price (see `versions.ts`), so that and the gateway's multiples
 * go together; a version that has stopped stops the part's runs with no gateway to move them.
 */
import { billed } from './advice';
import { providers, providerOut, outOf } from './effect';
import type { Station } from './factory';
import { sizeOf } from './item';
import { cost } from './money';
import type { GatewayRow } from './part';
import { terms } from './roll';
import { retired, versionOf } from './versions';
import type { World } from './world';

/** The gateway of the first part placed that is one, or null when none is placed. */
export function gatewayOf(world: World): GatewayRow | null {
  for (const station of world.stations.values()) if (station.row.gateway) return station.row.gateway;
  return null;
}

/**
 * The gateway that moves this part's runs to another provider now: its provider is out, a
 * gateway is placed and some provider is up. Null when the runs need no moving or cannot be moved.
 */
export function reroute(world: World, station: Station): GatewayRow | null {
  if (!providerOut(world, station)) return null;
  const via = gatewayOf(world);
  if (!via) return null;
  return providers(world).some(provider => !outOf(world, provider)) ? via : null;
}

/** True when a provider outage stops this part's runs: its provider is out and no gateway moves them. */
export function halted(world: World, station: Station): boolean {
  return providerOut(world, station) && reroute(world, station) === null;
}

/** True when this part's runs wait: its provider's outage stops them and no gateway moves them, or the model version it runs on has stopped. */
export function stopped(world: World, station: Station): boolean {
  return halted(world, station) || retired(world, station);
}

/** What a run bills now, as a multiple of the row's price, and why. */
export interface Price {
  readonly rate: number;
  /** The gateway that moved the run to another provider; null when it runs at its own. */
  readonly via: GatewayRow | null;
  /** True when the run's template is the one the part ran from last time. */
  readonly cached: boolean;
  /** Tokens the advisors wired to the part bill for the run, on top of its own price; see `advice.ts`. */
  readonly advice: number;
}

/**
 * The price of the run `station` would start now. `template` is the clarity of a run the part
 * starts on its own, or null for a run by hand, which is never cached.
 */
export function priceOf(world: World, station: Station, template: number | null): Price {
  const version = versionOf(world, station)?.price ?? 1;
  const gateway = gatewayOf(world);
  const advice = billed(world, station);
  if (!gateway || !station.row.model) return { rate: version, via: null, cached: false, advice };
  const via = reroute(world, station);
  const cached = template !== null && station.template === template;
  return { rate: version * (via ? gateway.premium : 1) * (cached ? 1 - gateway.cache : 1), via, cached, advice };
}

/**
 * A run already in work when its provider goes out moves too, at the lower reach. The premium on
 * what it has billed is taken from its item's tank, as much as the tank holds, so no token is
 * billed that the tanks did not spend.
 */
export function move(world: World, station: Station): void {
  const via = reroute(world, station);
  if (!via) return;
  for (const entry of station.work) {
    if (entry.reach < 1) continue;
    entry.reach = via.reach;
    const tank = world.tanks.items.get(entry.item);
    const owed = terms(station.row, entry.effort, world.permanent.size, entry.context, sizeOf(world.items.get(entry.item)), entry.burden).tokens * (versionOf(world, station)?.price ?? 1) * (via.premium - 1);
    const taken = Math.min(owed, tank?.level ?? 0);
    if (!tank || !(taken > 0)) continue;
    tank.level -= taken;
    world.tanks.spent += taken;
    cost(world, station.row.account, taken, station.row.kind);
  }
}
