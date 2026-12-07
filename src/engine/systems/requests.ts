/**
 * Requests: a part that collects files them at a rate tied to the users production serves (see
 * `request.ts`). Each part owes `perUserPerDay` requests for each user each day, by the minute, and
 * files one whenever it owes a whole one; with no users it owes nothing. Every request is drawn
 * from the seed and its id: whether it repeats an earlier original, whether it is loud, whether it
 * is a bug filed as a request, whether it is injected, what it is worth and what it seems to be
 * wanted at. A request that repeats one carries its original's kind, need and worth, is wanted about
 * as much and is never injected. Requests wait unwired at the part's output, which is the backlog.
 *
 * Placeholder numbers until the balance bullet.
 */
import { CLOCK, dayOf } from '../clock';
import { draw, drawKey } from '../draw';
import { trafficOf } from '../incident';
import { backlog, collectedClarityOf, fileRequest, loudWantedOf, needOf, REQUEST, valueOf, wantedOf, type Filing, type RequestSpec } from '../request';
import type { CollectsRow, PartRow } from '../part';
import type { System } from '../system';
import type { World } from '../world';

const DUPLICATE = drawKey('request.duplicate');
const ORIGINAL = drawKey('request.original');
const LOUD = drawKey('request.loud');
const BUG = drawKey('request.bug');
const INJECTED = drawKey('request.injected');

/** What a repeat takes from the request it repeats. */
interface Original {
  readonly id: number;
  readonly kind: RequestSpec['kind'];
  readonly need: number | undefined;
  readonly value: number;
  readonly wanted: number;
  readonly bug: boolean;
}

interface Requests {
  /** Requests each collecting part owes, by part id, under 1. */
  readonly owed: Map<number, number>;
  /** The requests collected so far that repeat none, oldest first. */
  readonly originals: Original[];
  filed: number;
  duplicates: number;
  loud: number;
  bugs: number;
}

/** Files one collected request at the end of `line`, as the part `id`'s row shares say. */
function collect(world: World, state: Requests, id: number, line: number[], shares: CollectsRow): void {
  const { seed } = world;
  const make = (request: number): Filing => {
    const arrived = dayOf(world.t);
    const first = state.originals.length > 0 && draw(seed, DUPLICATE, request) < shares.duplicates;
    if (first) {
      const of = state.originals[Math.floor(draw(seed, ORIGINAL, request) * state.originals.length)]!;
      const spec = { kind: of.kind, source: sourceOf(world, id), wanted: wantedOf(seed, request, of.wanted), arrived, value: of.value, clarity: collectedClarityOf(seed, request), repeats: of.id, bug: of.bug, injected: false, ...(of.need === undefined ? {} : { need: of.need }) };
      return { spec, loud: false };
    }
    const loud = draw(seed, LOUD, request) < shares.loud;
    const bug = draw(seed, BUG, request) < shares.bugs;
    const need = bug ? undefined : needOf(seed, request);
    const drawn = valueOf(seed, request);
    const value = loud ? Math.round(drawn * REQUEST.loudValue * 100) / 100 : drawn;
    const wanted = loud ? loudWantedOf(seed, request) : wantedOf(seed, request, value);
    const injected = draw(seed, INJECTED, request) < shares.injected;
    const spec = { kind: 'feature' as const, source: sourceOf(world, id), wanted, arrived, value, clarity: collectedClarityOf(seed, request), bug, injected, ...(need === undefined ? {} : { need }) };
    return { spec, loud };
  };
  const filed = fileRequest(world, make, line);
  const request = world.items.get(filed)!;
  if (request.type === 'request' && request.repeats === undefined) {
    state.originals.push({ id: filed, kind: request.kind, need: request.need, value: request.value, wanted: request.wanted, bug: request.bug });
  }
}

/** What a request's source says: the kind of the part that filed it. */
function sourceOf(world: World, part: number): string {
  return world.stations.get(part)!.row.kind;
}

/** The name of the output port a collecting part files its requests at. */
function requestPort(row: PartRow): string {
  return row.ports.find(p => p.dir === 'out' && p.carries === 'request')!.name;
}

export const requests: System<Requests> = {
  name: 'requests',
  tuning: REQUEST,
  init: () => ({ owed: new Map(), originals: [], filed: 0, duplicates: 0, loud: 0, bugs: 0 }),
  on(world, state, event) {
    switch (event.kind) {
      case 'request':
        if (event.data.op !== 'arrived') return;
        state.filed += 1;
        if ((event.data.repeats as number) > 0) state.duplicates += 1;
        if (event.data.loud === true) state.loud += 1;
        if (event.data.bug === true && world.rules.parts.get(event.data.source as string)?.collects) state.bugs += 1;
    }
  },
  tick(world, state) {
    const users = trafficOf(world);
    for (const [id, station] of world.stations) {
      const { collects } = station.row;
      if (!collects || users <= 0) continue;
      let owed = (state.owed.get(id) ?? 0) + (users * collects.perUserPerDay) / CLOCK.minutesPerDay;
      while (owed >= 1) {
        owed -= 1;
        collect(world, state, id, station.outlets.get(requestPort(station.row))!.items, collects);
      }
      state.owed.set(id, owed);
    }
  },
  readings: (world, state) => [
    { key: 'requests', value: state.filed },
    { key: 'backlog', value: backlog(world).length },
    { key: 'duplicates', value: state.duplicates },
    { key: 'loud requests', value: state.loud },
    { key: 'bugs filed as requests', value: state.bugs },
  ],
};
