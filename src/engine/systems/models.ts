/**
 * The model market: the versions of each model tier, which change only on the events the deck deals
 * (see `versions.ts` for what a version is). A `model` event picks one tier from the rules' workers,
 * by the event's kind and day, so a seed hits the same tier whatever the player built, then:
 *
 * - `new`: the tier gets a version that reaches further and bills less; at a seeded chance one of
 *   its quality fields is worse (the draw is keyed by the tier and the version, so a version is the
 *   same however it came about).
 * - `notice`: the oldest version of the tier in use is announced to stop on a day; it lands only when
 *   a newer version is out to move to. The `version` event `retired` follows on that day, and from
 *   then a worker still on it is stopped (see `stopped` in `gateway.ts`).
 * - `drift`: one quality field of every version in use moves, with no announcement.
 *
 * It also bills each placed part that measures: its tokens for every version it measures, on its
 * schedule. It counts the swaps a player makes (a change of a worker's `version` setting) and the
 * incidents that a defect opened in a change whose latest run was on a swapped worker, for `incidents
 * after a swap`; an incident a crashed release opened has no one change to blame and is not counted.
 *
 * Placeholder numbers until the balance bullet.
 */
import { CLOCK, dayOf, minuteOfDay } from '../clock';
import { DECK } from '../deck';
import { draw, drawKey, fingerprint } from '../draw';
import { QUALITY, type QualityField } from '../item';
import { cost } from '../money';
import { checkOutside, type OutsideRow } from '../outside';
import type { ModelRow } from '../part';
import type { Reading } from '../readings';
import type { System } from '../system';
import { fresh, MARKET, measure, newest, tiersOf, VERSION, watched, type Models, type Version } from '../versions';
import { emit, type World } from '../world';

const TIER = drawKey('models.tier');
const WORSE = drawKey('models.worse');
const FIELD = drawKey('models.field');
const SIGN = drawKey('models.sign');

function tuningOf(rows: readonly OutsideRow[]): Record<string, number> {
  const flat: Record<string, number> = { ...MARKET };
  for (const { kind, market } of rows) {
    if (!market) continue;
    flat[`${kind}.reach`] = market.reach;
    flat[`${kind}.price`] = market.price;
    flat[`${kind}.worse`] = market.worse;
    flat[`${kind}.by`] = market.by;
    flat[`${kind}.days`] = market.days;
  }
  return flat;
}

/** The versions of a tier, made when the tier is first needed. */
function tableOf(state: Models, model: ModelRow): Version[] {
  let table = state.tiers.get(model.tier);
  if (!table) {
    table = [fresh(model)];
    state.tiers.set(model.tier, table);
  }
  return table;
}

export function marketOf(rows: readonly OutsideRow[]): System<Models> {
  rows.forEach(checkOutside);
  const byKind = new Map(rows.flatMap(row => (row.market ? [[row.kind, row.market] as const] : [])));

  function land(world: World, state: Models, kind: string): void {
    const market = byKind.get(kind);
    const tiers = tiersOf(world);
    if (!market || tiers.length === 0) return;
    const { seed, t } = world;
    const day = dayOf(t);
    const model = tiers[Math.floor(draw(seed, TIER, fingerprint(kind), day) * tiers.length)]!;
    const table = tableOf(state, model);
    const landed = (version: number) => state.landed.push({ day, kind, tier: model.tier, version });
    const name = fingerprint(model.tier);
    switch (market.op) {
      case 'new': {
        if (table.length >= VERSION.max) return;
        const last = table[table.length - 1]!;
        const n = table.length + 1;
        const shift: Record<QualityField, number> = { correctness: 0, fit: 0, operability: 0, maintainability: 0 };
        let worse: QualityField | '' = '';
        if (draw(seed, WORSE, name, n) < market.worse) {
          worse = QUALITY[Math.floor(draw(seed, FIELD, name, n) * QUALITY.length)]!;
          shift[worse] = -market.by;
        }
        table.push({ n, reach: Math.min(1, last.reach + market.reach), price: last.price * market.price, shift, out: t, stop: null, gone: false, measured: null });
        landed(n);
        emit(world, 'version', { op: 'new', tier: model.tier, version: n, worse });
        return;
      }
      case 'notice': {
        const live = table.filter(version => !version.gone);
        const target = live.find(version => version.stop === null);
        if (!target || !live.some(version => version.n > target.n)) return;
        target.stop = t + market.days * CLOCK.minutesPerDay;
        landed(target.n);
        emit(world, 'version', { op: 'notice', tier: model.tier, version: target.n, stop: target.stop });
        return;
      }
      case 'drift': {
        const live = table.filter(version => !version.gone);
        if (live.length === 0) return;
        const field = QUALITY[Math.floor(draw(seed, FIELD, name, day) * QUALITY.length)]!;
        const by = (draw(seed, SIGN, name, day) < 0.5 ? -1 : 1) * market.by;
        for (const version of live) {
          version.shift[field] += by;
          version.measured = null;
        }
        landed(newest(live)!.n);
        emit(world, 'version', { op: 'drift', tier: model.tier, field, by });
      }
    }
  }

  return {
    name: 'models',
    tuning: tuningOf(rows),
    init: () => ({ tiers: new Map(), landed: [], swaps: 0, swapped: new Set(), changes: new Set(), after: 0, billed: 0 }),
    on(world, state, event) {
      const { data } = event;
      switch (event.kind) {
        case 'model':
          land(world, state, data.event as string);
          return;
        case 'edit':
          if (data.op === 'set' && data.setting === VERSION.name) {
            state.swaps += 1;
            state.swapped.add(data.id as number);
          }
          return;
        case 'run':
          if (state.swapped.has(data.part as number)) state.changes.add(data.id as number);
          else state.changes.delete(data.id as number);
          return;
        case 'incident':
          if (data.op === 'opened' && typeof data.change === 'number' && state.changes.has(data.change)) state.after += 1;
      }
    },
    tick(world, state) {
      if (state.tiers.size === 0) for (const model of tiersOf(world)) tableOf(state, model);
      for (const [tier, table] of state.tiers) {
        for (const version of table) {
          if (version.stop === null || version.gone || world.t < version.stop) continue;
          version.gone = true;
          emit(world, 'version', { op: 'retired', tier, version: version.n });
        }
      }
      if (minuteOfDay(world.t) !== 0) return;
      const day = dayOf(world.t);
      for (const station of world.stations.values()) {
        const { measures } = station.row;
        if (!measures || day % measures.every !== 0) continue;
        let versions = 0;
        for (const seen of watched(world)) versions += seen.inForce === seen.newest ? 1 : 2;
        const amount = measures.tokens * versions;
        if (!(amount > 0)) continue;
        if (world.ended !== null) return;
        cost(world, 'tokens', amount, 'evals');
        state.billed += amount;
      }
    },
    readings(world, state): readonly Reading[] {
      const { landed } = state;
      const events = landed.length === 0 ? '0' : `${landed.length} (${landed.map(l => `day ${l.day} ${l.kind} ${l.tier}`).join(', ')})`;
      const out: Reading[] = [
        { key: 'model events', value: events },
        { key: 'incidents after a swap', value: state.after },
        { key: 'eval tokens', value: state.billed },
      ];
      for (const { model, inForce, newest: latest } of watched(world)) {
        out.push({ key: `measured quality, ${model.tier}`, value: measure(model, inForce) });
        out.push({ key: `measured quality, ${model.tier}, newest`, value: measure(model, latest) });
      }
      return out;
    },
  };
}

export const models = marketOf(DECK);
