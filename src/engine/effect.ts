/**
 * The arithmetic of outside effects. An effect begins when its event lands and ends by time, by a
 * response, or when it has spent what it plants; see `outside.ts`. These helpers answer what the
 * world looks like while effects are in force, so the systems that run work, checks and traffic
 * ask here and name no event kind.
 */
import { CLOCK } from './clock';
import type { Station } from './factory';
import type { QualityField } from './item';
import { cost } from './money';
import type { Active, EffectRow } from './outside';
import { scaling } from './signal';
import { emit, type World } from './world';

/** Starts an effect for the incident an event opened. `provider` is the one a `stopsRuns` effect stops. */
export function beginEffect(world: World, incident: number, kind: string, fx: EffectRow, provider: string | null): void {
  const active: Active = { incident, kind, fx, since: world.t, provider, plants: fx.plant?.count ?? 0, nextBill: world.t };
  world.outside.effects.set(incident, active);
  emit(world, 'effect', { op: 'began', incident, kind, provider: provider ?? '', minutes: fx.minutes });
  bill(world, active);
}

/** Ends an effect: `reason` is `time`, `mitigated` or `spent`. */
export function endEffect(world: World, incident: number, reason: string): void {
  const active = world.outside.effects.get(incident);
  if (!active) return;
  world.outside.effects.delete(incident);
  emit(world, 'effect', { op: 'ended', incident, kind: active.kind, reason, minutes: world.t - active.since });
}

/** Bills an effect's daily bill if one is due, and sets the next. */
export function bill(world: World, active: Active): void {
  const { bill: b } = active.fx;
  if (!b || world.t < active.nextBill) return;
  active.nextBill += CLOCK.minutesPerDay;
  world.outside.billed += b.perDay;
  cost(world, b.account, b.perDay, active.kind);
}

/** The providers of the rules' models, sorted, one each. */
export function providers(world: World): string[] {
  const names = new Set<string>();
  for (const row of world.rules.parts.values()) if (row.model) names.add(row.model.provider);
  return [...names].sort();
}

/** True when an outage of `provider` is in force. */
export function outOf(world: World, provider: string): boolean {
  for (const active of world.outside.effects.values()) if (active.fx.stopsRuns && active.provider === provider) return true;
  return false;
}

/** True when a provider outage is in force for the provider that serves this part's model. A gateway can still move its runs; see `halted` in `gateway.ts`. */
export function providerOut(world: World, station: Station): boolean {
  const provider = station.row.model?.provider;
  if (world.outside.effects.size === 0 || provider === undefined) return false;
  return outOf(world, provider);
}

/** True while a launch the player made is in force. */
export function launching(world: World): boolean {
  const { launch } = world.production;
  return launch !== null && world.t >= launch.from && world.t < launch.until;
}

/** What traffic is multiplied by now: the biggest spike or launch in force, or 1. */
export function spike(world: World): number {
  let factor = launching(world) ? world.production.launch!.traffic : 1;
  for (const active of world.outside.effects.values()) factor = Math.max(factor, active.fx.traffic);
  return factor;
}

/** What `lens` adds to a check's false positive rate now: the biggest flake in force on it, or 0. */
export function flake(world: World, lens: string): number {
  let add = 0;
  for (const active of world.outside.effects.values()) {
    if (active.fx.flake?.lens === lens) add = Math.max(add, active.fx.flake.add);
  }
  return add;
}

/** The users every part that serves can take at once, together: a part whose `scale` input reads 1 or more takes its row's factor times its headroom. */
export function headroom(world: World): number {
  let users = 0;
  for (const station of world.stations.values()) {
    if (!station.row.serves) continue;
    const { headroom: own, scaleUp } = station.row;
    users += scaleUp !== null && scaling(station) ? own * scaleUp.factor : own;
  }
  return users;
}

/**
 * True when production is down: a down effect is in force, or a spike or a launch carries `users`
 * past the headroom of what serves them. Nothing is down with nothing placed to serve.
 */
export function isDown(world: World, users: number): boolean {
  const { effects } = world.outside;
  const launched = launching(world);
  if (effects.size === 0 && !launched) return false;
  let served = false;
  for (const station of world.stations.values()) served ||= station.row.serves;
  if (!served) return false;
  let spiked = launched && world.production.launch!.traffic > 1;
  for (const active of effects.values()) {
    if (active.fx.down) return true;
    spiked ||= active.fx.traffic > 1;
  }
  return spiked && users > headroom(world);
}

/**
 * Takes one planted defect from the first effect that still has some, or none. An effect that has
 * planted all it had ends.
 */
export function takePlant(world: World): { readonly field: QualityField; readonly quality: number; readonly unseenBy: string } | null {
  for (const active of world.outside.effects.values()) {
    const plant = active.fx.plant;
    if (!plant || active.plants <= 0) continue;
    active.plants -= 1;
    world.outside.planted += 1;
    if (active.plants === 0) endEffect(world, active.incident, 'spent');
    return plant;
  }
  return null;
}
